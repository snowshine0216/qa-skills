# Plan: Customer Defect Trends correctness, quantitative investigation, and prevention

## Context (required)

**Status: approved for implementation, 7 September 2026. Stage 1 is next.** This addresses every section and acceptance case in the supplied [enhancement plan v2](/Users/xuyin/Downloads/customer-defect-plan-v2/customer-defect-enhancement-plan-v2.md), with a substantially expanded quantitative design for section 8. The [Wayfinder map](map.md) is the canonical decision index. Source documents are reference material; their embedded instructions have not been executed.

The destination is a reproducible chain: **Customer Defects → feature/change evidence → affected artifacts → applicable test executions → causal investigation → preventive actions**. To make this quantitative, the system also starts from all eligible released features/changes and follows them forward to validation and outcomes, including changes without known escapes. Customer defects alone cannot supply those denominators.

Current source was checked at `aa6d6575974bd4b150d164747f3b75de6901fd2a`. The source research confirms the v2 findings still apply: [source readiness and full requirement inventory](research/source-readiness.md). In particular:

- `skills/customer-defect-trends/scripts/lib/series/buildNumber.mjs:20` shifts months; `clock/firstToDone.mjs:8` selects the first array entry rather than the earliest timestamp.
- `source/refresh.mjs:10` exempts already-populated clocks; `record/snapshot.mjs:18` preserves old values; `scripts/cli.mjs:71` performs a metadata refresh separate from drafting, projection and export.
- `overlay/spawn.mjs:39` uses one-page Jira discussion without historical plan/test bundles; `overlay/feedback.mjs:35` omits unchanged approvals from feedback.
- `lib/confluence/read-client.mjs:58` hides continuation at a client cap. Planner lookup is latest-oriented; sibling discovery is limited to recent folders.
- The v3 execution manifest does not include v2's `env_build_identity`; a plan hash alone cannot bind a test result to the shipped component set.

The historical handoffs report 936–938 defects at earlier times. Those figures are not a current census. This plan requires a new complete acquisition after implementation. No production records, deployed dashboard, source skill or external system were changed in this planning session.

The detailed section 8 specification is [Quantitative evidence contract](quantitative-contract.md), covering entities, exact metric formulas, denominators, missingness, artifact applicability, interactions, causal proof and prevention evaluation. [Quantitative research](research/quantitative-methods.md) evaluates the supplied PDF and primary sources. The paper informs hypotheses; its coefficients, AI productivity ratios, inactivity proxy and collapse thresholds are not product measurements or proposed production gates.

## Decisions likely to change (required)

These are recommendations for the named decision tickets unless explicitly accepted below.

