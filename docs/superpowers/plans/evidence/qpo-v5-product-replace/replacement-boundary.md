# Production generator substitution — replacement-boundary

Applies only to Generator token `simplified`. `comprehensive` is the untouched Current QPO pipeline.

Source: [What does the replacement-boundary name as v5-owned vs Current QPO-retained?](../../../../.scratch/qpo-v5-product-replace/issues/02-replacement-boundary.md).

## `simplified` sequence

`0 → 0.5 → 1 → 2 → 2.5 →` Dynamic-template-v5 analyze / draft / conditional review / refactor `→ 4.5 → 5b → 7`

Does not run: Phase 3, 4a, 4c, 4b, 5a, 6.

## Dispositions

| Responsibility | Disposition |
|---|---|
| Live capture (Phase 0–1) | Current QPO-retained. Live `runDir` is the v5 `sourceRunDir`. Not the Replay Input adapter. |
| UX preflight (Phase 0.5) | Current QPO-retained. |
| Artifact index (Phase 2) | Current QPO-retained (mechanical; sits before 2.5). |
| Feature decision / coverage spine (Phase 2.5) | Current QPO-retained. |
| Coverage ledger (Phase 3) | Does not run. V5 coverage brief stands in. |
| Dynamic-template-v5 analyze / draft / conditional review / refactor | v5-owned. Replaces 4a / 4c / 4b / 5a / 6. |
| XF audit (Phase 4.5) | Current QPO-retained **after** the v5 draft. |
| Checkpoint (Phase 5b) | Current QPO-retained after XF audit. |
| Quality refactor (Phase 6) | Does not run. V5 conditional refactor owns it. |
| Finalization / Feishu (Phase 7) | Current QPO-retained. Headered `qa_plan_final.md`, `latest`, Feishu. |
| Wiki injection | Current QPO-retained via the Phase 7 / `--refine` hook. |
| `--refine` | Current QPO-retained verb against the Phase 7 final. Stamp rules on ticket 06. |
| `qa_execution_contract.json` | Do not emit on `simplified`. qa-browser-test `sidecar-absent` → v1/v2. No fake sidecar. |
| Error-analysis dashboard | Production skill `qa-plan-orchestrator`. Pipeline = this sequence. Wall time and every `trace.jsonl` stage, including v5 generate. Output tree on ticket 07. |
| qa-browser-test | No rewrite in this map. `--qa-plan` at the Phase 7 final / `latest`. |
| Live snapshot families (v5 prepare) | Requested-only. Fail closed if jira/github missing; confluence/figma only if requested; wiki miss allowed; xf not required at prepare. No Lock witness. Recorded harness still requires six. |

## Left to other tickets

- `--refine` stamp / spine binding: ticket 06 (resolved).
- Exact live output tree: ticket 07 (resolved).
- Operator dispatch loop: ticket 08 (resolved).
