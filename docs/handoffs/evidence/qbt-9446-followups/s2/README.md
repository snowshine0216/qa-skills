# Stage 2 evidence — live producer identity

`artifact_ready.json` is a real event written by `applyV2SchedulerSideEffects` against a temp run dir (dispatch ledger `account_username: ai-admin-5`). It includes `producer_identity.accountUsername` and `requirement`, a scratch fingerprint, and no password.

The historical 9446 run `output/qa-browser-test/BCIN-9446/runs/20260910T104540Z-3bf060bd` is unchanged. Its `artifact_ready` rows still have only `kind`, `stage`, `attempt`, `id`, `unit_id`, `scratch_fingerprint`, and `timestamp` — no `producer_identity`.
