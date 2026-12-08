# Contributing

Open an issue before large changes. For a bug report, include the version, iOS/Safari version, command type, exact reproduction steps and expected behavior. Use public test pages and dummy project details.

Run `node --check src/safari-bridge.user.js` and `node --test tests/security.test.cjs` before submitting a PR. Add tests for changes to command validation and permissions. Do not upload generated installers, pairing tokens or live database records.

Useful contributions: reproducible iPhone setup, Safari compatibility, accessibility, database policy tests and small prescriptive error-message fixes. Keep the approval boundary intact. Changes introducing background automation, writes to webpages, credential access or new destinations need a separate security review.
