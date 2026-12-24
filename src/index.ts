import { createHmac } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

export interface Options {
  programId: string;
  /** Custom API signing key. Load from a server-only secret store. */
  signingKey: string;
  /** Omit or set true for isolated test requests. Set false explicitly for production. */
  test?: boolean;
  timeoutMs?: number;
  /** Retries for temporary failures, 0 to 3. Defaults to one. */
  retries?: number;
}

export interface MobileVerification {
  publishableKey: string;
  installId: string;
  customerId: string;
  /** True only when the account was actually created. */
  signup?: boolean;
  /** A click previously saved against this authenticated account. */
  clickId?: string;
  /** Only after independent verification of a fresh install by your own server. */
  installProofId?: string;
}

export interface MobileReceipt {
  installId: string;
  firstOpen: boolean;
  verified: boolean;
  attributed: boolean;
  clickId: string | null;
}

type Customer = { customerId: string; externalId?: string } | { externalId: string; customerId?: string };
type Source = { provider?: "custom"; store?: never; appId?: never } |
  { provider: "mobile"; store: "android" | "ios"; appId: string };

export type AccountEvent = Customer & {
  eventId: string;
  visitId?: string;
  provider?: "custom" | "stripe" | "creem" | "paddle" | "dodo" | "polar";
} & ({type: "signup"; signedUpAt: string} | {type: "identify"; signedUpAt?: never});

type Charge = Source & {
  eventId: string;
  orderId: string;
  /** Positive integer in the original currency's minor units. */
  amount: number;
  currency: string;
};

export type PaymentEvent = Charge & Customer & {
  productId: string;
  orderedAt: string;
  discountCode?: string;
  visitId?: string;
  signedUpAt?: string;
} & ({type: "payment"; subscriptionId?: string} | { type: "renewal"; subscriptionId: string });

export type AdjustmentEvent = Charge & {
  type: "refund" | "chargeback" | "chargeback_reversed";
  adjustmentId: string;
};

export type TrackingEvent = AccountEvent | PaymentEvent | AdjustmentEvent;

export class SuperMacawError extends Error {
  override readonly name = "SuperMacawError";
  constructor(readonly code: "input" | "timeout" | "network" | "rejected" | "response",
              message: string, readonly status?: number) { super(message); }
  get retryable(): boolean {
    return this.code === "network" || this.code === "timeout" || this.status === 429 ||
      this.status === 408 || (this.status ?? 0) >= 500;
  }
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const opaque = /^[a-zA-Z0-9._:-]{1,128}$/;
const identifier = /^[^\s,\x00-\x1f]{1,120}$/;
const utc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
const origin = "https://api.supermacaw.com/api/";
type Scalar = string | boolean | number;

function check(valid: unknown, field: string): asserts valid {
  if (!valid) throw new SuperMacawError("input", "Check " + field + ".");
}
function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

// Copy only documented scalar fields, without invoking user-defined JSON serialization.
function select(input: object, allowed: string[]): Record<string,Scalar> {
  check(input && typeof input === "object" && !Array.isArray(input), "event");
  const fields: Record<string,Scalar> = Object.create(null);
  for (const [name, value] of Object.entries(input)) {
    check(allowed.includes(name), "event fields");
    if (value === undefined) continue;
    check(typeof value === "string" || typeof value === "number" || typeof value === "boolean", "event fields");
    fields[name] = value;
  }
  return fields;
}

function trackingBody(input: TrackingEvent) {
  check(input && typeof input.type === "string", "type");
  const account = ["identify","signup"].includes(input.type);
  const paid = ["payment","renewal"].includes(input.type);
  check(account || paid || ["refund","chargeback","chargeback_reversed"].includes(input.type), "type");
  const customer = ["customerId","externalId","visitId","signedUpAt"];
  const amount = ["amount","currency","orderId","store","appId"];
  const row = select(input, ["type","eventId","provider",...(account ? customer :
    paid ? [...customer,...amount,"productId","orderedAt","subscriptionId","discountCode"] : [...amount,"adjustmentId"])]);
  check(row.type === input.type && matches(row.eventId,identifier), "event ID");
  for (const key of ["orderId","externalId","customerId","subscriptionId","adjustmentId","visitId","productId","discountCode"]) {
    if (row[key] !== undefined) check(matches(row[key],identifier),key);
  }
  for (const key of ["signedUpAt","orderedAt"]) {
    const value=row[key];
    if (value !== undefined) check(matches(value,utc) && Number.isFinite(Date.parse(value)),key);
  }
  if (account || paid) check(row.customerId || row.externalId, "customer ID");
  if (account) {
    check(row.provider === undefined || ["custom","stripe","polar","dodo","creem","paddle"].includes(String(row.provider)), "provider");
    if (row.type === "signup") check(row.signedUpAt, "signup time");
    else check(row.signedUpAt === undefined && (row.visitId || (row.customerId && row.externalId)), "identity link");
  } else {
    check(row.orderId && typeof row.amount==="number" && Number.isSafeInteger(row.amount) && row.amount>0, "order and amount");
    check(matches(row.currency,/^[A-Z]{3}$/), "currency");
    if (row.provider === "mobile") {
      check(matches(row.appId,uuid) && (row.store==="ios" || row.store==="android"), "store and app ID");
      if (paid) check(matches(row.customerId,opaque), "mobile customer ID");
    } else check((row.provider===undefined || row.provider==="custom") && row.store===undefined && row.appId===undefined, "provider");
    if (paid) {
      check(row.orderedAt && row.productId, "order time and product ID");
      if (row.type==="renewal") check(row.subscriptionId, "subscription ID");
    } else check(row.adjustmentId, "adjustment ID");
  }
  return row;
}

/** Node.js server client. Never import into a browser, mobile app or public bundle. */
export class SuperMacaw {
  readonly #id: string;
  readonly #key: string;
  readonly #test: boolean;
  readonly #timeout: number;
  readonly #retries: number;

