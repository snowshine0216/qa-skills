# Plan: Cross-release customer evidence, usable metrics and learning

**Implementation approved by the user on 11 September 2026 and completed on 12 September 2026.** The seven-stage follow-up was implemented on `codex/cdt-introduction-lineage`; the restored investigation layout and every prototype file remain frozen. Statements below describing the earlier planning turn are retained as historical scope constraints, not as a current approval blocker.

Companions: [all 24 metrics, producers and test anchors](metric-fulfillment.md), [source acquisition and first pilot](acquisition-and-pilot.md), [design/review status](review-status.md). The [design brief](design-brief.md) records the original exploration; it does not override the later layout freeze.

## Context (required)

This follows the [original enhancement plan](../plan.md), [quantitative contract](../quantitative-contract.md), [release-cohort implementation](../../../docs/plans/2026-09-10-cdt-release-cohort.md), and [latest handoff](../../../docs/handoffs/2026-09-10-customer-defect-enhancements.md). Source was inspected on `codex/cdt-introduction-lineage`; its 31 staged files and other existing work are preserved.

The live dashboard was inspected in a real browser on 11 September. Published source snapshot: `2026-09-08T08-05-54-444Z`. These are read-time observations, not a newly refreshed census:

| Observed state | Value and meaning |
|---|---|
| Population | 942 Customer Defect records |
| Report-build 25.12 group | 67 customer records; report build does not establish introduction, detection date or deployment history |
| Introduction decisions | 10 accepted, 57 pending; accepted sources: 6 earlier-release, 2 same-release, 1 later-label exception, 1 unknown |
| Full feature inventories | 25.12 only; 31 Features, 30 with captured diff LOC |
| Feature-linked PR capture | 450 unique PR URLs, 154,850 summed captured LOC; predecessor/delivered-artifact relation is not established |
| Outcomes | 2 accepted escape-linked Features, 29 unresolved; UI displays 5 escapes because 3 more are proposal-derived |
| Metrics | 24 rows: 9 computed, 14 withheld, 1 deferred; computed does not necessarily mean suitable as a release-quality measure |
| Findings | 0; investigation/prevention inputs absent, rather than existing findings hidden by the renderer |

### Findings from source and browser inspection

1. **Release meaning is conflated.** `releaseCohortRead.mjs:39` supplies Feature-child T while `cqtCohortRead.mjs:50` supplies report-build C. The observed 509/67 ratio is arithmetic across different populations. Historical customer upgrade cadence means defects reported against 25.12 may originate in older releases. This reopens the *interpretation/display* of the later approved convenience ratio, not the legitimacy of either source count.
2. **Draft and accepted status collapse in the UI.** `introduction/display.mjs:6` maps an in-cohort proposal to the same `escape` display value as an accepted decision; `projection/features.mjs:65` applies it. Browser metric drilldown shows two numerator and two denominator Features (BCDA-6766, BCIN-3716), while the Feature table shows five escapes. The explanation is decision-state mixing, not newer accepted lineage.
3. **Multi-release requires data selection, not more chips alone.** `render-feature-details.mjs:30` already builds release controls. Only one cohort is on disk. `runtime/ingestCohort.mjs:72` writes snapshot-global analytics; `static/app.js:38` keeps passing those metrics while `render-metrics.mjs:25` changes the caption. A second ingest without per-cohort analytics would risk labelling one dataset with another release.
4. **The live “100%” escape measure is selected-case arithmetic.** `analytics/cohorts.mjs:125` excludes unresolved Features, leaving 2 eligible positive outcomes and no negative controls. It is not a measured whole-release escape probability. Show the resolved numerator and unresolved population instead of a misleading headline rate.
5. **Missing metrics have unfulfilled producers.** `analytics/assemble.mjs:6` fills missing rows; `ingestCohort.mjs:71` supplies census/defects/aggregate churn only. Requirement, attempt, component identity and exposure inputs are absent. Merely changing the empty-state copy will not fulfill the original plan.
6. **Findings need input integration.** `investigation/assemble.mjs:49` computes comparisons only from supplied factor/outcome rows; dossier input is also optional. No investigation dataset exists in the current snapshot. The renderer at `render-findings.mjs:34` produces an empty table. Supported descriptive observations can be populated now, while comparative results remain not evaluable until their input populations exist.
7. **Metric work is not all acquisition work.** Four churn measures have pure calculators without analytics adapters; late-change, four coverage measures and revalidation have optional adapters without inputs; detection yield and infrastructure-failure share have only placeholders. Delay's stored unit is `change` despite a value in days; the relative-churn placeholder uses `loc` instead of a ratio unit. The complete worklist distinguishes these cases.
8. **Statistics already has some correct labels.** The existing release renderer says Report-build and Release assignment and explicitly excludes introduction/deployment/proven-fix interpretations. Preserve that correction. Remaining problems include absent Feature inventories rendered as zero, overlay proposal status visibility, and unclear cross-view filter scope. The current timeline's release whitelist must not hide older lineage sources such as 25.06 and 25.08.

