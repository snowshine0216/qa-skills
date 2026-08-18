# Where does the live generator live and write?

Type: grilling
Status: resolved
Blocked by: 02, 04, 05

## Question

Recorded Dynamic-template-v5 lives under `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/` and writes `output/qa-plan-orchestrator-dynamic-template-v5/<KEY>/`. Production Current QPO is `scripts/run.sh` writing `output/qa-plan-orchestrator/<KEY>/`.

After Production generator substitution, where does the default generator's code live, and where does a live run write? Promote v5 into the production skill scripts? Keep the benchmark tree and wrap it from `run.sh`? Write live v5 into the production `output/qa-plan-orchestrator/` tree so `--resume`, `--refine`, and consumers keep one root?

Do not leave live operator output only in the experiment tree unless the artifact ticket proves consumers can follow it. Do not retune the recorded BCIN-8194 harness identity as a side effect.

## Answer

Live `simplified` writes in the production run tree: `output/qa-plan-orchestrator/<KEY>/runs/<run-id>/` (the same directory Phase 0–2.5 opened). `latest`, `--refine`, portal, qa-summary, and the production dashboard stay on that root. Not `output/qa-plan-orchestrator-dynamic-template-v5/`.

Recorded Dynamic-template-v5 stays under `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/` with BCIN-8194 pins untouched. Production `run.sh` wraps it: live `featureId`, computed snapshot SHA, write into that production `runDir`. Operators never call `run.mjs` by hand. How `run.sh` sequences those calls is ticket 08.

## Comments

- 2026-08-18: claimed. Grilling opened on live generator home and output. Facts: recorded v5 `SKILL = 'qa-plan-orchestrator-dynamic-template-v5'` and writes that output tree; `prepareExperiment` still lands there even with `--feature`. Production consumers (`--refine`, portal `--latest`, qa-summary, dashboard production skill) hardcode `output/qa-plan-orchestrator`. Replacement-boundary: dashboard is production `qa-plan-orchestrator`; Phase 7 `latest` on that tree. Ticket forbids retuning the recorded BCIN-8194 harness identity. Ticket 08 owns the operator loop shape.
- 2026-08-18: Round 1 agreed. Q1 = production `output/qa-plan-orchestrator/<KEY>/runs/<id>/`. Q2 = wrap recorded harness from `run.sh`; do not move pins; operators do not call `run.mjs`. Resolved.
