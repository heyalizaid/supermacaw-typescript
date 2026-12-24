import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes,randomUUID,createHmac} from "node:crypto";
import {SuperMacaw,SuperMacawError} from "../dist/index.js";

const programId=randomUUID();
const signingKey=randomBytes(32).toString("hex");
const publishableKey="smpk_"+randomBytes(24).toString("hex");
const customerId="demo_account", installId=randomUUID();
const mobile={publishableKey,customerId,installId};
const options={programId,signingKey};
const paid={type:"payment",eventId:"receipt-01",orderId:"order-01",customerId,amount:590,currency:"USD",
  productId:"premium",orderedAt:"2026-01-01T00:00:00Z"};
function sink(t, respond=()=>new Response(null,{status:204})) {
  const requests=[];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    requests.push({url,...init});
    return respond(requests.length);
  });
  return requests;
}
test("requires a valid program and hides credentials",()=>{
  assert.throws(()=>new SuperMacaw({...options,programId:"untrusted/route"}),SuperMacawError);
  assert.throws(()=>new SuperMacaw({...options,signingKey:publishableKey}),SuperMacawError);
  assert.throws(()=>new SuperMacaw({...options,test:"false"}),SuperMacawError);
  assert.equal(JSON.stringify(new SuperMacaw(options)),"{}");
});
test("signs a UTF-8 body and defaults to test mode",async t=>{
  const requests=sink(t);
  await new SuperMacaw(options).track({...paid,productId:"café"});
  const [{url,headers,body,redirect,credentials}]=requests;
  assert.equal(url,"https://api.supermacaw.com/api/merchant/custom/"+programId+"/events");
  assert.equal(redirect,"error");
  assert.equal(credentials,"omit");
  assert.equal(JSON.parse(body).test,true);
  const mac=createHmac("sha256",signingKey).update(headers["x-sm-timestamp"]+"."+programId+"."+body).digest("hex");
  assert.equal(headers["x-sm-signature"],mac);
  assert.ok(!JSON.stringify(requests).includes(signingKey));
});
test("account, payment, mobile renewal and refund use stable references",async t=>{
  const calls=sink(t);
  const client=new SuperMacaw({...options,test:false});
  await client.track({type:"identify",customerId,eventId:"a",visitId:randomUUID()});
  await client.track({type:"signup",externalId:"local-42",eventId:"b",signedUpAt:paid.orderedAt});
  await client.track(paid);
  const source={provider:"mobile",store:"android",appId:randomUUID()};
  await client.track({...paid,...source,eventId:"renew",type:"renewal",subscriptionId:"sub-1",orderId:"renewal-01"});
  await client.track({...source,eventId:"refund",type:"refund",adjustmentId:"rf-1",orderId:"renewal-01",amount:90,currency:"USD"});
  assert.equal(calls.length,5);
  assert.ok(calls.every(c=>JSON.parse(c.body).test===false));
});
test("signs explicit handoff and proof and returns only known fields",async t=>{
  const clickId=randomUUID();
  const calls=sink(t,()=>Response.json({installId,firstOpen:false,attributed:true,verified:true,clickId,extra:"redact"}));
  const client=new SuperMacaw(options);
  const result=await client.verifyMobile({...mobile,signup:true,clickId,installProofId:"server-proof"});
  assert.equal(result.extra,undefined);
  assert.equal(result.clickId,clickId);
  const body=JSON.parse(calls[0].body);
  assert.equal(calls[0].url,"https://api.supermacaw.com/api/mobile/v1/verify");
  assert.equal(body.programId,programId);
  assert.equal(body.type,"mobile.verify");
  assert.equal(body.verifiedInstall,true);
  await client.verifyMobile(mobile);
  assert.equal(JSON.parse(calls[1].body).verifiedInstall,false);
});
test("invalid values, extra fields and client mode overrides never leave the process",async t=>{
  const calls=sink(t);
  const client=new SuperMacaw(options);
  for(const item of [{amount:1.1},{type:"renewal"},{provider:"mobile"},{test:false},{key:signingKey},
    {productId:{toJSON:()=>signingKey}},{orderedAt:"bad"},{currency:"usd"}]) {
    await assert.rejects(client.track({...paid,...item}),{code:"input"});
  }
  for(const item of [{installProofId:installId},{verifiedInstall:true},{customerId:"name@example.com"},{test:false}])
    await assert.rejects(client.verifyMobile({...mobile,...item}),{code:"input"});
  assert.equal(calls.length,0);
});
test("transient retry preserves original payload and idempotency key",async t=>{
  const calls=sink(t,n=>new Response(null,{status:n===1?503:204}));
  await new SuperMacaw(options).track(paid);
  assert.equal(calls.length,2);
  assert.equal(calls[0].body,calls[1].body);
});
test("redacts upstream errors and leaves rate limiting to the caller",async t=>{
  const calls=sink(t,()=>new Response(signingKey,{status:429}));
  await assert.rejects(new SuperMacaw(options).track(paid),error=>
    error.retryable && error.status===429 && !String(error).includes(signingKey));
  assert.equal(calls.length,1);
});
test("rejects receipts that do not match this installation",async t=>{
  sink(t,()=>Response.json({installId:randomUUID(),verified:true,attributed:false,clickId:null,firstOpen:false}));
  await assert.rejects(new SuperMacaw(options).verifyMobile(mobile),{code:"response"});
});
test("bounded timeout and network failures expose no request internals",async t=>{
  sink(t,()=>{throw Error(signingKey)});
  await assert.rejects(new SuperMacaw({...options,retries:0}).track(paid),
    error=>error.code==="network" && error.retryable && !String(error).includes(signingKey));
});
