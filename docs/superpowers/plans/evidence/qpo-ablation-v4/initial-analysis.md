# BCIN-8194 QA-plan-orchestrator ablation v4 — initial analysis

- Date: 2026-08-05
- Experiment: `qpo-ablation-v4`
- Trial: `pilot-1`
- Dashboard: [http://127.0.0.1:4317/](http://127.0.0.1:4317/)
- Shared source snapshot: `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`

## Initial verdict

The control is the most comprehensive plan. The dynamic arm is the better reduced workflow. The template-only arm is the fastest and cheapest by observable calls, but it gives up more semantic detail and finished with one deterministic validation failure.

| Rank for information retention | Arm | Initial comprehensiveness score | Main conclusion |
|---:|---|---:|---|
| 1 | Control | **97/100** | Broadest structure and coverage; retains 53 normalized scenarios across 10 populated canonical layers. |
| 2 | Dynamic `<5` | **62/100** | Best ablation candidate; slightly better semantic retention and trace quality than template-only, with two LLM calls. |
| 3 | Template-only | **55/100** | Strong speed baseline, but flatter coverage, more missing/partial reference scenarios, and a title-contract failure. |

These are analyst scores, not official golden-dataset scores. The harness correctly reports all arms as `unscored` because the BCIN-8194 obligations are still candidate data awaiting human leaf adjudication.

The score rubric is: semantic retention against the control (50), canonical plan breadth (20), source traceability (15), and deterministic quality/auditability (15). Partial semantic coverage receives half credit; intentional skips are removed from that arm's semantic denominator. The control is the reference, but loses three quality points for internal count drift, historical retry/gate failures, and undeclared-fixture advisories.

## Harness, result, time, and token cost

| Arm | Harness | Result | Wall time | LLM calls | Token record | Artifacts | Trace outcome |
|---|---|---|---:|---:|---|---:|---|
| Control | Existing fixed QPO workflow: 14 reserved phases; six-source intake, artifact index, coverage spine/ledger, drafting, XF audit, three review/refactor rounds, checkpoint, quality refactor, finalization | 53 scenarios; 10 populated canonical layers; journey synthesis present | **1h 59m 25s** | **20** | **60,049 total**: 42,862 input + 17,187 output; source marked estimated | 100 | Final artifact completeness passed; trace retains 7 failed historical steps and 1 gate failure from retries |
| Template-only | Canonical template plus the same frozen six-source pack; one direct generation call; no separate evidence analysis or review/refactor call | 20 scenarios; 3 coarse layers; no journey table | **5m 37s** | **1** | **Unmeasured**; the trace records a call but no token count | 50 | 1 failed deterministic step / 1 gate: generated title omitted `BCIN-8194` |
| Dynamic `<5` | Deterministic router; mandatory `analyze` then `draft`; conditional `review` and `refactor`; budget 4, used 2 | 19 scenarios; 3 coarse layers; analysis found 14 risks and the draft retained all 14, so review/refactor were skipped | **7m 20s** | **2** | **Unmeasured**; the trace records two calls but no token counts | 52 | 0 failed steps and 0 gate failures |

The reduced-arm token values must not be reported as zero. As a rough, output-only size proxy, the template plan is approximately 4.7k–6.8k generated tokens and the dynamic analysis plus plan is approximately 6.7k–9.8k. These ranges exclude prompt/evidence input and cannot be compared directly with the control's total. Dollar cost is also not calculable because the reduced-arm model and sourced token totals were not recorded.

Observable efficiency, normalized only from wall time and call count, ranks template first, dynamic second, and control third. Relative to control, template is about **21.3× faster** with **95% fewer calls**; dynamic is about **16.3× faster** with **90% fewer calls**. Dynamic costs only **1m 44s and one call** more than template.

## Scenario numbers

### Raw plan scenarios

| Arm | Total | P0 | P1 | P2 | P3 |
|---|---:|---:|---:|---:|---:|
| Control | **53** | 15 | 27 | 10 | 1 |
| Template-only | **20** | 11 | 7 | 2 | 0 |
| Dynamic `<5` | **19** | 4 | 11 | 4 | 0 |

The control's `final_plan_summary.md` says 37 scenarios, but the normalized final plan contains 53 priority-marked scenarios. This analysis uses 53 and treats the stale 37 as a reporting defect.

### Scenarios by plan layer

| Arm | Layer breakdown |
|---|---|
| Control | EndToEnd 3; Core Functional Flows 16; Error Handling / Recovery 5; Regression / Known Risks 8; Compatibility 12; Security 1; i18n 3; Accessibility 1; Performance / Resilience 1; Out of Scope / Assumptions 3 |
| Template-only | EndToEnd 5; Functional 8; XFunc 7 |
| Dynamic `<5` | EndToEnd 5; Functional 11; XFunc 3 |

Raw count is not sufficient: one scenario may aggregate several obligations, and a long plan may split one behavior into several scenarios. The semantic comparison below therefore checks the control scenarios individually.

### Semantic comparison against the 53 normalized control scenarios

| Arm under test | Fully covered | Partially covered | Missing | Intentionally skipped | Weighted retention among non-skipped |
|---|---:|---:|---:|---:|---:|
| Template-only | 11 | 25 | 15 | 2 | **46.1%** |
| Dynamic `<5` | 12 | 24 | 13 | 4 | **49.0%** |

Weighted retention is `(covered + 0.5 × partial) / (53 − intentional skips)`. The dynamic arm is better, but only modestly: one more full match, one fewer partial, and two fewer missing scenarios. The dynamic comparator also classified ten non-scenario control category/exclusion bullets; those rows were removed here so both arms use the same 53-scenario denominator.

## Comprehensiveness analysis

### Control

The control wins on coverage breadth. It includes recovery, regression governance, compatibility matrices, localization, accessibility, responsiveness, analytics readiness, rollout controls, and release-evidence gates. It also has the only Journey Synthesis Table and the only canonical ten-layer scenario structure.

Its weaknesses are operational: nearly two hours, 20 calls, multiple review retries, six undeclared-fixture advisories, and the 37-versus-53 scenario count inconsistency. Those weaknesses argue for simplifying the workflow, but not for dropping the information-bearing phases without replacement.

### Template-only

The template arm captures the primary happy paths and creates more explicit P0 cases than the dynamic arm. It is the cleanest speed/call baseline.

Its main gaps are compatibility depth, regression and rollout controls, bounded fault recovery, mutation and exploratory evidence, legacy routes, and release governance. Twenty-five control scenarios are only partial. Its final plan also lacks an explicit `xf` trace marker even though the frozen XF artifacts were supplied, and the title failed the deterministic `BCIN-8194` contract.

### Dynamic `<5`

The dynamic arm keeps the core Snapshot notification flows, privilege gates, mobile lifecycle, REST/I-Server behavior, list/filter identity, documentation, and platform basics. The separate analysis is useful: it creates a 14-risk intermediate representation and verifies that all 14 risks reach the draft, allowing the router to skip review/refactor truthfully.

Its largest remaining gaps are bounded recovery injection, personalization and component-state contracts, provider-consumer and mutation effectiveness, analytics/Pendo, canary/rollback and final release governance, plus several legacy route, localization, accessibility, and configuration dimensions. It is structurally much flatter than the control and has no journey table.

## Recommendation

Keep the control as the quality ceiling and use dynamic `<5` as the phase-reduction candidate. Do not adopt template-only as the default based on this pilot: its time saving over dynamic is small compared with the loss of evidence analysis, auditability, and semantic coverage.

This pilot does **not** prove that a named production phase is obsolete. It shows that the dynamic arm can remove the fixed coverage-spine/ledger/drafting/review sequence from the runtime path and still retain roughly half of the control's semantic detail with two calls. Before removing phases, improve the dynamic synthesis so it restores the recurring missing families above, then run at least three trials per arm against an approved BCIN-8194 obligation set.

## Verification artifacts

- Control plan: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/ablation-v4-control-pilot-1/qa_plan_final.md`
- Control report: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/ablation-v4-control-pilot-1/run_report.json`
- Template plan: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-ablation-v4/BCIN-8194/runs/ablation-v4-template-only-pilot-1/qa_plan_final.md`
- Template report: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-ablation-v4/BCIN-8194/runs/ablation-v4-template-only-pilot-1/run_report.json`
- Dynamic analysis: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-ablation-v4/BCIN-8194/runs/ablation-v4-dynamic-lt5-pilot-1/analysis.md`
- Dynamic plan: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-ablation-v4/BCIN-8194/runs/ablation-v4-dynamic-lt5-pilot-1/qa_plan_final.md`
- Dynamic report: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-ablation-v4/BCIN-8194/runs/ablation-v4-dynamic-lt5-pilot-1/run_report.json`
- Template comparison: `/Users/xuyin/.codex/worktrees/699f/qa-skills/output/qa-plan-gap-miner/compare/template__vs__control/plan_vs_plan_report.md`
- Dynamic comparison: `/Users/xuyin/.codex/worktrees/699f/qa-skills/output/qa-plan-gap-miner/compare/dynamic__vs__control/plan_vs_plan_report.md`
