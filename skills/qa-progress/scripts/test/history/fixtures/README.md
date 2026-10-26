# Retained v1 acquisition-status fixtures

Synthetic, sanitized capture trees generated before the status repair. Each JSON stores original file bytes, request and source revision. Tests copy these bytes unchanged to temporary roots, verify their existing seals, recover the omitted source in attempt 2, and preserve original receipt/page/content-addressed report bytes. Mutable ledger/report pointers may advance.

- `v1-plans.json`: base `4b75f1a590b460abfad20f0cb83ba167c55c2c0d`, real acquisition with a reader returning a skipped EACCES run. The v1 receipt says complete despite `run-malformed`.
- `v1-github.json`: same copied base with acquisition module from `83aecf5dd`, search succeeds and detail throws. The v1 receipt says complete despite `detail-unavailable`.

The fixed `/private/tmp/history1137-source-v1-fixture` capturePath is historical fixture metadata; tests never write there. No live provider data or credentials are included. Fixture generation and status output are retained in the primary Ship run's `evidence/source-v1-fixtures.mjs` and `source-v1-generation.log`.
