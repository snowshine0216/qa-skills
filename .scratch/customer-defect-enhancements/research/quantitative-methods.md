# Quantitative methods for the customer-defect evidence chain

Research resolution, 7 September 2026. These are proposed measurement contracts, not measured product results or approved policy. No live customer data was queried. Read-only source research; no implementation, commits, or publishing.

## Recommendation

Expand section 8 around two joined populations: the complete released feature/change census and the complete observed defect census. Every metric must declare its unit, eligible population, observation window, denominator, missingness, lineage and policy version. Use the reverse customer-defect investigation path and the forward release surveillance path together. A defect-only database cannot estimate the risk of a released change or explain whether a new release has more escapes because it shipped more changes, reached more customers, or was tested less effectively.

The required path is customer defect → feature/change evidence → containing and affected artifacts → behaviorally applicable test executions → supported causal investigation → approved prevention action → later execution and outcome evaluation. A graph edge can be unknown or contradicted; graph connectivity alone is not causal proof.

## What transfers from the attached paper

The PDF's useful organizing idea is validation mismatched to evolving behavior (PDF pages 11–12, printed 9–10). Its enterprise sample is 2,461 commits, 9,554 files, and 38,332 file touches over 12 months. Its 1,594,764-event headline mixes commits and file touches (page 5). File inactivity for 14 days is a rework proxy, not verified defect status (pages 12, 29). Pages 27–29 acknowledge one enterprise project, no comparable within-project baseline, scenario-based economic projections and filter-independence assumptions. These limitations preclude importing its coefficients, staffing claims, collapse thresholds, AI multipliers or customer-churn forecasts into Trends. These are paper claims, not product facts or instructions. [Source PDF](/Users/xuyin/Downloads/ai-quality-paradox-v5.7-EN%20(1).pdf).

An additional mathematical reason to avoid adopting the simulation: page 11 labels an alternative erosion term `-γvσ` as retaining saddle-node behavior. With the stated recovery `η(1-σ)`, that equation simplifies to `σ' = η-(η+γv)σ`, a linear system with one equilibrium for positive parameters. This algebraic check does not invalidate every empirical observation, but it rules out relying on the asserted form-invariant threshold without independent validation.

Read all extracted page text relevant to these claims; visually inspected complete PDF pages 5, 11, 12, 27, 28 and 29, including limitations and figure caption. The 38-page extraction and render scratch files are under the primary checkout's `output/customer-defect-trends/planning/2026-09-07/pdf/`.

## Units, identity and observation time

Maintain distinct entities; do not join their row counts without choosing a unit:

| Entity | Required identity and distinguishing fields |
|---|---|
| Release | Product/release identifier; actual availability/deployment events; branch, component manifest, flags; report-build calendar stays separate. |
| Released change | Logical change ID plus repository/revision and patch lineage; PR and cherry-pick links; release inclusions; change kind. Include no-escape changes and changes without feature tickets. |
| Feature/behavior | Feature ID when known; otherwise supported component/capability scope; behavior/scenario version; introduction versus activation. |
| Artifact | Immutable image/package/bundle digest or verified build identity; component dependency manifest and containment proof. |
| Deployment/exposure | Artifact, environment/customer pseudonym, activation interval and direct exposure measure if available. Availability is not installation. |
| Test obligation | Behavior × configuration × surface × relevant component/artifact requirements; stable obligation ID and pre-release version. |
| Test execution | Scenario/assertion version, attempt, environment and component identity, times, raw result, effective result and evidence locator. |
| Product defect | Canonical defect ID with duplicate aliases; first observed and first reported times, classification, mechanism and evidential status. |
| Incident episode | Defect × customer/environment × independently defined occurrence interval; repeated support reports deduplicated into episodes. |
| Prevention action | Action ID and version, target mechanism/behavior, owner, approval, delivery, activation and verification events. |

Every node/edge stores `event_at`, `source_recorded_at`, `retrieved_at`, source version/hash, evidence availability time, scope and uncertainty. Historical predictors use evidence available before the release decision. Retrospective investigation may use later evidence, explicitly marked as such. Restated historical analysis and historical prediction are different datasets.

Define a release cohort at actual first relevant availability, or deployment when known, with fixed outcome age `H`. Propose exploratory 30/90/180-day cuts; choose the primary horizon from observed discovery-lag distributions before testing hypotheses. Never call a recent release zero-defect merely because its horizon has not elapsed. Track mature, immature, exposure-unknown, and source-incomplete cohorts separately. Survival analysis is a later option requiring recorded entry/censoring and assumptions about observation loss; comparable fixed windows are the first implementation.

A released change can have no observed linked escape, unresolved attribution, or insufficient observation. Only the first with sufficient source completeness and maturity is a usable comparison observation, and it is still not proof of defect freedom. Keep the excluded rows and reasons visible so the apparently clean population does not hide incomplete investigation.

