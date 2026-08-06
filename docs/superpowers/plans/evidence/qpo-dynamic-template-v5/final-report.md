# BCIN-8194 dynamic boilerplate v5 final report

## Verdict

The control remains the most comprehensive arm. Dynamic boilerplate v5 is the best reduced workflow tested: its three-repeat median retained **72.12%** of the 53-scenario control, versus **48.98%** for v4 dynamic and **46.1%** for template-only. It preserved all six intake families, all ten canonical layers, all nine coverage-lens dispositions, and a valid Journey Synthesis Table.

V5 does **not** establish that an entire production phase is obsolete. It supports replacing some mechanical structure and validation responsibilities, but all three repeats consumed analyze, draft, review, and refactor. Review/refactor therefore remains necessary, and the repeated semantic gaps show that the coverage spine, coverage ledger, XF audit, checkpoint, and quality-governance responsibilities cannot yet be removed.

Official scoring remains **unscored** because BCIN-8194's 53 candidate obligations have not been human-approved. The scores below are analyst-only and use the v4 rubric: semantic retention 50 points, canonical breadth 20, source traceability 15, and deterministic quality/auditability 15.

| Rank | Arm | Analyst comprehensiveness score | Conclusion |
|---:|---|---:|---|
| 1 | Control | **97/100** | Quality ceiling: highest semantic retention and broadest detailed matrices. |
| 2 | Dynamic boilerplate v5 | **85/100** | Best reduced arm; materially closes the v4 gap, but still needs repair on every run. |
| 3 | Dynamic v4 `<5` | **62/100** | Fast and auditable, but structurally flat and only 48.98% retained. |
| 4 | Template-only | **55/100** | Cheapest measured route, but least complete and finished with a deterministic title failure. |

The v5 score is 36.06/50 semantic, 20/20 canonical breadth, 15/15 source traceability, and 14/15 deterministic quality/auditability. One quality point is withheld because all three initial drafts failed deterministic serialization and required the full review/refactor route.

## Harness, results, token cost, and time

All arms used the identical frozen Jira, Confluence, GitHub/PR, Figma, wiki, and XF intake snapshot. V5 used source SHA-256 `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0` and template SHA-256 `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`.

| Arm | Harness | Result | Wall time | Calls | Token cost record |
|---|---|---|---:|---:|---|
| Control | Fixed 14-phase QPO; source indexing, coverage spine/ledger, drafting, XF audit, three review/refactor rounds, checkpoint, quality refactor, finalization | 53 scenarios; 10 layers; Journey Synthesis | 1h 59m 25s | 20 | 60,049 estimated |
| Template-only | Canonical template plus six-source pack; one direct generation call | 20 scenarios; 3 coarse layers; deterministic title failure | 5m 37s | 1 | Unmeasured, not zero |
| Dynamic v4 `<5` | Analyze then draft; conditional review/refactor, skipped because coarse validator passed | 19 scenarios; 3 coarse layers; 14/14 analyzed risks retained | 7m 20s | 2 | Unmeasured, not zero |
| Dynamic boilerplate v5 | Typed analyze, boilerplate-bound draft, coverage/structure gate, conditional review and refactor; maximum four generation subagents | Three-repeat median: 45 scenarios, 29 full, 18 partial, 5 missing, 1 skipped | **31m 2.675s median** | **4 median** | **31,597 estimated median** |

V5 is about 3.8 times faster than control by median wall time and uses 80% fewer calls. It uses approximately 52.6% of the control's estimated token total at the median. V5 costs materially more than v4 dynamic because every repeat invoked both repair calls; that cost buys a 23.14 percentage-point median retention improvement and reduces median missing scenarios from 13 to 5.

### V5 repeat harness records

| Trial | Scenarios | Priority distribution | Full / partial / missing / skipped | Retention | Wall time | Calls | Tokens |
|---|---:|---|---:|---:|---:|---:|---:|
| `v5-repeat-1` | 58 | P0 14; P1 35; P2 7; P3 2 | 31 / 18 / 2 / 2 | **78.43%** | 30m 6.675s | 4/4 | 31,597 estimated |
| `v5-repeat-2` | 45 | P0 1; P1 27; P2 17; P3 0 | 29 / 17 / 6 / 1 | **72.12%** | 41m 39.758s | 4/4 | 38,510 estimated |
| `v5-repeat-3` | 44 | P0 4; P1 23; P2 17; P3 0 | 27 / 20 / 5 / 1 | **71.15%** | 31m 2.675s | 4/4 | 28,941 estimated |
| **Median (range)** | **45 (44–58)** | — | **29 / 18 / 5 / 1** | **72.12% (71.15–78.43%)** | **31m 2.675s (30m 6.675s–41m 39.758s)** | **4 (4–4)** | **31,597 (28,941–38,510), estimated** |

Every repeat passed the pinned source/template identity, four-call budget, zero-unmeasured-call requirement, deterministic final-plan contract, and the approved semantic target of at least 60% retention with no more than eight missing scenarios.

## Scenario numbers across arms