Source module paths above are under `skills/customer-defect-trends/scripts/lib/` unless prefixed `static/`. Read-only browser evidence is in the primary checkout's `output/playwright/customer-defect-trends-followup/2026-09-11/`.

## Decisions likely to change (required)

| Decision | Recommended direction to discuss | Alternative | Reversal cost |
|---|---|---|---|
| Landing page | Retain Statistics as portfolio overview; connect customer lineage, released changes and investigation | Customer-first or release-quality-first landing | Medium; default remains a proposal |
| Release filters | Explicit report-build and introducing/Feature-release selectors with independent scopes | One shared release selector | High |
| Historic T/C ratio | Retain only in descriptive source-count context; matched introduction-cohort rates get separate names | Remove mixed-scope ratio entirely | Medium; changes approved reporting policy |
| Unknown and proposed origins | Show accepted origin + proposed alternatives separately; keep unknown visible in the full population and outside inferred negative controls | Hide unknowns to simplify graph | High analytical distortion |
| Headline outcome | “2 accepted escape-linked Features; 29 unresolved,” with evidence completeness | Conditional 2/2 headline | Low UI / high interpretive cost |
| Release availability | Full inventory, lineage-only, not collected, stale/error are different states | Only collected releases selectable | Medium |
| Findings hierarchy | Evidence observations, comparative results and learning/action status are distinct | Statistical table only | Medium |
| Investigation layout | Keep restored ticket-first arrangement unchanged; no summary/filter redesign | Rejected summary prototype | Fixed by current user instruction |
| First source-enrichment slice | Trace 25.12 reports back to 25.11/25.08 changes and add actual plan/check/attempt links | Populate every metric before a useful case chain | Medium |

## Assumptions & open questions (required)

- Refine the overall plan now; keep every prototype file unchanged. Investigation layout is frozen at the restored version. Future redesign awaits the user's example or new instruction.
- Statistics remains part of the product. Its default-landing status and any broader chart redesign remain recommendations, not assumed approvals.
- Await decision whether to retain the mixed-scope count ratio in a secondary descriptive section or remove it.
- Report-build is the affected/reported software build label. Do not call its month the discovery month or customer's upgrade date unless separately evidenced.
- Accepted introduction tags remain human decisions, not CDA proof. Automatic acceptance remains off for these tags.
- Other release browsing can expose known lineage immediately; full feature counts/metrics require a separately acquired cohort. A selectable release must show its availability state.
- Reuse the five-project/QA-owner feature query and approved cohort rules unless the user changes them. Do not silently switch to CQT page counts or expand product scope.
- First pilot candidate: BCIN-6936/BCIN-6968 → BCIN-9122 (25.11) and BCDA-9507 → DE332316 / PR20507 (25.08), plus a same-release accepted case. Source identities are known; historical artifact/test applicability must still be established.

### Existing pilot evidence and its limits

The bounded local lookup found actual BCIN-9122 plan/test artifacts: [planner run](</Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9122/runs/20260820T100428Z-a1260405/qa_plan_final.md>), [execution manifest](</Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9122/runs/20260817T050707Z-24a6b8f8/coverage_execution_manifest.json>) and [browser report](</Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9122/runs/20260817T050707Z-24a6b8f8/final_report.md>). The inspected run has 39 campaigns, 45 units and 46 checks, and targets Library 26.09 / iServer 11.6.0900.00322 in August 2026. These are later evidence inventory counts, not historical 25.11 coverage. Use this as a negative applicability fixture and potential later revalidation source. `run.json` git SHA is tool-checkout provenance, not product revision.

Named local planner/browser/summary/knowledge roots did not contain the other three pilot introducers BCDA-6766, BCIN-3716 and DE332316. That lookup is not exhaustive and cannot establish absence of tests. Preserve unknown historical source status and identify the next remote/local inventory to search.

## Out of scope (required)

This planning turn does not change production or prototype code, recrawl Jira, accept introductions, publish findings/actions, commit staged lineage work, or start monitoring. The proposed implementation below becomes actionable after plan approval. Investigation layout changes, customer-first discovery metrics, fitted prediction/AI-attribution models and automatic acceptance are outside this follow-up's proposed implementation scope.

## Proposed information architecture

### Existing Statistics: preservation and clarification contract

Statistics is currently a set of sections on the manager page, not a separate route/component. A future navigation change must reuse its tested membership/projection logic. The following behavior must survive:

