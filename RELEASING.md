# Release checklist

Use Semantic Versioning. A patch fixes a compatible release. A minor version adds features. Call out breaking changes explicitly during the beta. Never replace a published version.

1. Update the version in package.json and the lockfile. Add a version heading to CHANGELOG.md and update the installation instructions.
2. Run `npm ci --ignore-scripts`, `npm test` and `node check-release.mjs` with Node 24. Review the packed files, integrity, diff and clean example build. The archive must contain no credentials or customer data.
3. Configure npm trusted publishing on `@supermacaw/node` for owner `heyalizaid`, repository `supermacaw-typescript`, workflow `ci.yml` and environment `npm`. Protect that environment with reviewers and restrict release tags in repository settings. Enable repository variable `NPM_TRUSTED_PUBLISHING` with the value `enabled` after linking npm. Use a local authenticated publisher with two-factor verification for the first upload if needed.
4. Push the reviewed commit to main and create the matching `vMAJOR.MINOR.PATCH` tag. The tag workflow verifies the package, runs the tests and builds, and publishes from a separate restricted job with npm provenance. No registry token is stored. Only the release job has OIDC permission.
5. Check `npm view @supermacaw/node version dist.integrity`, install the exact version in a new project and verify the public guide. Correct mistakes with another patch version.

See [npm trusted publishers](https://docs.npmjs.com/trusted-publishers/).
