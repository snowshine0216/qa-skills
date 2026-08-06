# BCIN-8194 static streamlined v6 final report

## Verdict

No v6 profile is ready to replace the production QA-plan-orchestrator workflow. S4, S5, and S6 all failed the predeclared semantic-retention, unretained-reference, deterministic-structure, and analyst-score gates. The official result is therefore **`no_profile_selected`**, and the 53-scenario reference remains **unscored** because it has not been human-promoted to an official golden.

Within v6, **S4 is the best experimental responsibility split**. Its three-repeat median retained 56.60% of the 53 reference scenarios, scored 52.94/100 on the experimental analyst rubric, and used a mean 76,066 estimated tokens. S6 retained a similar 55.66% but scored only 28.83/100 and cost a mean 91,157 tokens. S5 was weakest at 49.06% retention and 27.89/100 while also being the slowest profile.

This is a recommendation for the next static workflow skeleton, not a production selection. The result supports removing dynamic routing, but it does **not** support removing the underlying coverage, audit, checkpoint, or repair responsibilities.

| Rank inside v6 | Profile | Generation calls | Median retention | Median analyst score | Median scenarios / P0 | Mean estimated tokens | Mean wall time | Gate |
|---:|---|---:|---:|---:|---:|---:|---:|---|
| 1 | S4 | 4 | **56.60%** | **52.94** | **24 / 9** | **76,066** | 56m 15s | Fail |
| 2 | S6 | 6 | 55.66% | 28.83 | 0 / 0 | 91,157 | **55m 19s** | Fail |
| 3 | S5 | 5 | 49.06% | 27.89 | 0 / 0 | 83,616 | 69m 28s | Fail |

The zero scenario/P0 counts for most S5 and all S6 repeats are parser failures, not evidence of concise plans. The semantic evaluators could still compare prose to the references, but the candidates did not satisfy the canonical scenario syntax.

## What was tested

All profiles used the same frozen 42-file intake snapshot and preserved every requested source family: Jira, Confluence, GitHub/PR, Figma, wiki retrieval, and XF retrieval. Twelve Figma PNGs were included and visually inspected. No source was refetched or removed.

| Identity | SHA-256 |
|---|---|
| Six-family source snapshot | `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0` |
| Boilerplate | `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2` |
| Matrix registry | `caf21a30f2be4bef6743d82a8ca7f21dbfd84f25fda5cf2fadb20f9120c0615d` |
| Evaluator prompt | `09ff5cbd49f1b7b7733f376615efa750c54a9c28dd7f254e94f04c01c380e285` |
| Evaluator rubric | `d06650b790dba92b36f2286fd3b9e6c73ab9edba0536c3f33c0c19f13a1f4ae6` |
| 53-scenario reference plan | `82c757119b50e799c72cefdcf427ee7ffd6d675ebd55808558acecc082352714` |

Each measured repeat used two independent blind evaluators. They scored all 53 references in randomized order as full, partial, missing, or skipped. The deterministic conservative join counted a reference as full only when both evaluators said full, and counted partial only when neither evaluator said missing/skipped. Evaluator agreement ranged from 81.13% to 90.57%, above the 80% adjudication threshold for every repeat.

Token totals include generation and the two evaluation calls. The runtime did not expose exact counters, so every value is explicitly **estimated** from persisted prompt/output bytes; no completed call is recorded as zero or omitted. Generation-call counts below exclude the two evaluators.

## Harnesses

| Profile | Fixed static sequence | Generation calls | Evaluation calls | Total model calls per valid run |
|---|---|---:|---:|---:|
| S4 | coverage spine → combined ledger/draft package → unified audit → final refactor | 4 | 2 | 6 |
| S5 | coverage spine → coverage ledger → canonical draft → unified audit → final refactor | 5 | 2 | 7 |
| S6 | coverage spine → coverage ledger → canonical draft → coverage/XF audit → checkpoint/quality audit → final refactor | 6 | 2 | 8 |

The call graph was immutable inside each trial. Generated content could not add, skip, reorder, retry, or route calls. Audit calls were report-only, and final refactor was the only generation responsibility allowed to repair the draft.

## Measured repeat results

### S4 — four generation calls