| Existing area | Preserve | Clarify or correct |
|---|---|---|
| Population / open / unlabeled / health | Full-corpus counts, source snapshot/review revision, refresh/failure state | Counts name their population and label status. Do not silently make the full population count a selected-release count |
| Delivery surface and Capability rankings | Top 15/expand, overlapping memberships, escalated/regression split | Show unknown/proposed/accepted provenance. Multi-label rows cannot be summed into a unique global total |
| Customer ranking | Top 15/expand, log scale, Done/not Done split | The global escalated/regression switch does not currently change this split; make its independent scope visible |
| Calendar volume | Separate Report-build and Defect Release assignment series and their selectors | Neither series represents introducing release, actual delivery or queue arrivals/departures. No subtraction as backlog |
| Fix lead time | Creation→first Done for records currently Done; current resolution scope and waiting-time treatment | Show measured n, missing/invalid durations and proxy/fallback provenance; not verified repair deployment time |
| Feature count / churn overlays | Independent release inventory and captured PR LOC overlay with separate axis | Mark uncollected Feature census as unknown, not zero. Customer volume/split selectors do not filter these overlays; show that scope |
| RCA class mix | Existing classes and exact ticket membership | Preserve current draft-fill policy but visibly distinguish effective/proposed labels; do not conflate it with accepted introduction outcomes |
| Bucket drawers | Exact ticket membership, issue details, bucket-specific Customer view, keyboard/mobile behavior | Carry snapshot/revision and filter context into lineage, metric or dossier drilldown |

Keep the current portfolio timeline policy unless separately changed. Origin navigation must independently admit known earlier/later source labels, defect introducers and other change identities. The current “Drafts fill unlabeled until stamp” overlay policy is distinct from the incorrect use of introduction proposals as accepted escape outcomes; Stage 1 must not globally disable the former while fixing the latter.

### Connected views and independent selection

**Customer experience:** choose reported build, inspect unique customer defects and origin distribution, with separate earlier/same/later-label/unknown states. Show review completeness. Click an origin group to see exact member cases and the evidence for the link.

**Released-feature quality:** choose Jira Feature release, see the full acquired Feature census, classified change roles, captured PR evidence and customer defects attributed from *all* reported builds. Data availability and observation coverage are explicit. The existing reported-build C is not silently reassigned to this new population.

**Evidence and learning:** open a defect or feature to follow typed source relationships to PR/revision → artifact/configuration → historical requirement/scenario/assertion → actual execution attempt → tested-versus-affected gap → investigation → proposed/approved control → verification/adoption/outcomes. Missing links name the next evidence needed. A whole-feature test plan or PR link alone does not complete the chain.

**Investigation design pending user example (11 September):** the user asked for an investigation summary followed by ticket drilldown, then rejected the assistant's interpretation and requested the previous prototype be restored so they can build a simple example first. The summary/filter design from that iteration is withdrawn; do not treat its contents or behavior as approved requirements. Wait for the user's example before further investigation redesign.

**Statistics navigation proposal, still under discussion:** retain the current Statistics page as the portfolio overview, with explicit release-axis definitions and drilldowns into lineage, released changes, and investigation. The user asked how Statistics fits; retaining it was proposed, but its default-landing status and redesign scope have not been confirmed.

**Metric readiness:** human-readable groups show what is measured, partially measured, waiting for evidence, not yet connected, or intentionally deferred. Each missing item has scope, prerequisite, known source, acquisition action, owner, latest attempt and blocked reason. No UI-triggered source write/refresh is implied by a prototype button.

**Findings:** separate (a) reproducible descriptive observations; (b) evidence-backed case mechanisms; (c) comparative associations with valid control populations; (d) approved learning/control progress. “Six of 67 records have accepted links to earlier release labels; 58 lack a resolved source” is an observation about evidence coverage, not an estimate that only six defects originate earlier. Present 26.02→25.12 as a label/applicability exception needing investigation.

### Origin/lineage contract

Versioned edges should retain source kind (Feature, defect, other change), source release label, target customer issue, original report-build label, accepted/proposed/unknown state, evidence references, reviewer/provenance, available/retrieved timestamps and revision. Current lineage v1 stores only key/source; enrich in a new schema or sidecar without inventing historical provenance. Keep old source bytes and support source corrections/supersession. A graph being connected does not establish causality.

### Cohort selection contract

Store analytics under an explicit cohort key: source snapshot + Feature release + report-build scope (when relevant) + attribution revision/policy + observation window. Release changes select matching metrics, Feature rows, numerator/denominator members and findings as one coherent bundle. One cohort ingest must preserve other cohorts. Missing cohorts return not-collected; no fallback to last ingested metrics. Recompute origin-dependent aggregates when accepted lineage changes, without recrawling Jira.

