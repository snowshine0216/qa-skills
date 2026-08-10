Stage 3 operator-recovery evidence
Captured from: skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md
Captured: 2026-08-10

Six-command same-attempt flow

1. prepare --campaign golden-backtest-v1
2. verify --campaign golden-backtest-v1 --inputs-only
3. run --campaign golden-backtest-v1 --case <case> --lane <lane> --trial <n> --attempt <n>
4. resume with the exact same campaign/case/lane/trial/attempt
5. evaluate with the exact same campaign/case/lane/trial/attempt
6. report --campaign golden-backtest-v1

The lifecycle persists qpo_bound before qpo_completed. qpo_bound means the
same attempt has a verified durable binding and may finish cleanup; it never
authorizes a new attempt. Exact evidence is issued and validated before
semantic work. Only canonical eligible attempts enter report denominators.

Recovery contract

- PREPARATION_PENDING, QPO_PAUSED, and EVALUATION_PAUSED are resumable.
- A paused or halted QPO requires a durable operator decision receipt for the
  same identity, supplied with --operator-decision-receipt <path>.
- Resume an interrupted QPO with the exact same identity. Never edit events,
  receipts, inputs, or archives in place.
- EVALUATION_PAUSED resumes by completing its SPAWN_MANIFEST relay and rerunning
  evaluate, never resume.
- DISPATCH_UNCERTAIN forbids redispatch. The recorded owner recovers the
  lease/claim, inspects the durable relay receipt, and resumes only after a
  same-identity operator decision.
- Invalid locks, bindings, exact checks, archives, and reports fail closed.
  Invalid/unscored rows do not enter score denominators.

Attempt-local isolation

Every run and resume uses inputs materialized from the approved lock beneath
the same attempt. The generator workspace excludes answer sets, defect reports,
design sources, and operator handoffs. Evaluation opens the durable same-attempt
binding through the answer-key firewall only after QPO completion.