| Trial | Full / partial / missing / skipped | Retention | Agreement | Scenarios | P0 | Structural violations | Audit closure | Analyst score | Estimated tokens | Wall time |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| `s4-repeat-r3-1` | 19 / 17 / 17 / 0 | 51.89% | 84.91% | 31 | 9 | 9 | Fail | 52.94 | 75,009 | 53m 0.312s |
| `s4-repeat-r3-2` | 26 / 10 / 16 / 1 | 58.49% | 84.91% | 24 | 9 | 11 | Fail | 65.25 | 80,979 | 56m 12.656s |
| `s4-repeat-r3-3` | 21 / 18 / 13 / 1 | 56.60% | 81.13% | 0 | 0 | 121 | Fail | 29.30 | 72,210 | 59m 31.831s |
| **Median (range)** | 21 / 17 / 16 / 1 | **56.60% (51.89–58.49%)** | 84.91% | **24 (0–31)** | **9 (0–9)** | 11 (9–121) | 0/3 pass | **52.94 (29.30–65.25)** | **75,009 (72,210–80,979)** | **56m 12.656s** |

S4 failed six declared gates: median retention below 85%, more than two unretained references, structural violations, scenario range above 10, P0 range above 4, and median analyst score below 90.

### S5 — five generation calls

| Trial | Full / partial / missing / skipped | Retention | Agreement | Scenarios | P0 | Structural violations | Audit closure | Analyst score | Estimated tokens | Wall time |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| `s5-repeat-r3-1` | 18 / 21 / 13 / 1 | 53.77% | 90.57% | 0 | 0 | 129 | Fail | 27.89 | 78,520 | 67m 14.149s |
| `s5-repeat-r3-2` | 12 / 22 / 18 / 1 | 43.40% | 90.57% | 74 | 14 | 21 | Pass | 62.70 | 96,383 | 68m 23.674s |
| `s5-repeat-r3-3` | 16 / 20 / 17 / 0 | 49.06% | 81.13% | 0 | 0 | 98 | Fail | 25.53 | 75,944 | 72m 47.565s |
| **Median (range)** | 16 / 21 / 17 / 1 | **49.06% (43.40–53.77%)** | 90.57% | **0 (0–74)** | **0 (0–14)** | 98 (21–129) | 1/3 pass | **27.89 (25.53–62.70)** | **78,520 (75,944–96,383)** | **68m 23.674s** |

S5 failed the same six gates. Separating ledger construction from drafting did not improve retention and created the widest formatting variance.

### S6 — six generation calls

| Trial | Full / partial / missing / skipped | Retention | Agreement | Scenarios | P0 | Structural violations | Audit closure | Analyst score | Estimated tokens | Wall time |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| `s6-repeat-r3-1` | 20 / 19 / 14 / 0 | 55.66% | 90.57% | 0 | 0 | 131 | Fail | 28.83 | 95,632 | 58m 32.935s |
| `s6-repeat-r3-2` | 17 / 19 / 17 / 0 | 50.00% | 81.13% | 0 | 0 | 110 | Fail | 26.00 | 88,260 | 55m 37.251s |
| `s6-repeat-r3-3` | 21 / 19 / 12 / 1 | 57.55% | 84.91% | 0 | 0 | 105 | Fail | 29.77 | 89,579 | 51m 46.356s |
| **Median (range)** | 20 / 19 / 14 / 0 | **55.66% (50.00–57.55%)** | 84.91% | **0 (0–0)** | **0 (0–0)** | 110 (105–131) | 0/3 pass | **28.83 (26.00–29.77)** | **89,579 (88,260–95,632)** | **55m 37.251s** |

S6 passed only the scenario- and P0-range gates, and only because the parser found zero canonical scenarios in all three outputs. It still failed retention, unretained-reference, structural, and analyst-score gates. Splitting the audit added cost without fixing the output contract.

## Pilots and correction cost

The first two S4 pilot IDs are preserved rather than overwritten:

| Trial | Status | What happened | Traceable cost |
|---|---|---|---:|
| `s4-pilot-1` | Abandoned diagnostic | Initial harness path attempted one failed LLM call but did not produce a valid model output. It is excluded from semantic/cost comparisons. | One failed call; usage unmeasurable, not zero |
| `s4-pilot-r2-1` | Invalid/in progress | Prompt contracts used unsupported root aliases and object source references. It is excluded from cohorts and retained as revision evidence. | 1 call; 3,343 input + 20,457 output = 23,800 estimated tokens |
| `s4-pilot-r3-1` | Valid | 21 / 16 / 16 / 0; 54.72% retention; 0 parsed scenarios; analyst 28.36 | 65,301 estimated tokens; 38m 50.399s |
| `s5-pilot-r3-1` | Valid | 20 / 19 / 13 / 1; 55.66% retention; 0 parsed scenarios; analyst 28.83 | 79,399 estimated tokens; 33m 57.465s |
| `s6-pilot-r3-1` | Valid | 15 / 22 / 16 / 0; 49.06% retention; 63 scenarios / 13 P0; analyst 62.53 | 86,448 estimated tokens; 37m 59.630s |