Implementation proposal: keep release source captures in their owning `cohorts/<release>/` subtree and publish versioned derived bundles with one manifest identifying population, source hashes, lineage/review revisions, definition policy, window and all member artifacts. Validate the whole bundle before moving its pointer. A concurrent lineage/review change must cause retry or publication against the explicitly captured revision, never a mixture. Existing snapshot-aware readers should pin the bundle for all list/detail requests. Exact schema/path names are to be finalized within the existing domain layout before implementation; this is not permission for a second independent snapshot system.

Release inventory states are full inventory, lineage only, not collected, stale, partial and failed. Known-zero inventory requires a completed successful query receipt. API/query selectors must distinguish report-build, Feature release and source release. Existing `/api/manager`, bucket, metric and investigation readers should reuse a shared pinned context; new lineage/cohort routes are additive proposals. Invalid or unavailable selections return an explicit state rather than silently returning the last ingested release.

Legacy migration must validate the actual cohort of snapshot-global analytics before assigning it to a release bundle. Preserve the original bytes and review/lineage history. A failed ingest or partial acquisition must leave the prior complete bundle readable. The serve/read path remains free of remote acquisition; a release click cannot trigger a half-hour Jira/PR crawl.

## Coverage of the original plan and current concerns

| Requirement | Follow-up deliverable | Stages |
|---|---|---|
| Report-build is not introduction; customers skip upgrades | Independent axes, accepted/proposed source edges, older-source navigation and artifact applicability | 1–2, 4 |
| Missing metrics | All 24 catalog rows mapped to inputs, calculators, adapters, units and verification; readiness includes next acquisition | 1, 3–6 |
| Features across releases | Coherent per-release bundles, inventory availability and preserved independent customer scope | 2, 7 |
| Code/test relationship, findings and learning | Artifact-bound source/attempt joins, gated finding producers and action verification; restored investigation arrangement retained | 3–7 |
| Original §8.1 counts / §8.2 introduction and activation | Feature versus shipped-change census, confirmed family/channel joins, separate containment/deployment/activation | 2–5 |
| Original §8.3 validation gaps / §8.4 drivers | Historical requirement/attempt matrix and eligible comparisons with counterevidence | 4–5 |
| Original §8.5 rework / §8.6 prevention | Classified repair relations and measured approved-control adoption/outcomes | 3, 6 |
| Original §§1–7 foundations | Reuse source/evidence/classification/review/refresh ownership, historical provenance, same-month calendar and human decision preservation | Regression gates across all stages; no automatic reimplementation or policy reset |
| Existing Statistics | Preserve chart populations, splits, temporal meanings and exact bucket membership; correct unknown inventory | 1, 2, 7 |

## Metric fulfillment worklist

| Group | What to add or correct | Required evidence before a number is published |
|---|---|---|
| Feature/PR volume | Preserve query receipt, source release, PR key/role and capture denominator | Same defined query/Feature inventory; unknown PR capture distinct from measured zero |
| Current churn | Rename existing number “captured Feature-linked PR churn”; preserve majority-capture policy and30/31 disclosure | Current number does not prove delivered diff; exact delivered churn needs predecessor/shipped revisions and component identity |
| Relative/activity/spread/repeated churn | Stop reducing all PR data to LOC; retain per-file/revision/merge-time evidence, rename and generated-code policy | Comparable baseline LOC, deduplicated source history, mapped components; no inferred effort |
| Late changes/revalidation | Join relevant change ancestry to actual validation cutoff and shipped/affected component set | Test revision, artifact identity, relevance and later revalidation receipt |
| Behavioral coverage | Historical requirement cells plus applicable scenario and assertion inventory | Declared scope/completeness and source version available at the release cutoff |
| Execution/pass coverage | Actual attempt/check results joined to historical requirements and tested artifact/config | Planned/skipped/blocked/failed/pass/unknown remain distinct; assertion adequacy not inferred from pass |
| Changed-code coverage | Import instrumentation reports for exact source/artifact revisions | Measured instrumented fraction reported; absence of instrumentation is not zero coverage |
| Test detection/yield/infra | Enrich Jira Defect observations with actual first-detection phase, validity, duplicates and Feature/change link; join confirmed defects to test attempts | Current code sets confirmed/beforeRelease true without source evidence; repair that producer before semantic rate claims |
| Customer quality rates | Introduction-cohort linkage across report builds and mature observation, including usable non-escape controls | Unknown attribution remains excluded from inference and visible in total population; no positive-only 100% release score |
| Direct rework | Explicit introducing/repair/exposing/unknown change roles | Current all-unknown roles cannot certify rework=0; publish unknown classification coverage |
| Delay | Actual delivery/activation and occurrence/discovery clocks when available | Month-start delivery and Jira-created dates must be labelled proxies, not measured customer detection lag |
| Exposure and causal proof | Existing gated exposure/CDA input contracts | Usage/upgrade/tenant exposure with compatible unit; CDA proof distinct from accepted source tag |
| Comparative findings | Predeclared questions, factor/outcome rows, non-escape comparisons, missingness and uncertainty | No clean control cohort exists today; do not manufacture risk ratios from unresolved Features |
| Learning outcomes | Mechanism-linked approved action, faulty/fixed replay, applicable later execution, adoption and mature recurrence | Authored test or completed action ≠ verified prevention; keep proposal/approval/implementation/effect separate |