## Quantitative metric contract

All formulas below are design proposals. Store raw numerator and denominator, eligible IDs, excluded counts by reason, filters, window, source completeness, uncertainty method, metric version and snapshot ID alongside every reported value. `0` means measured zero; a zero or unavailable denominator yields `not_estimable`, never zero percent.

### Release and change surface

The sampling frame is all eligible released changes, independent of customer issues. Reconcile it against release manifests and repository change ranges. Include feature work, maintenance, compatibility/migration, configuration, dependency changes, repairs and backports. Preserve raw PR/commit counts and deduplicated logical-change counts separately; many PRs can be one change and one change can ship in several releases.

| Measure | Proposed formula / interpretation |
|---|---|
| Change ascertainment | Changes with resolved release inclusion / changes discovered in the declared release inventory; show inventory completeness separately. |
| Feature volume | Distinct released features with reliable release link; feature-unknown changes remain a separate count, never dropped. |
| Absolute churn | Added + deleted eligible source lines per logical change; merge policy, generated/vendor/lockfile exclusions and rename handling versioned. Deleted-only changes stay represented. |
| Relative churn | `(added+deleted eligible lines) / pre-change eligible component LOC`; zero baseline is a new-component category. Values may exceed 1. |
| Footprint | Distinct eligible files, components and interfaces touched; cross-component change indicator; stable component/surface mapping version. |
| Dispersion | `-Σ p_j log2(p_j)`, where `p_j` is share of churn in component j; unknown mapping is reported. This is dispersion, not proven complexity. |
| Complexity change | Post-minus-pre static complexity for matched functions/components, with analyzer/version and language. Report unavailable separately; do not infer it from file counts. |
| Late change share | Behaviorally relevant change-obligation pairs modified after their latest applicable validation / all assessable relevant change-obligation pairs. A late timestamp alone is only a candidate. |
| Corrective rework | Verified corrective changes / all eligible changes, plus corrective eligible churn / all eligible churn. Count repeated repairs and emergency backports separately. |
| Effort pressure | Recorded corrective effort / recorded total engineering effort, and postponed required validations / required validations. Without effort records, present elapsed time or counts under their actual names. |