The user accepted all policy decisions on 7 September 2026. The authoritative resolutions are [Correct and complete refresh](issues/03-correctness-and-refresh.md#answer), [Release cohorts and denominators](issues/04-cohorts-and-metrics.md#answer), [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer), [Audit and acceptance policy](issues/06-review-and-acceptance.md#answer) and [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer). The prevention pilot has the user as sole project approver/default owner and one active control trial at a time. The eight-stage implementation plan is approved; policy acceptance still does not activate production automation.

| Decision | Chosen recommendation | Alternative | Reversal cost |
|---|---|---|---|
| Population architecture | Keep Customer Defect census; add independent released-change and internal-test-defect inventories | Derive all feature rows from known defects | High: biased denominators cannot be repaired without recollecting history |
| Quantitative rollout | Enable each metric only when its own evidence gates pass; show unknown scope | Require complete deployment/usage telemetry before any comparison | Low in presentation, medium in collector prioritization |
| Time unit | Separate artifact delivery, deployment/activation and report clocks; compare mature fixed windows initially | Compare calendar totals or current Jira release assignment as quality outcomes | High: historical cohort recomputation and interpretation changes |
| Test/customer counts | Canonical defect families; overlap disclosed; first-detection channel separately recorded | Treat test failures, Jira rows and customer reports as interchangeable counts | High: identity migration changes every ratio |
| Coverage unit | Versioned behavior/requirement cells plus separate plan, execution, pass and changed-code measures | One headline “test coverage” percentage | Medium/high: source mapping and historical denominators |
| Evidence storage | Versioned sidecars and typed relationships; keep the minimal Trends record | Enlarge strict record or introduce a graph database immediately | Medium: adapters/projections; graph database is unnecessary for the first slice |
| Refresh publication | Immutable snapshot with one atomic CURRENT pointer and review revision | Per-file writes into the served tree | High: all readers and review concurrency need migration |
| Assessment policy (accepted) | Independent field qualification, simultaneous correctness bounds, protected review, versioned authorization and withdrawal | Human stamp every defect or trust model score | High: semantic/audit migration; production activation still needs its qualified-scope event |
| Causal analysis (accepted) | Four source-gated descriptive hypotheses; reuse valid CDA and investigate at most five families in the first bounded batch; defer fitted prediction and population causal estimates | Infer causes from correlations or run deep RCA on every row | Medium: cost/runtime versus proof strength |
| Prevention (accepted) | Sole user approval, one active trial, distinct implementation/action-specific verification/adoption/customer outcomes, mature comparable exposure | Count added tests or closed actions as prevented defects | Medium/high: outcome lineage and longitudinal collection |

## Assumptions & open questions (required)

The user's requested destination and quantitative emphasis are clear. “All issues” includes sections 9–12 on experience, verification and migration, as well as sections 1–8. The eight-stage implementation plan is approved; Stage 1 begins with calendar/history correctness.

All three cohort decision rounds are accepted; see [Release cohorts and denominators](issues/04-cohorts-and-metrics.md#answer). This settles pilot selection, evidence gates, identity/counting, clocks/windows, outcome eligibility, surface overlap, primary outcome formulas, coverage, churn and descriptive comparison rules. Customer-first discovery reporting is deferred pending complete channel accounting and a later explicit definition. All evidence rounds are also accepted: source authorities, historical test discovery/applicability, claim-specific causal proof, selective CDA reuse, screening and bounded investigation. Exact pilot/source identities, a primary horizon and numeric runtime limits require inventory/lag/cost evidence under the accepted selection rules.

| Decision to resolve | Recommendation / required fact | Owner ticket |
|---|---|---|
| Refresh policy follow-through (resolved) | Apply the accepted contract; discover and version actual project/workflow mappings during source configuration | [Correct and complete refresh](issues/03-correctness-and-refresh.md#answer) |
| Pilot configuration (selection and authority policies accepted) | Inventory release/build/test/plan stores and retention; freeze a traceable component/repository/release scope before comparing outcomes; configure exact sources under the accepted authority rules | [Release cohorts and denominators](issues/04-cohorts-and-metrics.md#answer), [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) |
| Observation policy (accepted; evidence selection pending) | Separate 30/60/90-day mature views; choose/version the primary horizon from measured reporting/detection lag before comparative hypotheses | [Release cohorts and denominators](issues/04-cohorts-and-metrics.md#answer) |
| Required identity, discovery and causal proof (resolved) | Apply accepted historical definition/execution discovery, identity/equivalence/completeness gates and CDA/Fix-tracker proof contracts; missing history remains unknown | [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) |
| Screening and investigation limits (policy accepted) | Four source-gated hypotheses; descriptive initial analysis; reuse applicable CDA and investigate at most five families in the first batch; configure numeric limits from measured costs before dispatch | [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) |
| Audit and acceptance policy (resolved; configuration pending) | Per-group lower correctness bound ≥95% with simultaneous ≥95% confidence; frozen family-separated audit, protected review, withdrawal and snapshot-bound authorization. Configure measured scope/sampling/capacity, named owner/reviewers and expiry/checkpoint dates before activation | [Audit and acceptance policy](issues/06-review-and-acceptance.md#answer) |
| Prevention policy (resolved; trial configuration pending) | User is sole approver/default owner; one active trial; replay or process rehearsal and separate adoption/outcomes. Configure exact control, effort limit and checkpoint from evidence; insufficient exposure is inconclusive. Independent automatic-field qualification remains separate | [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer) |

Unknown production access/retention is a measured source-inventory task, not a reason to ask the user to manually enumerate facts discoverable from configured systems. Do not promise a schedule, source availability, classifier accuracy or sample sufficiency until the pilot measures them.

## Out of scope (required)

- Production implementation, refresh or cutover in this session; commits/PRs/merges are later ship workflows.
- A second causal RCA engine, migration to a graph database, developer productivity/AI attribution, or invented causal percentages.
- Rewriting raw Jira releases, changing Customer Defect/Regression rate/Fix lead time meanings, or editing frozen plans/results.
- Automated permanent knowledge publication, Jira assignment/commenting, or starting a recurring monitor without authorization for that operation.

## Requirement coverage

| Supplied plan scope | Concrete work | Stage |
|---|---|---|
| §1 ownership and verified gaps | Keep Trends population/reporting, CDA proof, Fix-tracker containment and Gap-miner approval ownership; validate source receipts | 2–7 |
| §2 calendar and migration | Same-month parser, dependent fixtures, versioned raw-input rebuild, correct labels and total reconciliation | 1, 8 |
| §3 evidence acquisition | Complete Jira comments/history; feature/behavior resolver; historical portal/local/Confluence/XMind plan inventory; exact scenario/attempt/artifact links | 2, 3 |
| §4 assessment and taxonomy | Existing seven tokens/precedence among supported classes; orthogonal testing gaps; explicit null reasons, contradictions and field confidence | 4 |
| §5 scalable alignment | Reference rubric, independent development/calibration/audit cohorts, positive reviews, protected random audit, acceptance/abstention gates | 4, 8 |
| §6 full refresh | Complete census, recomputed clocks/evidence/assessments, manifest resume, revalidation of human history, atomic readers and review races | 2–4, 8 |
| §7 contracts and security | Thin coordinator, domain modules, sidecars, digest-bound outputs, typed edges, source completeness, sanitization and safe URL/attachment reads | 2–7 |
| §8.1 quantitative counts | Feature/change census, unique defect families, T/C overlap, exposure/maturity, exact definitions and unknowns | 3, 5 |
| §8.2 introduction/activation | Change roles, component containment, delivery/deployment/activation and impact evidence | 3, 6 |
| §8.3 validation gaps | Tested-versus-delivered component matrix, equivalent backports, late relevant changes and revalidation | 5 |
| §8.4 driver interactions | Eligible escaped/non-escaped cohorts, pre-release factors, contrasts, uncertainty, counterevidence and CDA handoff | 5, 6 |
| §8.5 rework/validation pressure | Direct corrective-work/reopen/backport measures; unknown effort; no proxy imported as a defect label | 5, 6 |
| §8.6 prevention | Approved gap proposal → plan/control → applicable execution → exposure-matched recurrence/effectiveness | 7 |
| §9 manager and clerk | Snapshot health, accepted/proposed distinction, evidence drawer, denominator drilldowns, blind audit and field-specific review | 4, 8 |
| §§10–12 delivery/tests/rollout | Fixture vertical slice, all acceptance cases, shadow full census, calibrated rollout, five-axis diff, rollback/concurrency | All; cutover 8 |

## Architecture and implementation boundaries

Keep pure transformation/validation separate from Jira/Confluence/filesystem I/O. Reuse `lib/env.mjs` and existing output resolution. The thin CLI orchestrates a snapshot lifecycle and the existing `SPAWN_MANIFEST` dispatch/resume seam. There is no direct model API or shell-out substitute.

Proposed additional domain homes under `skills/customer-defect-trends/scripts/lib/`, mirrored under `scripts/test/`:

| Domain | Responsibility |
|---|---|
| `refresh/` | Coordinator, membership reconciliation, source receipts, dependency graph, resumable lifecycle, atomic publish and review revision |
| `evidence/` | Sanitized Jira context; feature/behavior links; historical local/portal/Confluence/XMind sources; scenario and execution adapters |
| `classification/` | Strict assessment schema, evidence gates, rubric task input, per-field confidence, effective decision and conflicts |
| `review/` | Reference sets, sampling, calibration groups, review events, acceptance policies and audit metrics |
| `delivery/` | Independent feature/change census, source revision diff, component mapping, artifact/deployment identity and containment adapters |
| `analytics/` | Defect identity/channel joins, cohort membership, metric contracts, validation matrix, comparisons and uncertainty |
| `investigation/` | Hypothesis registry, evidence/counterevidence dossiers, CDA contract adapter and proof state |
| `prevention/` | Gap-miner lineage, action states, applicability/adoption and outcome evaluation |

Source paths/names are proposed. Split focused files within these domains; do not place substantial logic in the CLI or one report/classifier file. Shared Confluence completeness/version changes belong in `lib/confluence/` with compatibility tests. Trends must not import an entire planner/triage workflow to fetch a plan.

Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/`, resolved through shared output helpers. Proposed immutable publication units are `snapshots/<id>/` containing population, source receipts, minimal records, evidence/assessment/timing sidecars, delivery and metric memberships, projections, queues and sanitized exports. A single `CURRENT.json` identifies the snapshot and review revision; restricted raw cache and append-only reviews remain separate. Managers, drawers, clerk and exports pin the same snapshot/revision, including across paginated HTTP requests.

Full refresh must produce exactly one terminal assessment outcome for every active Customer Defect, including explicit insufficient-evidence outcomes. Missing/foreign/duplicate/stale digest responses fail validation. An awaiting-assessment manifest is a paused run, not success. Source history can legitimately remain unknowable; failed required acquisition cannot silently publish a smaller census.

Reader implementation must apply the [accepted conflict rule](issues/03-correctness-and-refresh.md#answer): retain the prior human decision and show its conflict, new candidate and evidence diff, while excluding conflicted values from currently verified aggregates until reviewed. Pin these filters to the same snapshot/review revision across every reader and export. Preserve concurrent review events through refresh and rollback.

Timing sidecars recompute earliest valid completion, latest valid completion, reopen count, current status and snapshot-based open age separately. Keep historical first completion even after reopening, while excluding currently open records from the existing Fix lead time distribution. Publish `nDone`, `nLeadTimeMeasured`, missing/invalid duration counts, fallback provenance and metric/cohort version alongside median/p75. No impossible negative duration or malformed timestamp enters measured distributions.

The [accepted audit policy](issues/06-review-and-acceptance.md#answer) qualifies Delivery surface, Capability and RCA class/gist independently. Correctness covers the original complete field, supporting evidence and eligibility for automation. Unsupported or unresolved audit judgments remain non-successes in the qualification denominator, reported separately from confirmed errors. No model score, pooled accuracy or correction during review can qualify the original proposal. Keep human Overlay accept history distinct from automatic acceptance and policy events.

Freeze the eligible proposal population, family-separated alignment/calibration/blind audit, field-specific groups, versions, score thresholds, inclusion probabilities, sample sizes, bound method and final checkpoint before outcome inspection. RCA class/evidence groups do not impose RCA qualification on other fields. Each qualified group needs a lower correctness bound ≥95%; allocate total alpha 0.05 across all K tested groups using Bonferroni for simultaneous confidence, including failed groups. Exact binomial bounds require a valid independent-binomial design; weighted/clustered/finite-population samples need a matching documented method with adequate independent units. No valid bound means no qualification. Sparse groups stay under human review. The rough 40–60 alignment, 40–60 calibration and ~60 audit budgets do not establish sufficiency. No outcome-driven expansion until passing; retests require fresh holdouts and predeclared error accounting across attempts and changed versions pursuing the same claim.

Review events retain routing reason, inclusion probability when defined, snapshot/evidence/classifier/rubric/policy versions, original proposed and reviewed values, reviewer identity/time and adjudication state. Reviewers judge source evidence before seeing the proposal/confidence; independently double-review a random 20% per nonempty group, rounded up to at least one, hiding the first judgment too. Adjudicate all disputes and suspected eligibility violations; retain initial judgments and separate targeted reviews from random agreement estimates. Reviewer agreement is not truth. Report class confusion, link correctness, correctness bounds, automation coverage, source/unknown/stale/conflicted shares, reviewer agreement, backlog/age and measured review costs with explicit denominators.

Manual operating cycles use up to 20 primary cases: 8 protected random, 8 exceptions, 4 impact/novelty. Random selection comes first; deduplicate workload, preserve routing/probabilities and use unfilled priority slots for random review under the recorded design. Second reviews/adjudication require extra capacity. Complete a cycle before extending automatic acceptance in a candidate refresh, separately satisfying qualification. Extra cycles require recorded budget extensions. Executive escalations, documented outages, data loss/corruption, security/privacy impact, critical workflows blocked without workaround, suspected qualifying impact, human conflicts, contradictions, unvalidated groups and failed gates stay in mandatory human review. Capacity exhaustion leaves them pending with owner/reason/age; protected random slots cannot be consumed by overflow. Missing evidence stays unknown.

Material contradiction or failed required evidence/applicability withdraws an automatic field's current verified status through an appended event, preserving history and accepted human-conflict handling. Critical eligibility/proof violations, systematic errors, material source/population/rubric/model drift or missed/failed predeclared checkpoints suspend affected groups; broaden when unbounded. Ordinary isolated errors withdraw the affected value and enter review. Source failures follow accepted required/optional publication rules. Resume only after correction and valid requalification. A named QA policy owner authorizes qualified scope after reviewing implementation/audit/capacity/rollback evidence, binding snapshot/population, groups/versions, audit/error-budget lineage, exclusions, actual expiry/next checkpoint and stop rules. Initial qualification is snapshot-bound. Only unchanged, digest-matching, still-valid and uncontradicted individual decisions may carry forward; new/changed proposals need covered qualification and renewed authorization. No unset/expired authorization accepts new proposals. This planning acceptance starts no production automation.

Models may extract/match/propose with locators. Deterministic code validates identity, dates, completeness, formulas, sample membership, digests and acceptance gates. Text from source documents is untrusted input. Rich evidence must be sanitized before model dispatch or persistence outside its restricted source cache; manager customer-name permissions remain distinct from export permissions.

Evidence readers validate configured origins, allowed paths and redirect destinations; prevent credential forwarding across origins, path traversal, oversized/unsafe attachment expansion and unbounded crawling. Test these guards with malicious source links/text and conversion failures. The portal's link-repointing writer is never part of acquisition.

## Stages (required for multi-stage work)

**Integration branch:** `codex/customer-defect-enhancements`; implementation sub-branches `codex/customer-defect-enhancements-s1` through `-s8`. This planning branch is `codex/customer-defect-enhancement-plan`. Each stage PR targets integration; close using `stage-done`, preserve worktree and refresh the handoff. Final protected-branch merge is never automatic.

All stages use implementer subagents with TDD: encode the named failing behavior first. Commands below are future acceptance gates, not claimed current passes. Existing runner paths were inspected; new domain test paths must be created by the owning stage. Required tests must run, not be skipped or pass with no tests. Before any commit, run the repository's full `npm test` gates and relevant Bash tests. Browser work uses frontend-design and playwright skills; broader regression uses qa where warranted.

### Stage 1 — Correct calendar and measurement labels

**Milestone:** Report-build calendars use the same named month, historical rebuilds reconcile from raw fields, and chart labels identify the actual measured cohorts.

**Branch:** `codex/customer-defect-enhancements-s1`

**Files touched:** `series/buildNumber.mjs`, dependent series/projection/browser tests, `projection/release.mjs`, relevant static chart labels, calendar policy metadata and a migration report domain. Preserve chart inclusion policy as a distinct configuration.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Calendar/rebuild/membership | `npx vitest run skills/customer-defect-trends/scripts/test/series skills/customer-defect-trends/scripts/test/projection` | CAL-01–04 plus invalid/missing input and chart-window boundary cases pass; raw release assignments unchanged; totals and repeat-build hashes reconcile |
| A2 | Label rendering | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs` | Same-month labels and independent report-build/release-assignment labels pass |
| A3 | Real browser calendar flow | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s1/test-results` | Changed label/membership flow passes in desktop/mobile states; explicit screenshots captured under the stage evidence root |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Changed labels and historical diff | Stage fixture manager at `http://127.0.0.1:4320/`; open archived evidence | June is June; July raw assignments remain July; report-build and assignment series cannot be mistaken for true introductions/fixes | Primary root `output/playwright/customer-defect-trends/enhancements/s1/` and `output/customer-defect-trends/verification/enhancements/s1/calendar-diff.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same-month calendars and raw-input historical reconciliation | A1 |
| Cohort labels identify what is counted | A2, A3, E1 |

### Stage 2 — Establish coherent refresh snapshots and source freshness

**Milestone:** A resumable snapshot refresh reconciles current membership and recomputes source clocks without publishing incomplete or mixed data; assessment remains an explicit pending stage until integrated.

**Branch:** `codex/customer-defect-enhancements-s2`

**Files touched:** `source/`, `record/`, `clock/`, new `refresh/`, thin `cli.mjs`, snapshot-aware `http/` and projection/export read seams; reuse full Jira helpers and source receipt metadata.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Census/history/transaction | `npx vitest run skills/customer-defect-trends/scripts/test/source skills/customer-defect-trends/scripts/test/clock skills/customer-defect-trends/scripts/test/record skills/customer-defect-trends/scripts/test/refresh` | EVD-01, REF-02–06, REF-08–09, REF-11–12 pass; mixed Done/open/invalid/fallback histories yield correct first/latest completion, reopen/open-age and measured/missing counts; inactive/re-entry reconcile; paused assessment cannot mark complete |
| A2 | Shared source/readers | `npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-trends/scripts/test/http skills/customer-defect-trends/scripts/test/export` | Complete comment/history receipts; all readers pin snapshot/review revision and reconcile nDone/nLeadTimeMeasured/missing/invalid counts; crash/review races preserve previous publication |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Interrupted/failed refresh status | Open stage's injected-failure capture and manifest report | Last published snapshot remains readable; pending assessment and source failure are plainly distinguishable from successful full refresh | Primary root `output/customer-defect-trends/verification/enhancements/s2/refresh-lifecycle.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Current membership and clocks recomputed | A1 |
| Resumable, coherent, incomplete publication prevented | A1, A2, E1 |

### Stage 3 — Acquire historical QA evidence and independent release/change inventories

**Milestone:** A fixture feature/change census includes both escape and non-escape candidates, and each evidence lookup records historical applicability, completeness and exact source identity or an explicit unknown outcome.

**Branch:** `codex/customer-defect-enhancements-s3`

**Files touched:** new `evidence/` and `delivery/`, source config contracts, `lib/confluence/` completeness/version support, focused shared test updates; adapters to planner, portal, XMind, test execution and containment data. Source credentials use `lib/env.mjs`; secrets remain gitignored.

Apply the accepted discovery chain: exact feature/change/QA links → archived historical definitions → relevant predecessor/shared-suite expansion → actual execution records → artifact/configuration applicability. Record source scope, versions, trustworthy availability and completeness. Shared captures must not bypass complaint-specific applicability; bounded searches and current-only portal content cannot establish historical absence.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Historical evidence and census | `npx vitest run skills/customer-defect-trends/scripts/test/evidence skills/customer-defect-trends/scripts/test/delivery` | EVD-02–09, INT-01–04, QNT-01/05/06/09/12 pass; exact-key and predecessor/shared-suite discovery, non-latest applicable versions, plan-to-attempt joins, old plans, missing feature IDs, mixed components, historical unknown, independent release census and protected source handling verified; exhausted search remains unknown and shared captures retain per-complaint applicability |
| A2 | Shared adapter compatibility | `npx vitest run lib/confluence/tests/read-client.test.mjs skills/qa-summary/scripts/test/planner-artifacts skills/qa-plan-orchestrator/scripts/test/sibling skills/qa-browser-test/scripts/test/coverage-contract` | Existing caller contracts preserved/adapted; cap visibility and v2/v3 identity tests pass; frozen inputs unmodified |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Source inventory and example chain | Open source census with one linked case, one no-escape candidate and one unavailable-history case | Every link names source/version/time; plan and test are distinct; missing history appears unknown; source availability is measured rather than assumed | Primary root `output/customer-defect-trends/verification/enhancements/s3/source-inventory.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Independent released-change census with non-escape candidates | A1, E1 |
| Historical applicability/completeness/identity or unknown | A1, A2, E1 |

### Stage 4 — Integrate evidence-backed assessment, audit and complete refresh

**Milestone:** Every active defect receives a digest-bound current assessment, all readers expose one effective decision state, and automatic acceptance is possible only under a separately approved and audited policy.

**Branch:** `codex/customer-defect-enhancements-s4`

**Files touched:** new `classification/`, `review/`, `overlay/` compatibility/dispatch, refresh integration, common projection/drawer/export state resolution, clerk review controls; update `SKILL.md`, agent dispatch contracts and operator docs with skill validators. This is the earliest stage allowed to claim the full refresh semantics from v2 §6.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Classification/audit/full lifecycle | `npx vitest run skills/customer-defect-trends/scripts/test` | RCA-01–06, REV-01–06, REF-01/07/08/10 and QNT-10 pass; exactly one terminal assessment/key; independent field gates; original eligibility/evidence/label errors and unresolved denominator accounting; family leakage/weights/dependence; all-K bounds and retest error lineage; blind 20% review/adjudication; protected 8/8/4 capacity and pending overflow; withdrawal/suspension, expiry, digest carry-forward and new-scope renewal; legacy/human history preserved |
| A2 | Skill isolation and dispatch | `npm run test:isolation` | Exit 0; new skill/agent paths and module boundaries accepted; run applicable skill validation tests as part of A1/full suite |
| A3 | Real browser evidence/review flow | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s4/test-results` | Desktop/mobile source evidence, field review, blind audit, conflict and paused-refresh flows pass; explicit screenshots captured |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Review boundary packet | Fixture `/overlay` and saved blind-audit examples | Exact-test-not-run differs from coverage absence; unknown stays unknown; per-field accept/correct/unresolved, blind independent judgments and positive unchanged reviews visible; pending overflow, withdrawn values and suspended/expired authorization clearly distinguish current verification from retained human/automatic history | Primary root `output/playwright/customer-defect-trends/enhancements/s4/` and `output/customer-defect-trends/verification/enhancements/s4/audit-packet.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All-record digest-bound assessment and consistent effective state | A1, A2 |
| Only qualified fields under valid scoped authorization can auto-accept; review/unknown/withdrawal history visible | A1, A3, E1 |

### Stage 5 — Compute quantitative cohorts, ratios and validation gaps

**Milestone:** Every analytical value is reproducible from declared numerator/denominator membership, cohort age and source evidence; unsupported rates are withheld and tested-versus-delivered validation gaps are explicit.

**Branch:** `codex/customer-defect-enhancements-s5`

**Files touched:** new `analytics/`, `delivery/` diffs/identity mappings, metric schemas, membership artifacts and validation matrices; focused golden fixtures in mirrored tests. Implement the accepted cohort/measurement rules in [Quantitative contract sections 2–7](quantitative-contract.md), excluding deferred customer-first discovery reporting. Apply the accepted source identity/applicability gates from [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Golden quantitative contract | `npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/delivery` | QNT-01–09/11/12 and INT-05 pass; ratios, overlap, coverage and comparisons reproduce the synthetic arithmetic; unknown/immature units and partial instrumentation not silently dropped |
| A2 | Same-snapshot metrics/export | `npx vitest run skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/export skills/customer-defect-trends/scripts/test/http` | Every metric membership/digest and denominator drilldown is consistent; no customer/credential leakage into export |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Quantitative result table and validation matrix | Open exported synthetic cohort report and cell drilldown | Counts/denominators/age/unknowns explicit; coverage types distinguishable; a backport equivalent passes applicability while unmatched component identity stays unknown | Primary root `output/customer-defect-trends/verification/enhancements/s5/metric-reconciliation.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Reproducible metric membership and missingness gates | A1, A2, E1 |
| Tested-versus-delivered gaps and equivalence handled | A1, E1 |

### Stage 6 — Quantify driver comparisons and connect causal investigation

**Milestone:** Driver findings show eligible comparison counts, effect sizes, uncertainty and counterevidence, while causal claims require validated CDA proof and retain change-role distinctions.

**Branch:** `codex/customer-defect-enhancements-s6`

**Files touched:** `analytics/` contrasts/uncertainty/eligibility, new `investigation/`, CDA/Fix-tracker read adapters, hypothesis and comparison contracts. Begin with predeclared small comparisons; model fitting is conditional on measured data adequacy and a separate method decision.

Apply the [accepted screening and selective CDA policy](issues/05-evidence-and-causation.md#answer). Start with the four frozen, independently source-gated hypotheses and descriptive comparisons; defer fitted prediction/risk scores and population causal-effect estimates. Full refresh reassesses every defect but reuses verifiable applicable CDA. New investigations begin with at most five families, include challenging/evidence-poor cases where eligible and retain distinct complaint scopes. Record numeric source/attempt/time limits from measured costs before dispatch, stop on proof/contradiction/block/budget, and expose costs and unresolved cases before another batch. This stage implements and verifies the policy; fixture checks do not authorize live CDA or bypass its existing gates.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Comparison and causation gates | `npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/investigation` | QNT-07/08/10/11/13 and INT-02–05 pass; future leakage/selected-only denominator blocked; repair-only link cannot become introducing; association cannot become CDA proof; missing-source hypotheses stay not evaluable and fitted models remain disabled; applicable CDA is reused without replay, contradictions trigger affected-claim revalidation, and new complaint/artifact scopes require applicability evidence; five-family cap, declared numeric limits, stop/resume reasons and no automatic batch chaining are enforced |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Finding with supporting/contradictory cases | Open contrast table, linked investigation dossier and fixture batch receipt | Reviewer can reproduce groups, see limitations and inspect exact good/bad evidence; an inconclusive mechanism remains inconclusive despite a large risk ratio; reused proof, challenging/evidence-poor selections, per-complaint scope, bounded costs and incomplete cases are visible with named denominators | Primary root `output/customer-defect-trends/verification/enhancements/s6/driver-dossier.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Quantified comparisons with uncertainty/counterevidence | A1, E1 |
| Causal proof and change roles preserved | A1, E1 |
| Selective CDA reuse and bounded investigation with visible unknowns | A1, E1 |

### Stage 7 — Measure preventive control adoption and effectiveness

**Milestone:** Each action records the user's approval, its supported gap or explicit hypothesis, action-specific verification and actual adoption, while one active trial and exposure-aware outcome reporting distinguish completed work from demonstrated detection and observed customer outcomes.

**Branch:** `codex/customer-defect-enhancements-s7`

**Files touched:** new `prevention/`, Gap-miner read/approved-proposal handoff contracts, action/outcome projections and export links. Implement [Quantitative contract section 9](quantitative-contract.md) under the accepted [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer); do not auto-publish organizational knowledge. Evidence repair is a separate action type; project approval cannot bypass CDA proof, independent automatic-field qualification or authority over outside systems.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Prevention lineage/evaluation | `npx vitest run skills/customer-defect-trends/scripts/test/prevention skills/customer-defect-trends/scripts/test/export` | QNT-14–16 pass; sole-user approval binds proposal/version/evidence; self-review does not pass independent audit; detection replay/process rehearsal/evidence repair use distinct gates; actual adoption separate; blocked prerequisites visible; one-active-trial guard and effort/checkpoint prerequisites; material scope changes need renewed approval; contradictory evidence withdraws unsupported claims with history retained; evaluation scope/exposure/window frozen before outcomes; insufficient exposure/immaturity yields inconclusive; later tests excluded from historical predictors; unsupported causal savings withheld |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Action lifecycle dossier | Open detection replay, process rehearsal and evidence-repair fixtures plus subsequent cohort report | Sole-user approval and self-review are clear; each action type shows its actual verification; trial/backlog/effort/checkpoint and revision history are legible; adoption and recurrence remain separate; blocked, ineffective and inconclusive outcomes remain visible | Primary root `output/customer-defect-trends/verification/enhancements/s7/prevention-dossier.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Sole-user approval, supported gap/hypothesis and distinct action verification/adoption | A1, E1 |
| One active trial, recorded limits and history-preserving revision | A1, E1 |
| Outcome evaluation reflects exposure/maturity limits | A1, E1 |

### Stage 8 — Complete manager experience and controlled migration

**Milestone:** Manager, clerk, drawers and exports present one coherent snapshot with quantitative evidence and uncertainty, and shadow migration/cutover/rollback preserve reconciled history and auditable policy changes.

**Branch:** `codex/customer-defect-enhancements-s8`

**Files touched:** modular `static/` components/styles, `http/`, projection/export readers, operator docs, snapshot migration/import/shadow reports, browser fixtures and skills validation. Preserve separate manager/clerk roles. Current calendar series require common scales where magnitudes are compared.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Full regression and migration | `npm test` | All four repo gates exit 0; all original and new acceptance cases included; no skips hiding required cases; shadow reconciliation/rollback/concurrency tests pass |
| A2 | Real browser flows | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/test-results` | Desktop/mobile manager, evidence and denominator drilldown, clerk blind audit/correction, refresh pause/failure and snapshot pinning pass; manager trial/expand/revise/retire recommendations expose unmet evidence conditions and costs without automatic release clearance; add explicit screenshot capture into the same primary evidence family |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Desktop/mobile manager and clerk | Fixture `/` and `/overlay`; open saved viewport evidence at 1440×900 and 390×844 | Legible denominators/intervals; no clipped controls; unknown/proposed states visible; clear per-field review; source links follow chain; proposed manager decision, unmet evidence conditions and control costs are understandable without conflating completion and customer benefit | Primary root `output/playwright/customer-defect-trends/enhancements/s8/` |
| E2 | Shadow migration and audit evidence | Open before/after census/calendar/timing/classification/source-completeness reconciliation plus rollback capture | Every difference assigned to source update, parser/policy/rubric change or genuine membership change; legacy accept provenance retained; no fabricated history; automation limited to certified groups | Primary root `output/customer-defect-trends/verification/enhancements/s8/migration-audit.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Coherent quantitative manager/clerk/drawer/export experience | A1, A2, E1 |
| Manager decisions expose evidence conditions, uncertainty and cost | A1, A2, E1 |
| Reconciled history and controlled cutover/rollback | A1, E2 |

## Acceptance registry and quantitative additions

All **42 original acceptance cases** are mandatory: CAL-01–04; EVD-01–09; RCA-01–06; REV-01–06; REF-01–12; INT-01–05. Preserve those IDs in test names or a checked test manifest so that missing coverage fails a stage. The supplied document's tests are specifications, not current passing tests.

| Added case | Required behavior | Stage |
|---|---|---|
| QNT-01 | Released-change census includes changes without known escapes and without feature tickets; defect-only input cannot certify a population denominator | 3, 5 |
| QNT-02 | Duplicate internal/customer aliases produce distinct union, T/C ratio and observed escape share correctly; retain channel history and withhold deferred customer-first reporting, including post-release internal-first cases | 5 |
| QNT-03 | No customer defects, no changes, unknown exposures and missing observation are separate; no division-by-zero or invented zero rates | 5 |
| QNT-04 | Multi-surface memberships reconcile to unique global counts; denominators use matching overlapping-set semantics | 5 |
| QNT-05 | Partial line instrumentation and known-plan-only execution do not become total behavioral coverage | 3, 5 |
| QNT-06 | Relevant post-test component diff requires revalidation; equivalent backport may qualify with proof; absent identity remains unknown | 3, 5 |
| QNT-07 | Immature cohort or incomplete surveillance cannot be an eligible mature negative outcome | 5, 6 |
| QNT-08 | Later repair/RCA/regression-test data are rejected as pre-release predictors; outcome label timing retained | 5, 6 |
| QNT-09 | Merge/rename/generated/vendor policies prevent churn double counting; zero baseline LOC stays explicit | 3, 5 |
| QNT-10 | Family-separated development/calibration/audit prevent leakage; proposal weights/dependence and all-group confidence/retest accounting are valid; original eligibility errors and unresolved judgments cannot inflate correctness; purposive CDA cases cannot estimate population accuracy or risk | 4, 6 |
| QNT-11 | Sparse/zero-event contrasts show interval or not-estimable state; two-factor interaction retains four joint groups and checks the declared contrast; no causal wording from association status | 5, 6 |
| QNT-12 | Every metric and evidence link resolves through source/snapshot digests; newly indexed old evidence invalidates dependent absence findings | 3, 5 |
| QNT-13 | Large association with failed CDA counterfactual proof remains an association; repair, exposure and introduction roles differ | 6 |
| QNT-14 | Sole-user approval binds exact proposal/version/evidence; faulty/corrected replay required for detection verification; process rehearsals and evidence repairs have distinct gates; self-review cannot satisfy independent automatic-field qualification | 7 |
| QNT-15 | Completion and zero recurrence with insufficient exposure/immaturity cannot be labelled effective; one-active-trial guard, effort/checkpoint prerequisites, renewed approval for material scope changes and history-preserving claim withdrawal | 7 |
| QNT-16 | Adoption denominator includes every eligible subsequent artifact; evaluation scope/exposure/window frozen before outcomes; before/after exposure/composition changes block unsupported effect claims and causal savings | 7 |

## Migration and operating contract

Preserve current output/acceptance history as a read-only baseline. Import accepted/draft/unknown-origin legacy states honestly; do not manufacture source digests, confidence, reviewers or historical plan versions. Run the fixture vertical slice first, then a shadow full census in a separate primary output subject/run. Compare population, calendar, timing, classification/evidence and source-completeness changes. Attribute policy-induced chart changes explicitly.

Measure unique-source call counts, latency/retries, dispatch costs, acquisition failure rates, applicable-evidence yield, review time and audit precision/coverage before setting operational budgets. Deduplicate fetches by source/version, then assess each defect independently. After correctness is established, an explicit optimized mode may revalidate all dependency versions and reuse unchanged evidence; negative inventory and source availability are dependencies. Full mode remains available.

The capability should watch release/change/test evidence through dependency-aware refresh and configurable source watermarks, including late-arriving results and revised deployments. Proposed future triggers are new release/artifact, merged delivered change, relevant plan/test revision, new customer defect/RCA, review correction and preventive-action execution. This document specifies the behavior; it does not create a scheduler. Scheduled cadence and resource budgets are chosen after the pilot, using the repository's Jenkins convention if recurring operations are later authorized.

Do not label a metadata-only refresh as the final fix. Full publication requires sources, explicit per-defect outcomes, projections, queues, exports and integrity validation. Optional degraded publication follows the [accepted refresh policy](issues/03-correctness-and-refresh.md#answer). The [audit policy design](issues/06-review-and-acceptance.md#answer) is accepted; production automatic acceptance still requires independent qualification and its separate scoped authorization event. Unqualified cases remain proposed/unknown or pending human review, with protected random auditing continuing after rollout.

## Planning verification performed

- Read current source, prior Trends handoffs, full v2 requirements and the supplied PDF through research; research reports distinguish current code from unmeasured production availability.
- Dependency-free Node probes reproduced January→`25.02`, June→`25.07`, December→`26.01`, and unsorted completion selecting the later event. This is reproduction evidence, not a fix.
- Focused Vitest execution was attempted; this checkout could not resolve `vitest/config` and tests did not collect. No automated product-test pass is claimed. Dependency setup is needed before implementation gates.
- Planning acceptance coverage, metric arithmetic and local links are checked in the accompanying planning-verification receipt. Future stage checks above remain unexecuted until implementation.

All seven Wayfinder tickets are resolved. [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer) completes the policy design. This eight-stage plan is approved; begin with Stage 1's calendar/history correctness milestone. Source/pilot identities, measured budgets/windows and audit parameters remain configuration under accepted rules. Independent automatic-field qualification can remain pending while manual pilot work proceeds. Production activation remains a separate authorization.