## Quantitative acceptance rules carried forward

The [accepted quantitative contract](../quantitative-contract.md) remains the formula authority. The implementation must make these definitions inspectable in the UI, rather than showing a number without its population:

- **Trace completeness:** supported links at each of the six evidence steps / all customer defects in the selected scope; also show complete chains / that same population. Today the accepted source-link count is 9/67 (13.4%); reviewed decisions are 10/67 (14.9%). Neither measures causal proof or test coverage.
- **Matched test/customer ratio:** `T / C`, where both sets contain distinct confirmed defect families linked to the same change cohort and declared observation window. Observed escape share is `C / (T + C − overlap)`. The current 509/67 source-count ratio does not satisfy these gates.
- **Coverage:** supported covered requirement cells / all applicable requirement cells, separately for plan, completed applicable execution, and passing execution at the cutoff. Show demonstrated gaps and unknown cells; test-case counts alone are not a behavioral denominator.
- **Revalidation:** relevant delivered changes validated after inclusion / relevant delivered changes requiring validation. Preserve unknown relevance and artifact identity; a later timestamp alone does not prove applicability.
- **Change outcomes:** accepted escape-linked eligible changes / mature outcome-eligible changes. Show unresolved and immature changes beside the calculation. Break down by surface/component only with the same eligibility rules and label overlapping memberships.
- **Learning:** separately count proposed controls, approved controls, verified faulty/fixed replays, applicable later executions, and controls with evaluable recurrence outcomes. Never substitute authored tests or completed tasks for prevention effectiveness.

Every displayed metric must expose numerator/denominator members, source snapshot, cohort/window, exclusions, missingness and definition version. Feasible descriptive observations can appear immediately; comparison and causal claims remain gated by their own inputs.

## Stages (required for multi-stage work)

**Proposed integration branch:** `codex/cdt-evidence-experience`; stage branches append `-s1` through `-s7`. Create only after implementation approval and reconciliation with the uncommitted lineage work already in this worktree; do not silently start from a base that omits it. Stage PRs target integration, close with `stage-done`, and preserve the worktree. Commit/push/PR work uses `ship`.

**Sequence:** S1 semantics → S2 coherent releases → S3 code evidence → S4 applicable tests → S5 findings → S6 learning → S7 migration and integrated verification. Each stage delivers a usable increment. Missing historical sources can finish with an explicit evidence outcome, but do not satisfy a milestone that claims a recovered link or measured rate. The first six-case pilot and its source gates are in [acquisition and pilot](acquisition-and-pilot.md).

**Execution rules:** existing code is reused before new modules are introduced. Each bounded code slice is assigned to an implementer, follows TDD, and mirrors the existing domain/test layout. UI-affecting stages add relevant real-browser assertions; Vitest renderer tests alone do not establish browser behavior. Run repository commit gates, including `npm test`, before shipping a stage. No stage redesigns the investigation arrangement or reinstates the rejected summary.

S1 and S2 include the explicitly listed UI corrections and browser gates. S3–S6 deliver backend evidence, metric/finding/action contracts, read APIs and reviewable data reports; defer their new production presentation bindings to S7. Existing renderer unit tests in those stages are compatibility checks, not permission to change UI without browser verification. If a stage needs earlier presentation work, add its real-browser command, captures and coverage-map rows before implementation.

**Commands below are future verification commands, not claims that checks were run in this planning turn.** All commands run from this worktree's repository root. Existing test directories/specs have been verified. New behavior needs new assertions in those tests; current green tests alone do not prove the proposed feature. Browser commands pin both the JSON output path (used by custom screenshots/axe notes) and runner output to the primary checkout.

### Stage 1 — Correct interpretation and preserve Statistics

**Milestone:** Statistics retains its current populations and interactions; introduction proposals are visibly distinct from accepted outcomes; misleading derived metrics show valid labels, units and eligibility.

**Branch:** `codex/cdt-evidence-experience-s1`.

