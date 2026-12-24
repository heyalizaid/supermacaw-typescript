import { SuperMacaw } from "@supermacaw/node";

// Example only. Read these values from the authenticated server session and
// your stored onboarding record. Never accept an arbitrary request body.
export async function confirmAccount({ installId, account, createdNow }) {
  const client = new SuperMacaw({
    programId: process.env.SM_PROGRAM_ID,
    signingKey: process.env.SM_SIGNING_KEY,
    test: true,
  });
  return client.verifyMobile({
    publishableKey: process.env.SM_PUBLIC_APP_KEY,
    installId,
    customerId: account.billingId,
    signup: createdNow,
  });
}

// Importing the module is safe. This CLI example sends nothing without an explicit flag.
if (process.argv.includes("--send-test")) {
  const receipt = await confirmAccount({
    installId: process.env.SM_TEST_INSTALL_ID,
    account: { billingId: process.env.SM_TEST_ACCOUNT_ID },
    createdNow: true,
  });
  console.log({ verified: receipt.verified, attributed: receipt.attributed });
}