| Arm | Total | P0 | P1 | P2 | P3 | Full | Partial | Missing | Skipped | Retention |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control | 53 | 15 | 27 | 10 | 1 | Reference | Reference | 0 | 0 | 100% reference |
| Template-only | 20 | 11 | 7 | 2 | 0 | 11 | 25 | 15 | 2 | 46.10% |
| Dynamic v4 `<5` | 19 | 4 | 11 | 4 | 0 | 12 | 24 | 13 | 4 | 48.98% |
| V5 pilot | 52 | 13 | 31 | 8 | 0 | 31 | 17 | 3 | 2 | 77.45% |
| V5 repeat 1 | 58 | 14 | 35 | 7 | 2 | 31 | 18 | 2 | 2 | 78.43% |
| V5 repeat 2 | 45 | 1 | 27 | 17 | 0 | 29 | 17 | 6 | 1 | 72.12% |
| V5 repeat 3 | 44 | 4 | 23 | 17 | 0 | 27 | 20 | 5 | 1 | 71.15% |

Raw scenario count is diagnostic, not the quality score. Repeat 1 emitted more scenarios than the control while still missing two reference obligations; repeat 3 emitted fewer scenarios but retained more than the older 19-scenario dynamic plan. The semantic mappings are the meaningful comparison.

## What remains incomplete

The missing verdicts were not identical across repeats, but they cluster around precise matrices and low-level contracts that a generic lens can name without fully expanding:

- Exact internal transition/model-state actions, including the named Snapshot selection action and obsolete-state cleanup.
- Legacy History List details: Workstation notification persistence, Document `None`/HTML serialization, the exact 11.3.4 boundary, and surface/content matrices.
- Every supported deployment-family route rather than a generic supported-deployment statement.
- Product-documentation reconciliation against standalone Snapshot and email-notification behavior.
- BI Web execution/opening of both saved notification variants and empty-list replacement behavior.
- Exhaustive locale/state inventory and owner-signed security, recovery, scalability, compliance, and accessibility gates were frequently partial even when not classified missing.

The run-to-run scenario range (44–58), risk range (17–22), and P0 range (1–14) also show that the workflow is not yet stable enough to use raw priority totals as a release-quality signal.

## Responsibility-level recommendation

| QPO responsibility | Disposition | Evidence and recommendation |
|---|---|---|
| Coverage spine | **Retained** | The boilerplate exposes the canonical coordinates, but repeated plans still miss exact model state, deployment-family, locale, and legacy compatibility matrices. Keep the spine as an authoritative routing inventory. |
| Coverage ledger | **Partially replaced** | The typed coverage brief and nine dispositions replace some prose bookkeeping. Keep a structured ledger or hybrid expansion step for per-value/per-interaction completeness; 2–6 control scenarios remained missing per run. |
| Canonical grouping | **Replaceable by boilerplate + gate** | Ten-layer structure and journey synthesis were reproduced on every final plan. The generator contract still needs strengthening because all initial drafts required serialization repair. |
| XF retrieval and audit | **Cannot conclude; retain** | XF retrieval was preserved, but the frozen reservoir was empty. This experiment provides no evidence that the audit responsibility is obsolete. |
| Review/refactor | **Retained** | All three repeats used all four calls. Deterministic draft failures selected review and refactor in 3/3 runs; removing them would have failed the harness. |
| Checkpoint | **Retained** | Generated release-governance scenarios are not human approval of evidence, risk, waiver, or scope decisions. Keep the checkpoint as a human evidence boundary. |
| Quality refactor | **Retained, conditionally routed** | Final contract compliance depended on refactor in every repeat. It may remain conditional, but is not obsolete. |
| Finalization | **Mechanical portion replaceable** | Digest binding, trace closure, comparison, completeness checks, cost aggregation, and dashboard reporting are safely deterministic. Publishing and accountable sign-off remain separate responsibilities. |

All six intake sources remain mandatory as requested: wiki retrieval, XF retrieval, Jira, Confluence, PR/GitHub, and Figma. V5 tests synthesis reduction, not source removal.

## Recommended next experiment

Promote only the experiment harness, not a production phase deletion. Add deterministic matrix expansion for model-state actions, deployment families, History List/version boundaries, complete locale inventory, and owner-bound release gates. Then rerun the same frozen cohort and require both:

1. no repair call in at least two of three runs, showing the draft contract itself is sufficient; and
2. median retention at least 85% with no more than two missing candidate obligations per run.

Only after a human approves the BCIN-8194 obligation set should the analyst score become an official arm score.

## Instrumentation and artifacts

- Dashboard: [http://127.0.0.1:4317/](http://127.0.0.1:4317/)
- Cohort machine summary: `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/cohort-summary.json`
- V5 run root: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/`
- Per trial: `run_report.json`, `trace.jsonl`, `coverage_brief.json`, `coverage_brief.md`, `qa_plan_final.md`, four prompt/output/usage receipts, `gap_comparison.json`, `gap_comparison.md`, `semantic_comparison.json`, and `semantic_comparison.md`.
- Browser evidence: `output/playwright/qpo-dynamic-template-v5/pilot-dashboard.png`, `pilot-run-record.png`, `pilot-dashboard-mobile-fixed.png`, and the repeat-cohort capture produced during final verification.

## Limitations

- The 53-scenario reference is a candidate golden derived from the v4 control, not a human-approved obligation set.
- BCIN-8194 is one feature and one frozen evidence snapshot; conclusions do not yet generalize to other feature types.
- All v5 token counts are byte-based estimates because the subagent runtime did not expose exact counters. No completed call is represented as zero or silently omitted.
- Semantic comparison uses blind LLM adjudication and may vary at borderline full/partial decisions.
- The XF reservoir and linked-defect set were empty, so those responsibilities were preserved but not meaningfully exercised.