**Files touched:** existing `scripts/lib/introduction/display.mjs`, `projection/{features,release}.mjs`, `analytics/{outcomes,outcomeRecords,metric,compute}.mjs`, owning static renderers and mirrored tests. Paths are under `skills/customer-defect-trends/`.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S1-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/introduction skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/browser` | Fixture with 2 accepted + 3 proposed links counts 2 accepted; 29 unknown outcomes remain unknown. No whole-release 100% claim from 2/2. Unknown overlap/repair roles do not certify zero; delay unit is days; PR capture labelled correctly |
| S1-A2 | `npx vitest run skills/customer-defect-trends/scripts/test/series skills/customer-defect-trends/scripts/test/clock` | Same-month calendar and existing first-Done/regression/release policies preserved; invalid/missing duration counts retained |
| S1-A3 | `PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s1/report.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --reporter=list,json --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s1/test-results` | Add and pass journeys for corrected labels/outcomes, preserved chart and split membership, proposal indication, missing inventory and keyboard drawers |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S1-E1 | Open stage browser captures for Statistics, Feature outcomes and metric details at desktop/mobile | Release meanings, unknowns and units legible; current chart/drawer structure preserved; overlay draft-fill distinguishable from introduction acceptance | Primary `output/playwright/customer-defect-trends-followup/s1/` screenshots |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Statistics populations/interactions preserved | S1-A1, S1-A2, S1-A3, S1-E1 |
| Accepted/proposed introduction separation | S1-A1, S1-A3, S1-E1 |
| Valid metric interpretation and units | S1-A1, S1-A3, S1-E1 |

### Stage 2 — Publish coherent release bundles and cross-release lineage

**Milestone:** Two release inventories and their metrics/memberships coexist, switching selects one coherent bundle, and older source labels remain navigable even outside the Statistics timeline.

**Branch:** `codex/cdt-evidence-experience-s2`.

**Files touched:** `scripts/lib/runtime/ingestCohort.mjs`, owning `refresh/`, `analytics/`, `projection/`, `http/`, `introduction/` readers/writers; release selection renderers/state; structured-layout documentation and mirrored tests.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S2-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/runtime skills/customer-defect-trends/scripts/test/refresh skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/http skills/customer-defect-trends/scripts/test/introduction` | Distinct fixture cohorts retain distinct analytics on switch/reload; no fallback on uncollected release; no partial publication; lineage/review revision races detected; untouched cohorts survive ingest; non-Feature source edges preserved |
| S2-A2 | `PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s2/report.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --reporter=list,json --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s2/test-results` | Add and pass release bundle/switch/reload/drilldown journeys including 25.12 reports→25.11/25.08 sources, uncollected and failed inventory states, and exact metric members |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S2-E1 | Compare stage captures before/after 25.12→25.11→uncollected selection | Feature release and customer report-build stay independently labelled; no previous metrics relabelled; older lineage does not disappear; known zero differs from not collected | Primary `output/playwright/customer-defect-trends-followup/s2/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Coexisting coherent release bundles | S2-A1, S2-A2 |
| Safe switching and missing/failed states | S2-A1, S2-A2, S2-E1 |
| Cross-release/non-Feature lineage navigation | S2-A1, S2-A2, S2-E1 |

After this stage's persistence tests pass, acquire 25.11 first using the approved Feature query and then 25.08 under the pilot plan. Full census cannot be inferred from known lineage. Capture and publish through staged bundle validation; no live ingest is performed in this planning turn.

### Stage 3 — Retain code evidence and connect churn metrics

**Milestone:** The pilot exposes source PR/revision/file evidence and source completeness; the four existing churn calculators are integrated; delivered/proxy distinctions and unknown roles are preserved.

**Branch:** `codex/cdt-evidence-experience-s3`.

**Files touched:** `scripts/lib/analytics/{prDiffs,compute,assemble}.mjs`, PR harvest/provider adapters, `delivery/{churn,roles,artifact,identityMap}.mjs`, receipt/metric/read adapters in their owning domains and mirrored tests. New metric-detail UI bindings are deferred to S7.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S3-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/delivery skills/customer-defect-trends/scripts/test/evidence` | All four churn adapters emit tested values from eligible fixtures; duplicate PRs, merges, renames, generated files, zero baseline, missing role and missing artifact handled; spread remains typed counts; legacy capture semantics retained |
| S3-A2 | `npx vitest run skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/http skills/customer-defect-trends/scripts/test/browser` | Metric read contracts expose correct units, definition version, exact members and acquisition reason; code evidence stays bound to its release bundle; existing renderer compatibility retained |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S3-E1 | Review pilot PR20507 evidence and metric reconciliation report | Source PR/revisions/files are traceable; captured PR sum and delivered delta clearly distinguished; missing roles/baseline not shown as zeros | Primary `output/customer-defect-trends/verification/followup/s3/` source and reconciliation reports |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| PR/revision/file traceability and completeness | S3-A1, S3-A2, S3-E1 |
| Four churn adapters connected with valid definitions | S3-A1, S3-E1 |
| Delivered/capture and unknown-role distinctions | S3-A1, S3-A2, S3-E1 |

### Stage 4 — Join historical requirements to actual test attempts