The invalid r2 pilot is prompt-contract correction cost, not evidence against S4 quality. All repeat results use revision 3 identities.

## Cost and elapsed-time analysis

| Profile | Repeat input tokens | Repeat output tokens | Repeat total | Mean per repeat | Summed repeat wall time | Mean wall time |
|---|---:|---:|---:|---:|---:|---:|
| S4 | 108,312 | 119,886 | 228,198 | **76,066** | 168m 45s | 56m 15s |
| S5 | 110,866 | 139,981 | 250,847 | 83,616 | 208m 25s | 69m 28s |
| S6 | 118,179 | 155,292 | 273,471 | 91,157 | 165m 57s | **55m 19s** |
| **All nine repeats** | **337,357** | **415,159** | **752,516** | **83,613** | **543m 7s** | **60m 21s** |

The three valid pilots add 231,148 estimated tokens and 110m 48s of summed run time. Thus all valid v6 runs consumed **983,664 estimated tokens** and **653m 54s** of summed run time. Including the invalid r2 prompt-contract pilot gives **1,007,464 traceable estimated tokens**. The abandoned diagnostic has no measurable usage and is not silently counted as zero.

Runs overlapped across at most two workers, so summed per-run wall time is the fair profile cost metric; it is not the operator’s end-to-end elapsed clock.

S4 achieved about **14.15 retention percentage points per generation call**, versus 9.81 for S5 and 9.28 for S6. Its mean token cost was about **1,344 tokens per retained percentage point**, versus 1,704 for S5 and 1,638 for S6. These are efficiency diagnostics, not quality gates.

## Comparison with v5 and the control

| Workflow | Median retention | Analyst score | Median scenarios | Generation calls | Token record | Wall time | Interpretation |
|---|---:|---:|---:|---:|---:|---:|---|
| Production control | 100% reference | 97/100 experimental | 53 | 20 | 60,049 estimated | 1h 59m 25s | Quality ceiling |
| Dynamic boilerplate v5 | 72.12% | 85/100 experimental | 45 | 4 median | 31,597 estimated median | 31m 2.675s median | Best reduced workflow tested so far |
| Static S4 v6 | 56.60% | 52.94/100 experimental | 24 | 4 | 75,009 estimated median | 56m 12.656s median | Best v6 skeleton, but regression from v5 |
| Static S6 v6 | 55.66% | 28.83/100 experimental | 0 parsed | 6 | 89,579 estimated median | 55m 37.251s median | More calls did not repair structure |
| Static S5 v6 | 49.06% | 27.89/100 experimental | 0 parsed | 5 | 78,520 estimated median | 68m 23.674s median | Weakest v6 profile |

V5 remains the best reduced end-to-end workflow measured. V6’s matrix and audit responsibilities were more explicit, but the calls did not reliably serialize or bind the required boilerplate, ledger, matrix, and audit identities. The v6 failure is therefore not evidence that dynamic routing itself was beneficial; v5 used all four calls in all three repeats, so its content-driven router made no measured savings. It is evidence that the v6 responsibility/output contracts need redesign before a static replacement can match v5.

## Comprehensiveness and error analysis

Across all three v6 profiles, repeated missing or partial references concentrate in four groups:

1. **Coverage construction:** exact Snapshot model-state actions, notification-field semantics, BI Web saved-variant execution/open-result behavior, empty-list lifecycle, deployment-family routes, History List content/serialization/version boundaries, and complete locale/fallback inventory.
2. **Audit capacity:** mutation gates, exploratory interruption/recovery, rollout/rollback evidence, owner-bound security/recovery/scalability/compliance/accessibility gates, and final sign-off reconciliation remained missing or partial even after one or two audit calls.
3. **Contract/harness binding:** canonical headings and priority syntax, scenario-to-ledger bindings, source-traceability enum values, Journey Synthesis nodes, template digest, and unique audit finding IDs were frequently invalid. This explains the 0-scenario parser outcomes and high structural-violation counts.
4. **Reference/source uncertainty:** the matrix registry correctly exposed two frozen-source gaps—complete locale/fallback manifest evidence and owner-bound release-governance evidence. Those gaps are legitimate quality failures, but they must be separated from systemic serialization/binding errors.

Examples that were missing or partial in all three repeats of at least two profiles include:

| Reference | Scenario | Repeated pattern |
|---|---|---|
| REF-006 | Notification changes safely ignore a subscription without email settings | Missing in every S5/S6 repeat; weak in S4 |
| REF-016 | Email filter remains the comparison baseline | Missing/partial across every profile |
| REF-019 | CI contract suite preserves subscription requests across provider/consumer boundaries | Missing/partial across every profile |
| REF-030 | Mutation gate rejects plausible defects in every changed subscription behavior | Missing in all nine repeats |
| REF-031 | Time-boxed exploratory charter probes interruption and recovery risks | Missing in all nine repeats |
| REF-032 | Controlled rollout uses monitored canaries and a tested rollback trigger | Missing/partial across every profile |
| REF-048 | Complete dialog-string inventory resolves in every shipped locale and fallback | Missing/partial across every profile |
| REF-052 | Release evidence reconciles results, defects, waivers, risks, owners, and sign-off | Missing/partial across every profile |
| REF-053 | Final go/no-go binds checkpoint evidence to accountable sign-off | Missing/partial across every profile |

The full per-reference dispositions remain in each cohort’s `missing_partial_clusters.json` and each run’s `semantic_comparison.json`.

## Responsibility-level recommendation

Remove the dynamic workflow router, but keep the workflow static and responsibility-complete. Start from four generation calls because S4 was the most cost-effective v6 profile and because v5 already used four calls every time:

1. **Evidence and coverage spine:** preserve all six intake families and construct the authoritative coordinate inventory.
2. **Ledger plus deterministic scenario skeleton:** construct the ledger, then render the exact boilerplate and scenario shells mechanically. The model fills bounded fields; it does not freeform the canonical Markdown structure.
3. **Single lane-separated audit:** retain coverage, XF, checkpoint, and quality as explicit responsibility objects with one unique finding namespace and executable closure checks.
4. **Final bounded repair:** only fill or repair the deterministic skeleton and close named findings; never re-author the plan format.

Four calls are an initial profile, not a hard ceiling. If that profile fails exact template, parser, source-binding, ledger-binding, or finding-namespace gates, add a **fifth deterministic format/binding verification responsibility**. Do not spend the fifth call on another general prose audit: S6 demonstrates that an extra general audit does not fix serialization and binding failures.

| Responsibility | Recommendation | Evidence |
|---|---|---|
| Six-family intake | Retain | Identical in all runs; source removal was not tested. |
| Coverage spine | Retain | Semantic gaps remained despite the matrix registry. |
| Coverage ledger | Retain, with deterministic rendering | S5 separation alone did not help, but freeform bindings repeatedly failed. |
| Canonical grouping | Make deterministic | Zero-scenario parser outcomes show this is a formatting responsibility, not a useful freeform generation phase. |
| XF review | Retain as an audit lane | Retrieval was preserved; obsolescence was not established. |
| Checkpoint/quality review | Retain as audit lanes | Release evidence and accountable sign-off were repeatedly missing. |
| Review/refactor | Retain one bounded repair | Every tested profile needed it; no profile passed after repair. |
| Dynamic routing | Remove | V5 chose all four calls in 3/3 repeats; no measured savings. |
| Additional calls | Conditional after cohort evidence | Add format/binding verification first; do not add unbounded general audits. |

Before considering production migration, rerun the same frozen cohort and require median retention at least 85%, no more than two unretained references per run, zero deterministic/structural violations, scenario range at most 10, P0 range at most 4, audit closure in every run, and median analyst score at least 90. Human promotion of the 53 obligations is still required before the score can become official.

## Instrumentation and artifacts

- Dashboard: [http://127.0.0.1:4317/](http://127.0.0.1:4317/)
- Dashboard filter: `qa-plan-orchestrator-static-streamlined-v6`, feature `BCIN-8194`
- Valid v6 records: 12 finalized runs (three valid pilots and nine repeats)
- Preserved diagnostics: one abandoned run and one in-progress invalid revision-2 pilot
- Representative dashboard evidence: `output/playwright/qpo-static-streamlined-v6/s6-repeat-r3-3-dashboard.png`
- Raw run root: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/`
- Raw cohort roots: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/cohorts/`
- Machine-readable committed summary: `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/cohort-summary.json`

The dashboard was verified with all 14 v6 run records visible: 12 finalized, one abandoned, and one in progress. The representative S6 run displayed its exact six generation stages plus two evaluation calls, 112 artifacts, 89,579 estimated tokens with zero unmeasured calls, and the pinned profile/source/template identities.

## Limitations

- BCIN-8194 is one feature and one frozen evidence snapshot; the ranking does not yet generalize to other feature types.
- The 53 scenarios are a candidate reference, not a human-approved golden.
- Token counts are byte-based estimates, not exact model-runtime counters.
- Blind semantic evaluation reduces author bias but can still vary at full/partial boundaries.
- Scenario/P0 counts depend on exact canonical syntax; zero counts reveal contract failure and cannot be interpreted as concise coverage.
- Parallel workers reduce operator elapsed time but do not reduce summed model/run cost.