Relative churn is motivated by a Windows Server 2003 study in which size/time-relative churn predicted defects better than absolute churn. That result supports local evaluation of relative measures; it does not supply transferable accuracy or causal coefficients. [Nagappan and Ball, Microsoft Research, 2005](https://www.microsoft.com/en-us/research/publication/use-of-relative-code-churn-measures-to-predict-system-defect-density/).

### Coverage and artifact applicability

Use obligations, not count of test files, as the behavioral denominator. An obligation is declared from release/change requirements before observing its customer outcome. A later discovered omitted obligation is retained as a retrospective inventory correction and cannot improve the apparent pre-release denominator silently.

Partition `O`, the declared applicable obligation inventory, into adequate historical coverage `A`, demonstrated gap `G`, and unresolved evidence `U`, with `O=A+G+U`. Report known adequate share `A/O`, evaluable share `(A+G)/O`, conditional adequacy `A/(A+G)`, and conservative bounds `[A/O,(A+U)/O]`. These bounds express missingness, not statistical confidence. Incomplete obligation discovery means even O is a scoped inventory, not a complete universe.

| Measure | Proposed formula / guardrail |
|---|---|
| Scenario/assertion coverage | Adequately specified, applicable obligations / declared applicable obligations; adjacent tests do not satisfy exact expected behavior. |
| Changed-code coverage | Instrumented changed executable lines hit by applicable runs / instrumentable changed executable lines; instrumentation availability reported separately. Deleted lines need behavior/impact obligations, not fake line coverage. |
| Execution completeness | Obligations with a valid terminal attempt before release / declared applicable obligations. Blocked, skipped, not selected and unknown remain distinct. |
| Validated obligation share | Obligations with an effective passing assertion on an applicable artifact/configuration before release / declared applicable obligations. Passing attempts alone cannot establish adequate assertions. |
| Artifact identity coverage | Relevant executions with verifiable tested component identity / relevant executions. A plan hash proves plan identity, not product identity. |
| Revalidation gap | Assessable obligation × shipped-artifact pairs with relevant changes after applicable validation and no later effective revalidation / all assessable obligation × shipped-artifact pairs. Also show unresolved-pair share over all required pairs. |
| Required failure disposition | Failed required obligations with resolved disposition and verification / failed required obligations. Do not equate quarantining with a fix. |

Report execution states on a partition derived from a documented attempt-selection policy, while preserving every retry. Show first-attempt failure and retry-recovery separately; a latest pass can hide flakiness. Artifact applicability can be exact match, proven relevant-component equivalence, mismatch, or unknown. Backports and identical patches require ancestry/patch and dependency proof, not timestamp ordering. Environment-only failures do not establish product failure; a failed or unexecuted test is never counted as a pass.

Coverage layers are complementary observables. Do not multiply line coverage, scenario coverage and pass rate into an unvalidated synthetic quality score. If mutation testing exists, present detected mutants / valid executed mutants with equivalent/invalid exclusions; it evaluates the chosen mutations, not all possible defects.

### Test-detected and customer-detected defects

Define a canonical defect universe attributed to the same change/release family and maturity horizon, with consistent severity/product criteria and source windows. Use earliest evidence-backed discovery channel to make first-detection groups disjoint:

- `T`: unique defects first detected in qualifying pre-release testing.
- `C`: unique defects first detected through customer use within H.
- `I`: other internal detection channels; `U`: first channel or timing unknown.
- `K`: subset of T that subsequently affected customers, meaning known-before-release leakage. Report K separately; it does not become C.

Report `T/C` as the requested test-to-customer first-detection ratio and `C/(T+C)` as the customer-first share among those two known channels. Show T, C, I, U and K next to both. `T/C` is undefined when C=0; report counts instead of infinity. `T/(T+C)` is observed pre-release first-detection share, not the probability testing detects every latent defect. More intensive testing can raise T without a deterioration; changing support reporting can raise C without a code change.

Also report customer-affected unique defects `C+K+other known-first customer-affected defects`, deduplicated; incident episodes, affected customers, and support reports stay separate. The same defect reported by ten customers is one product defect and up to ten or more independently defined episodes. A test rerun reproducing an existing issue adds execution evidence, not a newly test-detected defect.

For change-level outcomes, report changes with ≥1 supported linked customer escape / mature comparable released changes with adequate observation. Candidate-only causal links belong in sensitivity bounds, not the primary numerator. State that this measures observed linked escape incidence and is limited by attribution ascertainment. Do not assign all escaped defects to their repair change.

When direct telemetry exists, add customer incident episodes per 10,000 relevant executions, per 1,000 upgrade attempts, or per 1,000 enabled tenant-days. Choose the denominator appropriate to the behavior; never pool these rates. Affected-customer counts are a numerator, not exposure. Without telemetry, show volume and fixed-age release incidence; do not manufacture usage-normalized rates.

### Surface attribution and comparability

Retain many-to-many surface, capability, component and failure-mechanism tags with evidence. For global totals count canonical defects once. For surface views count unique defects within each surface and label overlaps as nonadditive; optional mutually exclusive primary-surface views require a reviewed attribution policy plus unresolved bucket. Do not silently fractionally assign 1/k causal credit.

Compare within release train, surface, change type, severity, activation/exposure age and upgrade/configuration strata when data permit. Show marginal and stratified counts together to expose composition shifts. Standardized comparisons require a common, frozen reference mix and adequate overlapping strata; never merge sparse strata solely to obtain significance.

## Statistical and causal gates

1. **Descriptive stage:** census/count reconciliation, missingness, maturity and source versions are sufficient. A complete frozen census count has no sampling error for that census; confidence intervals are for inference beyond it or sampled assessments, not decoration on exact totals.
2. **Rate stage:** correct exposure/population denominators, reliable labels and adequate observation are mandatory. Show intervals and raw counts. For binomial inference use Wilson intervals by default; exact binomial bounds can handle rare events. [NIST confidence intervals](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm). Do not apply independent-trial intervals to clustered change rows without adjustment. Use a justified release/component cluster procedure only with enough independent clusters; otherwise stay descriptive.
3. **Comparison stage:** predefine hypothesis, eligible cohort, primary horizon, metric, minimum meaningful effect and uncertainty tolerance. Do not invent universal n≥30 or a production accuracy target. Report effect sizes and intervals; multiple driver searches need a declared multiplicity policy and exploratory labeling. Sparse counts or intervals wider than the decision tolerance do not support ranking.
4. **Prediction stage:** historical pre-release features only, chronological development/validation/test splits, group duplicate changes/patch lineages across splits, fresh later-release holdout, calibration and precision-recall/baseline comparison. Feature ranking from the same customer outcomes is leakage. Do not label a model validated without enough positive and negative outcomes at the intended decision granularity.
5. **Causal stage:** explicitly define the intervention, comparison and target outcome; examine confounding, consistency of intervention, overlap/positivity and selection/measurement assumptions. These conditions distinguish causal estimates from observational contrasts. [Hernán and Robins, author-hosted book page](https://miguelhernan.org/whatifbook). The search-indexed 2024 text was available for these principles; the linked latest PDF fetch failed, so no version-specific claims are made.

A practical first hypothesis is: within comparable releases and surfaces, changes lacking applicable revalidation have a higher H-day observed escape incidence. Predeclare confounders available before shipment: churn, component baseline size, change type, dependency footprint, maturity, rollout/exposure and baseline defect history. These are investigation variables, not automatic causal explanations. Large changes may receive more testing precisely because they are risky; naive coverage/defect correlation can therefore have the wrong interpretation.

Keep mechanism dossiers alongside aggregate associations. Each dossier records complaint reproduction, candidate introducing/enabling/repair roles, artifact containment/deployment, behaviorally applicable pre-release test evidence, counterevidence, alternative causes and the next discriminating test. For an introducing claim seek a controlled before/after or revert/bisect reproduction with equivalent configuration and artifact identities. For an execution-gap claim verify scenario existence before release and the absence/ineffectiveness of its applicable attempt in a sufficiently complete execution inventory. A passing test is counterevidence to simplistic absence claims; it may motivate assertion/configuration investigation but does not prove those mechanisms.

Report supported, contradicted, unresolved and unevaluable hypotheses. No additive “40% churn + 30% testing” causal attribution. Sensitivity checks include removing ambiguous change links, changing H, separating high-observation sources, excluding incomplete inventories, and using appropriate alternate defect duplicate policies.

## Measurable preventive action loop

Each action must have a target mechanism and exact behavior/configuration/artifact scope, approval record, owner, delivery revision, effective date, pre-action baseline, planned outcome age, eligible future cohort, metric and success criterion. The date a regression test is authored is not the date it protects a release.

Separate three gates:

- **Delivered:** approved scenario/assertion/process change exists at a versioned locator.
- **Operational:** the new check runs on eligible release artifacts, evaluates the intended assertion, produces an observed failure on a representative defective build when feasible and passes a repaired build; track eligible obligations protected / eligible obligations and selection failures.
- **Effective:** later mature, comparably observed releases show the targeted recurrence outcome with uncertainty. Measure matching-mechanism incident rate using direct exposure when available; otherwise report mature-cohort recurrence and observation limitations. Count newly intercepted pre-release matching defects as an intermediate indicator, not prevented customer incidents.

For a rollout with credible controls, a prespecified difference-in-differences contrast can be `(treated_after-treated_before)-(comparison_after-comparison_before)` on the same rate scale. It is only interpretable with defensible parallel untreated trends, stable ascertainment, comparable exposure, no material spillover and recorded concurrent interventions. Without those conditions publish an observed before/after change, not “defects prevented.” No customer recurrence in a tiny or immature cohort cannot close an effectiveness claim.

Track balanced costs: execution duration, false alarms, maintenance effort and review delay alongside protection. Do not optimize the test/customer ratio by suppressing internal tickets or shrinking customer monitoring. Use approved Gap-miner lineage and keep action approval, code/plan changes, execution and outcome states separate.

## Acceptance examples for implementation planning

These are proposed verification cases, not executed software tests:

- A release containing 100 changes, only 2 linked to defects, retains all 100 in the release frame; 20 immature changes do not become clean negatives.
- Ten support tickets sharing one product defect and two confirmed episodes yield one defect and two episodes, with ten reports shown separately.
- A known pre-release defect later reported by a customer stays T and increments K, not C.
- With O=10, A=6, G=1, U=3, known adequacy is 60%, evaluable share 70%, conditional adequacy 6/7, and missingness bounds 60–90%; no “90% coverage” headline.
- A post-release regression test cannot establish historical coverage or become a pre-release predictor.
- Same plan hash but changed shipped component requires identity and behavioral relevance assessment; unknown identity produces unknown applicability.
- A cherry-picked repair is not a new introducing cause merely because its SHA differs.
- No exposure telemetry produces no execution-normalized rate. T>0/C=0 produces counts and undefined ratio.
- The same defect affects two surfaces: each surface includes it once, global count is one, surface totals are labeled overlapping.
- A preventive test delivered but never selected remains delivered, operational protection incomplete, effectiveness unevaluable.

## Remaining policy decisions

Authoritative release/component and test/execution sources; stable surface vocabulary; primary outcome horizon; permitted source completeness for comparison cohorts; defect deduplication authority; primary detection channel rules; applicable artifact equivalence rules; uncertainty tolerance and minimum meaningful effect; action-effectiveness approval. Research resolves how to make these choices measurable; it does not silently settle business policy or promise available historical telemetry.

## Research context

Throwaway branch `research/customer-defect-quantitative-methods`, worktree `/tmp/customer-defect-quantitative-methods`, base `aa6d65759`. Findings authored there at `.scratch/customer-defect-enhancements/research/quantitative-methods.md` and copied to the active planning tracker. No branch switch in the parent worktree; no commit/push. Primary-output PDF scratch respects repository data-root policy.