**Milestone:** Each pilot case has independently sourced historical-plan and actual-attempt evidence or a precise acquisition outcome; applicability drives coverage; both execution metrics have tested calculators and producers.

**Branch:** `codex/cdt-evidence-experience-s4`.

**Files touched:** `scripts/lib/evidence/` discovery/history/attempt adapters, `analytics/{coverage,matrix,compute}.mjs`, new focused execution-metric modules in `analytics/`, `delivery/` identity/revalidation helpers, mirrored tests. Existing cross-skill manifests are read, not rewritten.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S4-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/evidence skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/delivery skills/qa-browser-test/scripts/test/coverage-contract` | Reject post-cutoff plan/attempt and wrong product SHA as historical proof; retain original v2/v3 identities, skips/failures/reruns; distinguish absent, truncated and unknown inventories; equivalent backports require proof; completed/pass/instrumentation denominators correct |
| S4-A2 | `npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/classification` | New yield/infra calculators reconcile attempts and confirmed families; test-before-release is evidence-backed; missing aliases/time not forced true/empty-complete; no-test/missed-test need supported historical evidence |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S4-E1 | Read pilot evidence/attempt/requirement ledgers and applicability diff | Exact source version, check/attempt and product artifact visible; later BCIN-9122 runs identified as later; missing history gives next lookup; related Jira tickets are not presented as executions | Primary `output/customer-defect-trends/verification/followup/s4/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Historical-plan and actual-attempt evidence or honest outcome | S4-A1, S4-E1 |
| Applicable coverage/revalidation metrics | S4-A1, S4-A2, S4-E1 |
| Yield/infra computation and confirmed defect joins | S4-A2, S4-E1 |

### Stage 5 — Populate evidence-backed findings and eligible comparisons

**Milestone:** Finding producers emit supported observations and case evidence; quantitative comparisons run only on valid matched populations, and CDA proof remains distinct from accepted source linkage.

**Branch:** `codex/cdt-evidence-experience-s5`.

**Files touched:** `scripts/lib/investigation/` assembly/adapters/schemas, `analytics/{families,ratios,eligibility,contrasts,findings}.mjs`, existing projection/HTTP/findings reader contracts and mirrored tests. New production presentation bindings are deferred to S7; no investigation layout redesign.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S5-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/investigation skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/projection skills/customer-defect-trends/scripts/test/http` | Source observation 6 earlier/67 discloses 58 unknown; no-input differs from no-supported-finding; zero controls/unknown overlap block comparative interpretation; mature matched factors/outcomes, counterevidence and selected-only proof handled |
| S5-A2 | `npx vitest run skills/customer-defect-trends/scripts/test/browser` | Existing finding/dossier renderer contracts remain compatible. New source-backed findings are validated at producer/read boundaries by S5-A1; UI binding is tested in S7 |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S5-E1 | Inspect findings packet, exact contributing IDs and one case dossier | Every finding names scope, source evidence, uncertainty/limits and next check; no causal percentages manufactured from lineage or sparse controls | Primary `output/customer-defect-trends/verification/followup/s5/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Supported observations and case evidence populated | S5-A1, S5-A2, S5-E1 |
| Matched-population eligibility and no false comparisons | S5-A1, S5-E1 |
| CDA proof distinct from accepted source | S5-A1, S5-A2, S5-E1 |

### Stage 6 — Trace preventive controls through verification and outcomes

**Milestone:** A finding links to proposed/approved controls, their verified replay and later applicable execution when available; adoption and effectiveness remain separate measured outcomes.

**Branch:** `codex/cdt-evidence-experience-s6`.

**Files touched:** existing `scripts/lib/prevention/` adapters and lifecycle/metric modules, `export/`, `http/`, projection/readers and mirrored tests. New production presentation bindings are deferred to S7. No automatic action approval or permanent knowledge publication.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S6-A1 | `npx vitest run skills/customer-defect-trends/scripts/test/prevention skills/customer-defect-trends/scripts/test/export skills/customer-defect-trends/scripts/test/http skills/customer-defect-trends/scripts/test/browser` | Finding→proposal→approval→check→attempt IDs/revisions reconcile; authored-only control is not operational; faulty/fixed replay and actual later execution remain distinct; missing exposure/outcome maturity leaves effectiveness inconclusive; original approval and one-active-trial rules preserved |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S6-E1 | Review one action's evidence packet from finding through available execution/outcome | Proposed, approved, verified, adopted and effective are visibly distinct; missing steps remain explicit; no sample recommendation represented as a completed action | Primary `output/customer-defect-trends/verification/followup/s6/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Finding/control/versioned evidence linkage | S6-A1, S6-E1 |
| Verification, adoption and effectiveness kept separate | S6-A1, S6-E1 |
| Approval and source limitations preserved | S6-A1, S6-E1 |

