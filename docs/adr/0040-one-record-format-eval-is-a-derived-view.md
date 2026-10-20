# One record format, the extended qa-progress event lineage, with eval/ as a derived view

Status: accepted (owner approval 2026-10-19, T11 package). Spec: qa-progress spec v1.1 (amends #986).
Superseded by: ADR-0044 (T13, 2026-10-20 UTC+8). Fix-session records are no longer captured; the recorder and the `eval/` view are removed in T13-08.

Two Track A formats exist: the flat per-attempt `eval/fix-attempt.schema.json` (no writer) and the qa-progress `qa-progress/v1` recorder events (with a writer, the store, idempotency and readback). The roadmap fields are added to the **event** contract:
- reruns, as a typed rerun batch;
- `safety-scan`;
- `human-review`;
- model/effort, error type/excerpt, spec file and Jenkins URL on `task-start`/`attempt-start`;
- lines added/removed on `candidate`;
- usage turns, tool calls, tool errors, tokens, cost and wall time, through the existing `usage` events.

`eval/fix-attempt.schema.json` becomes a **read-only projection**. A `status` view emits one roadmap-shaped record per attempt, which is how the roadmap's `attempts.jsonl` view is produced. It is never written directly.
- **Why:** a single source of truth, plus the store guarantees that were already shipped (no-op replay, conflicts, pending import).
- **Rejected:** writing both formats, because they would drift, and the flat records have no identity or idempotency.
