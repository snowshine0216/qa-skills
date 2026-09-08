# Proposed quantitative evidence contract for Customer Defect Trends

Status: planning recommendation, 7 September 2026. No production measures have been collected. This expands section 8 of the supplied enhancement plan. Policy decisions remain with the map's named decision tickets. Research basis: [Quantitative methods](research/quantitative-methods.md).

The complete [Release cohorts and denominators](issues/04-cohorts-and-metrics.md#answer) decision is accepted: pilot selection, evidence gates, counting, cohort clocks/windows, outcome eligibility, surface attribution, primary outcome formulas, coverage, churn and descriptive comparison rules. Customer-first discovery reporting is deferred. [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) is also accepted: source/historical proof, discovery, selective CDA reuse, descriptive screening and bounded investigation. Fitted prediction/risk scoring and population causal-effect estimation require a later explicit method decision. [Audit and acceptance policy](issues/06-review-and-acceptance.md#answer) is accepted, including qualification, review operations, withdrawal and scoped authorization. [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer) is accepted with a sole project approver, one active trial and action-specific verification. All policy decisions are resolved; the eight-stage implementation plan is approved. Automatic acceptance is not activated.

## 1. Questions the system must answer

1. What features and behavior changes actually shipped, on which components and Delivery surfaces, and how much code changed?
2. Which of those changes had an applicable historical plan, behavior/assertion coverage, and completed validation of the shipped artifact/configuration?
3. How many distinct defects were detected internally and by customers for comparable released cohorts, with what overlap, exposure and observation age?
4. Which measured change/validation characteristics are associated with escapes, including interactions and contradictory examples?
5. For investigated cases, what evidence establishes introduction, activation, test escape, and customer impact?
6. Which approved controls detect the failure, execute on applicable later artifacts, and show lower recurrence under comparable exposure?

Every answer must include counts, denominator membership, missingness, source provenance, and time scope. Text explains the measured evidence and mechanism; it must not substitute qualitative adjectives for absent measurements.

## 2. Two starting populations, one connected evidence model

Keep the existing Customer Defect census. Add a separately acquired **released-change census** from authoritative feature/release manifests and repository/artifact history, independent of defects. Enumerate every eligible change, including maintenance and changes with no feature ticket. A Jira feature marked Done or a merged PR is only a candidate until artifact/release evidence establishes delivery.

Do not expand the existing Customer Defect membership definition to include QA findings. Maintain a separate **test-detected defect population**, with source/query scope and confirmed-product-defect rules. Join populations through versioned identity mappings; a qa-browser-test Product defect is a finding, not automatically a new canonical product defect or a Customer Defect.

Entity contracts projecting the accepted cohort and evidence policies (concrete implementation schemas remain proposed):

| Entity | Stable identity and minimum fields | Authority and limitation |
|---|---|---|
| Released feature/change | Product/repo + change identity + target delivery; optional Jira feature; delivered behavior; PR/commits; change category; surface/capability mappings | Release/artifact manifest plus source history; release-note presence is supplemental |
| Artifact/component | Component, version, immutable digest or source revision, contained changes, provenance | Fix-tracker containment reuse; version label alone may be ambiguous |
| Deployment/activation | Artifact set, environment/install reference, deployed interval, flag/config interval, evidence | Separate from containment; use restricted opaque installation references where needed |
| Historical plan/scenario | Source ID/version/hash, behavior/preconditions/assertion, applicable release/config, trustworthy availability time | Plan intention; cannot certify execution |
| Applicable requirement | Feature/change, behavior, applicable surface/config/data/upgrade dimensions, applicability version | Explicit inventory, frozen before outcome analysis where used as a predictor |
| Test attempt/check | Run/attempt/check ID, result state, test source revision, tested artifact set, config/data/upgrade path, timestamps, assertions, links | Actual check journal/results; retain failed, blocked, skipped, waived, cancelled and unknown |
| Product defect family | Canonical identity, source issue/finding aliases, duplicate links, earliest known detections by channel, failure behavior | Deduplication is evidence based; retain uncertainty and raw issue counts |
| Customer occurrence | Defect family, customer detection/report times, affected artifact/config, restricted episode references where authorized | One product defect can cause multiple occurrences; don't manufacture episodes from customer-name lists |
| Causal investigation | Complaint scope, role-labelled changes, proof status, supporting and contradictory evidence, replay/bisect outcomes | CDA owns proof; Trends consumes it |
| Preventive action | Mechanism/gap, owner, approval digest, affected scope, control/test/plan version, deployment/execution and evaluation windows | Gap-miner owns proposal/promotion approval; Trends tracks evidence and outcomes |

Many-to-many edges carry `relationship`, source locator/hash, source version, `occurredAt`, `availableAt`, `retrievedAt`, `validFrom/validTo` when known, `evidenceStatus`, and supersession/conflict information. Never collapse `introduces`, `exposes`, `repairs`, `contains`, `deployed_as`, `planned_for`, `executed_on`, and `prevents` into a generic link.

Record `availableAt` only from trustworthy evidence. Retrieval today and file modification time do not prove pre-release availability. A retrospective dataset may use later adjudication for outcome labels while predictors must reflect what was knowable at the declared decision cutoff.

Each configured authority carries its source scope, identity/version, timestamps, provenance and completeness/retention receipts. Release/build manifests plus repository history establish delivery/containment; versioned plans establish intention; actual automated/manual attempt records establish execution; independently scoped confirmed defect evidence establishes outcomes; CDA establishes causal proof. Deployment/activation need separate records. Preserve competing records and withhold disputed claims until reconciled.

### Historical-test discovery

Project the [accepted discovery and applicability rules](issues/05-evidence-and-causation.md#answer): start from the complaint behavior, affected artifact/component, Delivery surface and cutoff, using complete linked Jira context to discover feature/change keys, plans and attachments. Search exact identities in retained local planner runs and versioned Confluence/attachment/XMind sources; expand to predecessor releases, shared regression suites and behavior/component/surface search where needed. Enumerate historical versions rather than selecting latest. Portal/current Markdown helps discovery but cannot establish pre-release content without trustworthy archived evidence.

Find historical definitions and actual execution separately. Join scenarios/assertions to the original run/manifest/schema, unit/check/attempt, result and tested artifact/configuration evidence. Keep planned, executed, applicable and unknown separate. Preserve original v2/v3 artifacts; acquire missing v3 product identity independently. Share immutable source captures across defects with per-complaint applicability checks. Record search scope, limits and completeness; an exhausted search is unknown with a next lookup, not proof of absence. Real production stores/retention remain to be inventoried.

### Trace completeness

For each Customer Defect, report six independent states: feature/change link; affected artifact identity; applicable historical plan/scenario; applicable actual execution; CDA mechanism proof; linked prevention evidence. Each state is supported, partial, unknown, unavailable or contradicted, with reason and next acquisition action.

Publish counts per edge and complete-chain count divided by the full current Customer Defect population. Also publish conditional edge coverage, explicitly naming its denominator. Do not multiply edge percentages as if missingness were independent or hide unlinked cases from the total.

## 3. Cohort and time contract

Select one traceable product/component and its exact repository/release scope from source inventory under the [accepted pilot selection policy](issues/04-cohorts-and-metrics.md#answer), before comparing escape outcomes. The full customer census remains visible even when only some records have analytics coverage. Source authority rules are accepted; exact source systems, identities and retention have not yet been measured/configured.

Define a delivery cohort by actual artifact release/availability event; when deployments are known, define a distinct deployment cohort. Record release cutoff and subsequent feature-activation changes. Maintain four separate axes: report-build calendar, current Defect Release assignment, artifact delivery/deployment, and proven introduction. Never rename one as another.

Accepted descriptive windows are 30, 60 and 90 days, with distinct delivery/deployment/activation anchors explicitly named. Use actual artifact availability for the initial delivery view. These are configurable starting windows, not universal maturity thresholds. Use measured report/detection lag to choose and version the primary window before testing comparative hypotheses. A 90-day-old release and a 10-day-old release cannot have comparable 90-day outcomes.

For fixed-window comparisons, include only units observed through the full window with adequate surveillance. Keep younger units in an immature row. Missing source history is not censoring that can automatically be assumed independent. If coverage varies with incident severity or release age, report selection sensitivity and restrict inference.

Track incident occurrence, first customer detection and Jira creation separately. If only creation is observed, label a report-based outcome and describe lag. Out-of-scope projects, access failures and missing customer data do not become negative outcomes.

An eligible non-escape change means **no known linked customer escape within the defined observed window**, with complete required outcome sources and sufficiently resolved attribution. It never means proven defect-free. An unmatched defect that could belong to a candidate change leaves that outcome unresolved; uncertain attribution cannot silently produce negative training labels.

Keep inherited defect burden separate from newly introduced defects and activation of latent defects. A customer report against a new release does not prove that release introduced the failure. Define `N` from the declared delivery delta, with logical patch lineage and release inclusion recorded; unchanged code carried across releases is not repeatedly counted as a newly delivered change. Repair/backport inclusions remain separately classified.

Pre-release measures end at the declared artifact/release decision cutoff. Corrective PRs, later RCA, new regression tests and later classifier labels must not become historical predictors. Linked known escape outcomes can be discovered later and recorded with label availability separately.

## 4. Metric record and glossary

Every emitted metric includes `metricId`, definition version, snapshot ID, population policy, cohort ID, unit, numerator IDs/count, denominator IDs/count or exposure quantity, exclusions by reason, missingness, attribution policy, time anchor/window, source digests, calculation version, uncertainty method and eligibility/status. Large membership sets may be immutable referenced files with hashes.

No denominator → null with a reason; never zero or an invented estimate. Unknown is a separate state from observed zero. No usage telemetry → withhold usage-normalized rates while retaining eligible per-change measures. Each rate has its own source gates.

Notation: `N_all` all eligible delivered changes in the census, irrespective of observation age; `F_all` all eligible delivered features; `N` the mature outcome-eligible subset of changes for a particular comparison, with its exclusions disclosed. `C` is unique confirmed product-defect families observed by customers in a declared cohort/window; `T` is unique confirmed product-defect families detected by testing before release for the same scope; `O` families in both `T` and `C`. `C_N` restricts customer families to supported links into the exact `N` population. Counts and set intersections are computed before aggregation. Customer-first channel history may be retained, but no customer-first discovery rate is enabled by this contract.

## 5. Measures of delivered change and validation

| Metric | Calculation under the accepted measurement policy | Eligibility / interpretation |
|---|---|---|
| Released feature/change volume | Distinct `F_all`, distinct `N_all`, and changes without a resolved feature link | Enumerate independently from defect data, including immature releases; show `N` and exclusions separately for outcome comparisons |
| Delivered code churn | Added + deleted eligible lines between predecessor artifact revision and delivered revision, by component | Track rename/binary/merge/generated/vendor exclusions; this is delivered diff, not developer effort |
| Development activity churn | Sum additions/deletions across canonical nonduplicated development changes in the declared interval | Separate from delivered diff; avoid merge double counting; never sum the two metrics |
| Relative delivered churn | Delivered eligible source-line churn / predecessor LOC under the identical eligible source-line policy | Numerator and baseline use matching file/language/line exclusions; zero baseline → null/new-component category, not infinity |
| Change spread | Distinct touched files, components and documented component-boundary contracts per change | Component mapping version required; file count is only a proxy for spread |
| Late change share | Eligible changes added after the applicable validation cutoff / eligible delivered changes | Require artifact ancestry/content comparison and cutoff identity, not timestamps alone |
| Repeated modification share | Eligible changed files touched by ≥2 canonical changes / eligible changed files | Defined interval, threshold disclosed; not a defect label or proof of rework |
| Optional static complexity change | Post-minus-pre measured function/component complexity | Requires a versioned analyzer and language scope; file count/churn cannot substitute for actual complexity measurement |
| Behavioral plan coverage | Applicable requirement cells with explicit pre-release scenario/assertion coverage / all applicable requirement cells | Inventory version and unit granularity fixed; absence claims require inventory completeness |
| Applicable execution coverage | Requirement cells with ≥1 completed applicable check / all applicable requirement cells | Completed = passed or failed; skipped/blocked/waived/cancelled don't count as completed; unknown result identity stays unknown |
| Applicable pass coverage | Requirement cells with a passing applicable check and no unresolved later contradictory relevant failure at the declared cutoff / all applicable requirement cells | Show failure and rerun history; historical predictors exclude post-cutoff evidence; a pass does not prove the assertion would detect the customer failure |
| Changed-code coverage | Covered changed executable lines (or branches, separately) / instrumented eligible changed executable lines (or branches) | Join coverage report revision to actual artifact; also report instrumented changed lines / all eligible changed lines |
| Change revalidation completeness | Behaviorally relevant delivered changes covered by applicable validation after their inclusion / behaviorally relevant delivered changes requiring validation | Applicability matrix controls join; unknown relevance/identity tracked separately |
| Confirmed test-detection yield | Distinct confirmed product-defect families detected / declared applicable completed test attempts | Include attempt/test mix and reruns; higher yield alone is neither better quality nor worse quality |
| Test infrastructure failure share | Attempts classified infrastructure failure / all attempted tests | Keep product failures, flaky/unresolved failures and blocked tests separate; don't inflate `T` with test failures |

Requirement cells are explicit tuples of behavior × relevant Delivery surface × configuration/data/upgrade condition. Enumerate required cells, not the entire combinatorial Cartesian product and not whatever test cases happen to exist. A test suite must not define its own coverage denominator after the escape is known.

For absent historical requirement inventories, report narrower facts such as “12 of 15 known planned scenarios executed”; label this plan-execution completeness, not overall behavioral coverage. Historical gaps discovered from defects support retrospective explanation only.

For each coverage layer, partition the declared requirement inventory into `A` supported covered cells, `G` demonstrated gaps and `U` unresolved cells, so `Q=A+G+U`. Report `A/Q`, evidence-resolved share `(A+G)/Q`, and conditional coverage `A/(A+G)` separately. Missingness bounds `[A/Q,(A+U)/Q]` describe possible coverage within this inventory, not statistical confidence or completeness of undiscovered requirements. For 10 cells with 6 covered, 1 gap and 3 unknown, report 60% confirmed coverage and 30% unknown; do not claim 90% coverage.

## 6. Test defects versus customer defects and outcome measures

| Metric | Calculation | Required caveat |
|---|---|---|
| Test/customer defect ratio | `T / C`; display as counts and ratio | Same product/change scope and mature window; disclose `O`; `C=0` → undefined with counts, not perfect quality |
| Observed escape share | `C / (T + C - O)` | Fraction of observed distinct defect families that reached customers; not the fraction of all latent defects |
| Customer-first discovery share (deferred) | Not emitted in the initial scope | Requires complete channel accounting and a later explicit definition; post-release internal-first families cannot silently disappear from an overall first-discovery denominator |
| Known-before-release escape share | `O / C` | Separate unremediated known issues, ineffective fixes and new recurrences using evidence; no assumption they were knowingly waived |
| Changes with observed escapes | Distinct eligible changes with supported customer-escape attribution / `N` | Distinguish introducing versus exposing roles; unresolved outcomes/attribution withheld from inference and reported |
| Customer defect burden per 100 changes | `100 * C_N / N` | Numerator links into the exact same eligible mature change population; a delivery-volume-normalized burden, not a probability; multiple defects/change allowed and distinct-family deduplication required |
| Exposure-normalized incident rate | Distinct eligible customer occurrences / measured matching exposure × reporting scale | Separate rates for feature executions, upgrade attempts or enabled tenant-days; never combine incompatible units |
| Time to first observed customer escape | Elapsed time from declared activation/deployment/delivery to first matching customer detection/report | State event clock; mature fixed windows first, survival estimates only if censoring/surveillance assumptions are defensible |
| Proven introduction share | Customer defect families with CDA-proven introduction / customer families in declared scope | Proof coverage of the investigation process; selected cases are not representative of all escapes |
| Direct rework | Count of linked corrective changes, reopenings, incomplete fixes and emergency backports; measured effort if available | No commit-count-to-hours conversion; historical first completion ≠ customer recovery |

Defects attributed to several changes may touch several rows. Global totals count unique families once. Surface comparisons count a family once per touched Delivery surface and a change once per touched surface; label these as overlapping sets. Do not sum surface rows to claim a global total or divide overlapping numerators by an exclusive denominator. Exclusive/fractional views are outside the accepted initial scope; any later addition needs a declared allocation policy and cannot represent causal percentages.

Keep Jira Regression rate unchanged: Regression=Yes Customer Defects / Customer Defects in the existing Defect Release bucket. A new proven-introduction metric is separately named and sourced.

## 7. Applicability and validation-gap matrix

Plan, execution, artifact applicability, unknown evidence and claim-specific proof requirements follow the accepted [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) decision. Exact identity or documented relevant-component/content equivalence must include relevant dependencies and configuration/data/upgrade conditions. A matching plan hash, broad build label or similar patch is insufficient. Absence requires an adequately complete applicable historical inventory; truncated/expired sources stay unknown. A demonstrated validation gap alone does not establish its causal role in an escape.

The unit is a relevant delivered change × applicable requirement cell × target component/artifact/configuration. Retain plan version, test source revision, actual run/attempt/check, tested artifact identities, delivered artifact identities, containment/equivalence proof, execution state and historical timestamps.

| Evidence pattern | Matrix outcome | Consequence |
|---|---|---|
| Relevant scenario absent from otherwise applicable historical coverage | `scenario_gap` | Supports missed-test only after historical and comparison gates |
| Complete scoped inventory establishes no behavior coverage | `coverage_absent` | Supports scoped no-test, never inferred from failed retrieval |
| Exact scenario planned, selection/accounting establishes it was not run | `execution_gap` | Process gap; not missing coverage |
| Test ran before a relevant delivered change and no applicable revalidation is evidenced | `unvalidated_change` or `unknown` if execution inventory incomplete | Quantify changed artifacts/requirements without claiming a causal escape |
| Tested component/config/data/upgrade path differs materially | `artifact_gap`, `environment_gap`, `data_gap`, `upgrade_gap` | Matching broad build label or plan hash cannot override mismatch |
| Identical content or approved patch-equivalence proof despite differing commit IDs | `applicable_equivalent` | Avoid false gaps for backports/cherry-picks; preserve equivalence evidence |
| Failure reported and verified release decision did not address it | `signal_handling_gap` | Actual decision evidence required; test waiver alone is insufficient |
| Reported pass but detection ability untested | `assertion_effectiveness_unknown` | Do not infer an assertion defect from the escape alone |
| Run identity absent, retention expired or source truncated | `unknown` plus source reason | No negative coverage or passing-test claim |

Publish gap counts and shares using eligible matrix cells and separate unknown-cell counts. Also show change-level shares to prevent features with many scenarios dominating interpretation. V2/v3 test-manifest adapters must read their actual schema contracts; do not fabricate a v2 build field in v3.

## 8. From associations to causal investigation

Descriptive matched-scope/age comparisons, auditable counts, missingness and suitable uncertainty are accepted. The hypothesis registry, analysis limits, investigation selection/budgets and causal proof requirements below project the accepted [Evidence and causal mechanisms](issues/05-evidence-and-causation.md#answer) decision.

Predeclare these four initial hypotheses before looking at comparative cohort outcomes. Freeze factors, comparison groups, cohort/window and available pre-release covariates; gate each hypothesis on its own sources. Unsupported factors remain not evaluable. Outcome-derived hypotheses remain exploratory and need independent later cohorts for confirmation:

| Hypothesis | Pre-release measurable factors | Outcome and contrast | Mechanism evidence needed |
|---|---|---|---|
| Cross-component contract changes escape when contract validation is missing | Contract boundary changed; applicable contract-validation coverage | Mature escape share within comparable surfaces/components, with versus without validation | Interface mismatch reproduction, relevant change isolation, historical coverage evidence |
| Late relevant changes escape when the shipped artifact is not revalidated | Artifact diff after testing; revalidation matrix | Same-window escape share with versus without applicable revalidation | Relevant diff changes failing behavior; preceding artifact good; later artifact bad |
| Upgrade paths escape despite broad overall coverage | Changed migration behavior; applicable source-version/config cells tested | Escapes per comparable measured upgrade attempts, or per mature changes if exposure absent | Upgrade-specific reproduction and state/data transition evidence |
| Repeated repairs leave incomplete cross-layer verification | Prior incomplete fixes/reopenings and cross-layer applicable checks before target release | Later recurrence among comparable repair changes | Defect family continuity, repair containment, unresolved mechanism and replay |

Start with audited 2×2 tables for each single binary factor and binary outcome. Display all four cell counts, absolute risk difference in percentage points and risk ratio with design-appropriate uncertainty. For two-factor interactions, retain all four joint-factor groups (00, 01, 10, 11) with event and non-event counts: eight counts in total. Prespecify an interaction scale, for example the additive contrast `(p11−p10)−(p01−p00)`, with design-appropriate uncertainty. Comparing the conjunction against everyone else is descriptive and does not isolate interaction from main effects. For exposure rates, use matching exposure denominators and appropriate count models. A zero comparison-event count does not justify an infinite headline risk ratio; show counts/interval or not-estimable status.

Exact frozen census counts need no sampling confidence interval for that census. Attach uncertainty to sampled assessments or explicitly defined inference beyond observed cohorts. Binomial intervals require an appropriate unit and independence assumptions; shared features/releases can require clustered procedures, whose adequacy must itself be assessed. Missingness bounds and confidence intervals answer different questions and must be labelled separately.

Use within-component/surface/release-age comparisons and report baseline differences in change size, change type, usage, test effort, legacy complexity and release cadence. Aggregate trends can reverse within strata. Fitted prediction/risk scoring and population causal-effect estimation are deferred until an explicit later method decision establishes measured data adequacy and an appropriate validation/identification design. Any later prediction work needs pre-release inputs, temporal/feature-family holdouts, calibration and comparison with a simple baseline. Do not use a defect-derived risk score to predict those same defects. The initial scope retains descriptive metrics and per-case CDA proof.

No universal minimum row count guarantees valid inference. The methods gate requires sufficient events and non-events for the chosen analysis, visible uncertainty, missingness sensitivity, and a documented sampling design. With sparse cells, publish descriptive counts and interval width, not driver rankings. Freeze a primary hypothesis list; separate exploratory comparisons and adjust or qualify multiple testing. Do not repeatedly inspect a stream until a desired significance threshold appears.

Statistical association is an investigation lead. CDA proof requires the complaint, artifact lineage, introducing/exposing/repair role, concrete behavior mechanism, supporting and contradictory evidence, and its existing proof validation. Where feasible, use before/after artifact replay, bisect or controlled patch/config toggling; record inconclusive and contradictory outcomes. Do not estimate additive percentages of “caused by churn,” “caused by AI,” or “caused by coverage.”

### CDA reuse and investigation limits

Full refresh reassesses every Customer Defect's evidence; it does not rerun CDA for every defect. Reuse a prior dossier when complaint/artifact scope matches, its evidence remains verifiable, applicable proof gates succeed and no unresolved material contradiction undermines the claim. Preserve original scope and history. Age alone is not invalidation; changed evidence/proof rules trigger affected-claim revalidation rather than automatic replay. New artifacts/occurrences need applicability evidence. Legacy prose remains context unless it meets proof requirements.

Prioritize actionable proof gaps through disclosed customer impact, recurrence, contradictions, unexplained patterns, evidence feasibility and prevention scope. Begin with at most five distinct defect families; include hypothesis-challenging and evidence-poor cases where eligible, retaining materially different complaint scopes within families. This purposive selection is not an independent audit or a prevalence sample. Keep uninvestigated/blocked cases visible, including high-impact cases with poor evidence.

Before dispatch, bind selected cases/questions/gaps to numeric source/query/attempt/time limits and stopping rules in the run policy, using measured inventory/capture costs. Stop when the scoped question reaches its proof gate or is contradicted, a dependency blocks progress, or the budget expires. Preserve partial evidence, inconclusive/blocked status and next discriminating actions. Resume only with new evidence, a changed hypothesis/test or a recorded budget extension. Report selected/completed/proven/contradicted/inconclusive/blocked counts with explicit denominators and measured costs before selecting another batch; do not chain batches automatically. Preserve CDA's existing reproduction and publication gates. A review-priority score is not a probability or a causal model; selected-case proof cannot estimate population cause prevalence.

## 9. Preventive action and evaluation contract

This section projects the accepted [Prevention and manager decisions](issues/07-prevention-and-manager-decisions.md#answer). Support behavior/scenario/assertion improvements (including contract/upgrade checks), applicable-artifact revalidation and execution selection, and release-signal/waiver handling. Track evidence/traceability repairs separately. Supported gaps may justify an explicitly hypothetical control trial without upgrading an unproven causal mechanism.

Track proposal, review, approval and implementation history, with distinct evidence for actual application/execution, action-specific verification and observed customer outcomes. Keep rejected, blocked and inconclusive states visible; do not treat these evidence dimensions as an automatic linear progression to effectiveness. Implementation completion does not prove prevention.

Each action links the supported gap, mechanism evidence or explicit hypothesis, exact proposal/version/digest, evidence reviewed, control/test/plan changes, eligible artifact/Delivery surface/upgrade scope, applicable execution and later outcome cohort. The user is sole project approver and default accountable owner; no per-action committee, multi-team sign-off or separate human verifier is required for this pilot. Record personal evidence review as self-review. Reuse Gap-miner approval/promotion steps where authorized; no automatic edits to frozen plans or knowledge publication. Unavailable authority/access for outside systems leaves that action recommended or blocked, without blocking the pilot. Sole action approval does not waive the independent audit required for automatic field qualification; without that capacity, automatic qualification remains pending while manual work continues.

| Action measure | Calculation / gate |
|---|---|
| Approval and completion throughput | Counts at each state and elapsed transitions, with open-age separately |
| Mechanism-detection verification | Approved detection controls whose check fails for the original failure mechanism and passes the corrected applicable artifact / approved detection controls eligible for replay; also show all approved detection controls and replay-ineligible/unknown counts |
| Process-control verification | Approved execution-selection/signal controls whose controlled rehearsal demonstrates the intended selection/decision behavior, with eligible denominator and blocked/unknown counts; later actual adoption remains separate |
| Evidence-repair verification | Restored identity/completeness in the declared scope; not counted as verified defect prevention |
| Control adoption | Eligible subsequent artifacts/deployments with the approved control actually applied / all eligible subsequent artifacts/deployments |
| Applicable preventive execution | Required action-linked validation cells actually executed / all required action-linked validation cells |
| Recurrence | Same-mechanism customer occurrences per matching exposure after adoption; raw counts and observation age alongside |
| Observed outcome comparison | Absolute rate difference and relative rate ratio between comparable pre/post or adopted/comparison cohorts, with uncertainty and design limitations; descriptive association, not a causal savings estimate |

Use faulty/corrected artifact replay for detection controls, retaining exact identities, conditions, checks and results. For execution-selection/signal-handling controls, use a controlled rehearsal showing the previously missed check is selected or the known adverse signal reaches the intended decision, then record later actual adoption. Evidence repairs verify restored identity/completeness. Missing prerequisites leave verification blocked/inconclusive; a model assertion alone cannot pass a proof gate.

Before inspecting outcomes, declare eligible scope, actual adoption/start, exposure unit, recurrence definition, observation horizon and checkpoint. Apply the accepted mature-window policy and select the primary horizon from measured lag. Use comparable cohorts where available and retain measured baseline/composition differences. Initial comparisons remain descriptive associations; population causal-effect estimation, including a causal interpretation of difference-in-differences, requires the separately deferred method decision. Do not estimate causal savings or prevented-defect totals.

No recurrence without adequate exposure/maturity is **inconclusive**, not 100% prevented. Later independently observed occurrences of the same family/mechanism are valid recurrence outcomes. Do not reuse historical episodes as later outcomes or tune the evaluation window after seeing them. A family-disjoint holdout is required when claiming generalization to previously unseen failure families, a separate objective from preventing recurrence. Track customer recovery separately from fix containment and from action completion.

Report the control's costs beside outcomes: execution time, infrastructure/false alarms, maintenance effort when recorded, and review delay. A rise in test-detected defects can reflect better detection; neither ticket suppression nor reduced customer surveillance may improve the chosen quality measure.

Start one active preventive-control trial at a time, with remaining proposals in a visible backlog. Before starting, the user records scope, effort/time budget and review checkpoint; use measured pilot costs rather than invented numeric limits. The user approves expansion, revision or retirement based on evidence and cost. Record contradictory replay, material applicability changes, missed execution and burdensome false alarms; withdraw unsupported current claims while preserving history. Material scope changes require a revised proposal/version and renewed user approval. Do not chain trials automatically or execute changes outside the pilot's authority.

## 10. Evidence-first report shape

The manager view contains: snapshot/source health; release/change census and unknown scope; normalized outcome table; plan/execution/artifact-gap matrix; quantitative comparisons with uncertainty and counterexamples; investigated chains; and action adoption/recurrence. Every chart cell drills into denominator members as well as defect numerator members.

Under the accepted prevention policy, support prioritizing evidence repair/investigation, funding a scoped trial, expanding adoption, and revising/retiring ineffective or costly controls. Present impact, evidence strength/completeness, eligible scope, execution/adoption, mature recurrence comparisons and recorded cost, with the proposed next decision and unmet evidence conditions. The user decides; no automated release clearance, personnel rankings, causal savings claim or external write is enabled by this view.

The clerk sees complaint, source excerpt/version, tested/delivered identity, proposal and alternative, failed evidence gate, changed-since-review diff and one next action. Independent audit initially hides the proposed class. Correct unchanged reviews are recorded. Proposed versus accepted states are visible across manager, drawers and export.

Apply the [accepted refresh conflict rule](issues/03-correctness-and-refresh.md#answer) consistently: preserve prior human values and show current conflicts and candidate changes, excluding conflicted values from currently verified aggregates until reviewed. The accepted [audit policy](issues/06-review-and-acceptance.md#answer) additionally withdraws automatic fields' verified status on material contradiction or failed required evidence/applicability while preserving their event history. Every reader pins these distinctions to the same snapshot/review revision.

### Audit and acceptance gates

This section projects the authoritative [accepted audit Answer](issues/06-review-and-acceptance.md#answer). Qualify Delivery surface, Capability and RCA class/gist independently. Correctness covers the original complete field, evidence and eligibility; unresolved/unverifiable audit outcomes remain in the denominator as non-successes, separately reported. Human Overlay accept remains a human event. Automatic acceptance cannot upgrade CDA proof or approve preventive actions.

Freeze family-separated alignment/calibration/blind-audit populations, field-specific groups, versions, thresholds, probability sampling, sample sizes, confidence calculation and one final checkpoint before viewing outcomes. Each authorized group needs a lower correctness bound ≥95%, with simultaneous confidence ≥95% across all K tested groups through Bonferroni allocation of total alpha 0.05. Use exact binomial bounds only under valid independent-binomial assumptions; other sampling designs need matching valid bounds accounting for weights, clustering or finite-population structure. No valid bound means no qualification. Keep sparse groups unqualified; no pooling or outcome-driven sample expansion to pass. Retests need fresh held-out evidence and predeclared across-attempt error accounting, including changed versions pursuing the same claim. Initial work budgets and the purposive five-family CDA batch do not establish audit sufficiency or population accuracy.

Blind source-first review precedes revealing the proposed value/confidence. Independently second-review a random 20% per nonempty group, rounded up to at least one, hiding the first judgment; adjudicate all disputes and suspected impact/eligibility violations. Preserve original judgments, distinguish random agreement from targeted adjudication, and hold affected qualification for material reviewer/rubric defects. Never replace difficult cases or score corrected proposals as originally correct. Report correctness/bounds, confusion/link errors, automation coverage, missing/stale/conflicted shares, agreement, queue age and measured costs with their respective denominators.

Use manual operating cycles of up to 20 primary cases: 8 protected random, 8 exceptions, 4 impact/novelty; second reviews/adjudication consume extra capacity. Preserve random inclusion probabilities, deduplicate workload and use remaining slots under the recorded design. An operating cycle is required before extending automatic acceptance during refresh and is separate from qualification. Additional cycles need recorded budget extensions. Mandatory review includes executive escalation, documented critical impact or suspected qualifying impact, human conflicts, contradictions, unvalidated groups and failed gates; use the full impact definition in the Answer. Capacity exhaustion leaves visible pending cases with owner/reason/age; missing evidence remains unknown and protected random slots remain protected.

Critical eligibility/proof violations, systematic errors, material source/population/rubric/model drift and missed/failed predeclared checkpoints suspend affected groups, broadening when unbounded; isolated ordinary errors withdraw their affected values for review. Preserve required-source publication and optional-source unknown rules. Resume only after correction and valid requalification. A named QA policy owner activates qualified scope through an explicit versioned event binding audit/error-budget evidence, snapshot/population, eligible fields/groups, versions, exclusions, actual expiry/next checkpoint and stop/rollback rules, after checking implementation, audit, capacity and rollback readiness. Initial qualification is snapshot-bound: carry forward only unchanged, digest-matching, still-authorized and uncontradicted individual fields. New or materially changed proposals need covered qualification and renewed authorization; unset/expired authorization cannot accept new proposals. No production activation or future-population accuracy is implied by planning acceptance.

Example wording template: “In the declared 60-day release cohort, [a]/[n1] eligible changes with unvalidated relevant diffs had known escapes, compared with [b]/[n0] revalidated changes; difference [d] percentage points ([interval]). [u] changes had unknown applicability. This is an association; [k] cases have CDA mechanism evidence.” Values are placeholders for measured data, never filled by a language model from intuition.

## 11. Synthetic arithmetic example for implementation tests

All numbers here are deliberately invented test inputs, not product findings. A mature release has 100 eligible changes, 20 pre-release test-detected families and 5 customer-observed families; 2 families appear in both channels. Test/customer ratio = 20/5 = 4.0. Observed escape share = 5/(20+5−2) = 21.7391%. Customer-first discovery share remains unreported even if some earliest-channel timestamps are known; the initial acceptance case verifies that the deferred metric is withheld.

An independently defined 100-cell requirement inventory has 80 cells with plan coverage, 60 with completed applicable checks (all 60 belong to the 80 planned cells) and 50 with applicable passing checks and no unresolved contradiction: plan coverage 80%, execution coverage 60%, pass coverage 50%. The conditional completion share among planned cells is 60/80 = 75%; it must not replace the 60% all-requirements measure. Generally its numerator is the intersection of executed and planned cells, not the marginal executed count.

Within 100 eligible changes, a comparison has 6/20 changes with escapes in the unvalidated group and 4/80 in the revalidated group: observed risks 30% and 5%, difference 25 percentage points, risk ratio 6.0. That arithmetic alone does not establish revalidation's causal effect.

Boundary fixtures must cover zero denominators, unknown identities, overlapping surfaces, duplicate test/customer aliases, young releases, backports with equivalent content, late tests and RCA leakage, partial instrumentation and source failures.