### Stage 7 — Integrate preserved views and validate publication/migration

**Milestone:** Statistics, release selection, lineage, metric detail and the restored investigation arrangement read consistent published evidence; migration and rollback preserve membership and review history.

**Branch:** `codex/cdt-evidence-experience-s7`.

**Files touched:** modular `static/` data/state/rendering, shared reader/pinning interfaces, `migration/`, integration/browser fixtures and operator documentation. Preserve the investigation arrangement; no prototype copying or redesign is assumed.

**Verification — automated (blocking)**

| ID | Command | Pass criterion |
|---|---|---|
| S7-A1 | `npm test` | All repository gates pass after implementation |
| S7-A2 | `npx vitest run skills/customer-defect-trends/scripts/test/migration skills/customer-defect-trends/scripts/test/refresh skills/customer-defect-trends/scripts/test/review skills/customer-defect-trends/scripts/test/classification` | Legacy bundle attribution validated; no double calendar shift; active/history membership, review conflicts and lineage preserved; failed publish/rollback never erases later review history |
| S7-A3 | `PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s7/report.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --reporter=list,json --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/s7/test-results` | Add and pass end-to-end assertions for two release bundles, older/non-Feature lineage, metric members, preserved Statistics, restored dossier arrangement, unknown data, keyboard/mobile and zero remote acquisition from serve |

**Verification — eyeball (human, evidence pre-captured)**

| ID | How to inspect | What good looks like | Evidence artifact |
|---|---|---|---|
| S7-E1 | Review browser captures at 1440×1000 and 390×844 plus shadow migration diff | Statistics remains familiar and population-correct; no clipped metrics or false zeros; release scope is clear; investigation layout unchanged; before/after counts and history reconcile | Primary `output/playwright/customer-defect-trends-followup/s7/` and `output/customer-defect-trends/verification/followup/s7/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Consistent evidence across preserved views | S7-A1, S7-A3, S7-E1 |
| Migration/rollback preserve population and history | S7-A2, S7-E1 |
| Desktop/mobile usability and read-only serving | S7-A3, S7-E1 |

## Implementation outcome — 11 September 2026

Stages 1–7 are implemented on the current working tree. The production investigation arrangement and every file under `prototypes/dashboard-followup/` remain unchanged.

- Release-scoped, digest-validated bundles now keep analytics, feature rows, PR evidence, reconciliation, and typed evidence availability together. Live bundles were acquired in the required order: 25.11 (`19` Features, `176` child Defects, `334` captured PR receipts) and 25.08 (`8` Features, `67` child Defects, `133` captured PR receipts).
- Historical execution normalization preserves v3 journal attempts and reruns, rejects post-cutoff/wrong-product evidence, and keeps absent or unsupported v2 acquisition explicit. Yield and infrastructure metrics use qualified denominators and never turn missing evidence into zero.
- Findings and prevention producers preserve scope, uncertainty, CDA/source-link distinction, and the separate proposal/approval/replay/execution/adoption/effectiveness states.
- The final CDT-focused gate passed `204` files / `1,306` tests; the frozen qa-browser-test coverage contract passed `53` files / `841` tests; the Chromium end-to-end gate passed `54` tests. Desktop/mobile evidence and stage packets are stored beneath the primary checkout's `output/.../followup/s1` through `s8` roots.
- Final review hardening added schema-v2 source hashes with legacy-v1 readability, strict missing/null artifact rejection, PR-receipt completeness reconciliation, canonical v3 settled-state aggregation, conflicting-attempt identity withholding, and recursively immutable evidence ledgers.
- The repository-wide `npm test` gate completed with `2,466` Vitest files / `26,852` tests passing and `6` unrelated files / `7` assertions failing in the existing mutable temporary-Git fixture family; `origin/main` reproduces that family. Isolation, all `165` Bash tests, and cleanup passed. Those failing files were not changed by this follow-up and were preserved for their owner.

## Review status and next decisions

Implementation is complete and ready to ship. The restored investigation prototype is unchanged. The user can supply a simple investigation example later without blocking the shipped source producers, cohorts, lineage history, or metric calculations.

Two product choices remain open: whether Statistics is the default landing view, and whether the mixed-scope 509/67 ratio is retained in a secondary descriptive section or removed. Recommended planning defaults are Statistics as the retained overview and keeping the raw counts, with any mixed-scope ratio clearly separated from quality measures. These recommendations are not approvals. Final source-system configuration and retention availability are measured during acquisition, not guessed now.

Implementation acceptance requires stage-by-stage evidence, not “all metrics numeric.” Unknown historical evidence, no exposure, unresolved attribution and deferred methods retain explicit states. Plan approval authorizes implementation scope; it does not substitute for existing introduction/action approval gates or authorize external messages.
