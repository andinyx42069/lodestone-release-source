# Engine source snapshot rules

- Keep this repository limited to the engine, PDF reader, synthetic public
  tests and the tooling needed to reproduce this snapshot.
- Never add original reports, person-name fixtures, identifying records,
  private configuration or credentials. Use numbered Test records.
- Never import private Git ancestors or unrelated application workspaces.
- Keep parsing local. Do not add network calls, authentication, telemetry,
  upload or persistence to the shared engine.
- Preserve the existing 0.1.13 recovery bytes and original upstream tag. Never
  modify, replace, rebuild as new, or publish version 0.1.9.
- Run the complete `npm run verify` gate after relevant changes. Discovery,
  not a hard-coded test count, defines the public test suite.
- A behavior change needs an authored synthetic public `run-*.mjs` regression.
- Do not claim an upstream engine license that the source does not declare.
- This source snapshot has no publishing or deployment workflow. A public
  repository, immutable snapshot tag or new package release needs its own
  explicit release record.
