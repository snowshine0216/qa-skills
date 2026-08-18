# What production artifacts must a live v5 run still emit?

Type: research
Status: resolved
Blocked by:

## Question

A production Current QPO finalize is consumed by Feishu, `--refine`, wiki injection, `objects_to_create.json`, the execution contract, run-trace / dashboard, and later qa-browser-test. Recorded Dynamic-template-v5 writes under `output/qa-plan-orchestrator-dynamic-template-v5/` and stops at `verify` / optional `compare`.

What artifacts does Current QPO Phase 7 (and `--refine`) actually emit, and which of those do downstream consumers fail closed on? What does a recorded v5 `verify` emit today? Name the gaps a live Production generator substitution must close if the operator still types `qa-plan-orchestrator` and expects a promotable `qa_plan_final.md`.

Answer from Phase 7 / refine / v5 verification code and their tests, not from SKILL.md prose alone.

## Answer

Recorded Dynamic-template-v5 `verify` writes nothing. It only reads the experiment tree under `output/qa-plan-orchestrator-dynamic-template-v5/` and prints `{ ok, violations }`. Current QPO Phase 7 writes a headered `qa_plan_final.md` under `output/qa-plan-orchestrator/<KEY>/runs/<id>/`, then companions. Completeness fail-closes on that plan only. `--refine`, portal `--latest`, and qa-summary fail-closed on a missing `latest` / missing final. Request-fulfillment is a Phase 7 halt v5 never writes. Missing execution-contract sidecar is consumer fallback, not a halt; present-invalid is fail-closed. Do not mint `qpo-binding.json`.

A live default-on run that still behaves like recorded v5 cannot satisfy an operator who types `qa-plan-orchestrator` and expects a promotable plan: wrong skill tree, no `latest`, no Phase 7 header, no request-fulfillment, no Refine manifest, no Feishu/wiki hook.

Findings: `.scratch/qpo-v5-product-replace/research/05-production-artifacts.md`.

## Comments