  constructor(options: Options) {
    check(options && matches(options.programId,uuid), "program ID");
    check(matches(options.signingKey,/^[a-f\d]{64}$/i), "server signing key");
    check(options.test === undefined || typeof options.test==="boolean", "test mode");
    this.#id=options.programId;
    this.#key=options.signingKey;
    this.#test=options.test ?? true;
    this.#timeout=options.timeoutMs ?? 8000;
    this.#retries=options.retries ?? 1;
    check(Number.isInteger(this.#timeout) && this.#timeout>=100 && this.#timeout<=60000, "timeout");
    check(Number.isInteger(this.#retries) && this.#retries>=0 && this.#retries<=3, "retries");
  }

  /** Resolves on acceptance. Check the dashboard for the final ledger outcome. */
  async track(event: TrackingEvent): Promise<void> {
    await this.#send("merchant/custom/"+this.#id+"/events", trackingBody(event), false);
  }

  async verifyMobile(input: MobileVerification): Promise<MobileReceipt> {
    const row=select(input,["customerId","publishableKey","installId","signup","clickId","installProofId"]);
    check(matches(row.publishableKey,/^smpk_[a-f0-9]{48}$/), "publishable key");
    check(matches(row.installId,uuid) && matches(row.customerId,opaque), "mobile identity");
    if (row.clickId!==undefined) check(matches(row.clickId,uuid), "handoff click");
    if (row.signup!==undefined) check(typeof row.signup === "boolean", "signup");
    if (row.installProofId!==undefined)
      check(matches(row.installProofId,opaque) && row.installProofId!==row.installId, "independent install proof");
    const result=await this.#send("mobile/v1/verify",{...row,type:"mobile.verify",programId:this.#id,
      verifiedInstall:row.installProofId!==undefined}, true) as Partial<MobileReceipt> | null;
    if (!result || result.installId!==row.installId || result.verified!==true ||
        typeof result.firstOpen!=="boolean" || typeof result.attributed!=="boolean" ||
        !(result.attributed ? matches(result.clickId,uuid) : result.clickId===null)) {
      throw new SuperMacawError("response","Unexpected verification receipt.");
    }
    return {installId:row.installId,verified:true,attributed:result.attributed,firstOpen:result.firstOpen,
      clickId:result.clickId ?? null};
  }

  async #send(path: string, fields: Record<string,Scalar>, read: boolean): Promise<unknown> {
    const body=JSON.stringify({...fields,test:this.#test});
    for (let attempt=0;;attempt++) {
      const time=String(Math.floor(Date.now()/1000));
      const signature=createHmac("sha256",this.#key).update([time,this.#id,body].join(".")).digest("hex");
      const signal=AbortSignal.timeout(this.#timeout);
      try {
        const response=await fetch(origin+path,{method:"POST",credentials:"omit",redirect:"error",signal,body,
          headers:{"Content-Type":"application/json","x-sm-timestamp":time,"x-sm-signature":signature}});
        if (!response.ok) {
          await response.body?.cancel().catch(()=>{});
          throw new SuperMacawError("rejected","SuperMacaw rejected the request.",response.status);
        }
        if (!read) { await response.body?.cancel().catch(()=>{}); return; }
        return await response.json().catch(()=>null);
      } catch (cause) {
        const error=cause instanceof SuperMacawError ? cause :
          new SuperMacawError(signal.aborted?"timeout":"network","Could not reach SuperMacaw.");
        if (!error.retryable || error.status===429 || attempt>=this.#retries) throw error;
        await wait(120 * 2**attempt + Math.floor(Math.random()*80));
      }
    }
  }
}
