# SuperMacaw for Node.js · TypeScript beta

## What is SuperMacaw?

[SuperMacaw](https://supermacaw.com) is affiliate tracking software for web and mobile apps. Teams use it to link partner referrals to signups, paid orders and subscription renewals. This Node.js SDK sends signed evidence from your trusted backend. The SuperMacaw service validates that evidence and calculates commissions.

Sign account confirmations and checkout events on your backend. Requires Node.js 22.12+ and ES modules. Includes TypeScript declarations and has no runtime package dependencies.

[SuperMacaw](https://supermacaw.com) · [AI agents](https://supermacaw.com/agents) · [Documentation](https://supermacaw.com/docs) · [Help](https://supermacaw.com/help) · [Coding agent instructions](llms.txt)

## Install with npm

Install [@supermacaw/node 0.1.1](https://www.npmjs.com/package/@supermacaw/node/v/0.1.1) in your server project. For help, email [support@supermacaw.com](mailto:support@supermacaw.com) with a sanitized error code and your SDK version.

```sh
npm install --save-exact @supermacaw/node@0.1.1
```

### Install from GitHub

For a project that requires a Git dependency, use the matching tag.

```sh
npm install --allow-git=root "github:heyalizaid/supermacaw-typescript#v0.1.1"
```

npm 12 blocks Git dependencies by default. The option above allows direct Git dependencies for this command. For continuous integration, use `npm ci --allow-git=root` with your reviewed lockfile. On older npm versions without this option, omit the flag. Keep your global policy unchanged.

The hosted mobile API must be enabled before sending mobile events. Use [npm tests](test/client.test.mjs) offline after installing development dependencies. This is a server client for attribution and payments. Use the SuperMacaw CLI or MCP for brand administration.

## Confirm a mobile account

In your program, connect Custom API. Store its signing key in your server secret manager. Use one app-specific account ID across the app, authenticated backend and payment provider. Call this after the app receives its first open receipt. Bind the installation to the authenticated session before sending.

```ts
import { SuperMacaw } from "@supermacaw/node"

const client = new SuperMacaw({
  programId: process.env.SM_PROGRAM_ID!,
  signingKey: process.env.SM_SIGNING_KEY!,
  test: true,
})

const receipt = await client.verifyMobile({
  publishableKey: process.env.SM_PUBLIC_APP_KEY!,
  installId: installation.id,
  customerId: account.billingId,
  signup: accountCreatedNow,
})
```

Pass an optional `clickId` from an authenticated account handoff. A new-account flag must come from the server. Only attach `installProofId` after independently validating a fresh installation and checking for prior rewards. A client-generated ID or an attestation alone cannot prove eligibility. Never grant a reward from this response.

## Report a verified checkout

```ts
await client.track({
  type: "payment", eventId: charge.eventId,
  customerId: account.billingId, orderId: charge.id,
  productId: charge.productId, orderedAt: charge.timestamp.toISOString(),
  amount: charge.amountInMinorUnits, currency: charge.currency,
})
```

- **Web** — Send `identify` with a visit ID, or `signup` with the actual UTC `signedUpAt`. Include the visit ID for a newly referred account. Use `customerId` or `externalId`.
- **Mobile stores** — Include `provider: "mobile"`, the SuperMacaw `appId`, `store: "android"` or `"ios"` and the exact per-charge store transaction ID. Keep one financial reporter. When RevenueCat or Superwall reports purchases, only confirm accounts here.
- **Renewals** — Include the original `subscriptionId` on the first payment and subsequent `renewal` events. Every renewal has a new event and charge ID.
- **Reversals** — Send `refund`, `chargeback` or `chargeback_reversed` with a stable `adjustmentId`, original order ID, minor-unit amount and currency. Use cumulative refunded totals for mobile store refunds. For web refunds send the adjustment amount.

The client defaults to test mode, an eight-second timeout per attempt and one retry for temporary server or transport failures. Handle rate limits in your queue. Persist event IDs and retry the exact same body. Handle `SuperMacawError` using `code`, `status` and `retryable`. Acceptance does not guarantee a commission. Review the merchant event log and attribution checks. Never log the full payload.

## Run locally

Run `npm ci --ignore-scripts` then `npm test`. The [server example](examples/onboarding.mjs) runs without network traffic unless explicitly started with `--send-test`. For a hosted test, configure the example's five environment variables with test data and a real test installation privately.

The [customer license](LICENSE) covers authorized SuperMacaw accounts. Live traffic requires an active paid plan, a live program and valid credentials. Explicitly set `test: false` only after verification. Keep the signing key away from browsers, mobile apps, prompts and source control.
