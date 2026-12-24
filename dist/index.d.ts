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
type Customer = {
    customerId: string;
    externalId?: string;
} | {
    externalId: string;
    customerId?: string;
};
type Source = {
    provider?: "custom";
    store?: never;
    appId?: never;
} | {
    provider: "mobile";
    store: "android" | "ios";
    appId: string;
};
export type AccountEvent = Customer & {
    eventId: string;
    visitId?: string;
    provider?: "custom" | "stripe" | "creem" | "paddle" | "dodo" | "polar";
} & ({
    type: "signup";
    signedUpAt: string;
} | {
    type: "identify";
    signedUpAt?: never;
});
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
} & ({
    type: "payment";
    subscriptionId?: string;
} | {
    type: "renewal";
    subscriptionId: string;
});
export type AdjustmentEvent = Charge & {
    type: "refund" | "chargeback" | "chargeback_reversed";
    adjustmentId: string;
};
export type TrackingEvent = AccountEvent | PaymentEvent | AdjustmentEvent;
export declare class SuperMacawError extends Error {
    readonly code: "input" | "timeout" | "network" | "rejected" | "response";
    readonly status?: number | undefined;
    readonly name = "SuperMacawError";
    constructor(code: "input" | "timeout" | "network" | "rejected" | "response", message: string, status?: number | undefined);
    get retryable(): boolean;
}
/** Node.js server client. Never import into a browser, mobile app or public bundle. */
export declare class SuperMacaw {
    #private;
    constructor(options: Options);
    /** Resolves on acceptance. Check the dashboard for the final ledger outcome. */
    track(event: TrackingEvent): Promise<void>;
    verifyMobile(input: MobileVerification): Promise<MobileReceipt>;
}
export {};
