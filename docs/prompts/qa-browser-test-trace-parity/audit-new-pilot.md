Audit the latest finalized BCIN-8194 qa-browser-test run as a new task. Use the dashboard at
`http://localhost:4317` and the repository verifier; do not mutate the run.

Check that the frozen expression is exactly `priority:P0`, every P0 unit is in scope, no P1/P2
unit was dispatched, the operator request and provenance are measurable, every reached phase
shows invocation inputs, prompts where applicable, outputs and artifacts, every LLM call has a
readable prompt and output path, trace health has zero loss, and the completeness gate passes.
Because this is a finalized pilot, treat every `not_run` phase as a verifier failure even if an
output artifact exists.

Run:

`node skills/qa-browser-test/scripts/verifyPilotTrace.mjs --feature BCIN-8194 --scenario priority:P0 --dashboard-url http://localhost:4317 --run-id 20260801T081000Z-f3033c81`

Return the verifier JSON, a concise per-phase traceability matrix, any dashboard screenshots,
and a list of remaining obstacles. Do not claim pass if the verifier exits nonzero.
