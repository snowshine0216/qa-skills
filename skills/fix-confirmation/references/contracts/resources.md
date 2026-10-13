# Whole-task resource entry and readback

This additive entry uses the existing FC workflow and Q4 evidence store. It records explicit supplied evidence; it does not start telemetry, read a provider account, discover prices, evaluate AI quality, or authorize live FC. The existing `run.mjs` and confirmation CLI remain unchanged.

Run from the repository with Node:

```sh
node skills/fix-confirmation/scripts/resources.mjs fc --input bundle.json
node skills/fix-confirmation/scripts/resources.mjs import --input entry.json
node skills/fix-confirmation/scripts/resources.mjs read --input selection.json
```

An injected `--fixture-root /absolute/temp/root` is for isolated tests. Production root resolution, traversal/symlink protection, CAS, immutable revisions and digest readback are delegated to `createEvidenceStore`; no new resource store exists. Exit 0 means workflow success, not FC confirmation. Contract errors use 1, missing supplied FC observations use 2, and execution/store/source-conflict errors use 3.

FC bundles supply `input` (the existing q4-workflow/v1 FC input plus `resources`) and explicit sanitized `observations` by check ID. Public `runFixConfirmationWithResources` delegates FC in one invocation and puts the envelope in `usage.envelope`, with an effort reference to that same raw location. Each saved attempt keeps its own envelope. Compact closeout returns the projection and revision/digest binding; `readResources` returns saved snapshot/detail. Unknown old attempts remain missing coverage, never zero. Default FC entry integration is deferred to its owning parent; no protected hook is changed by this slice.

An explicit import has apiVersion, permitted:true, id/kind/sourceKey, expectedRevision, actor/recordedAt and resources. Repeated exact sourceKey/content is a no-op; changed source content conflicts. A new sourceKey appends under CAS. Import into an existing FC work uses its existing kind and expected current revision, retains the existing snapshot, and appends `resourceImports`. It is a new evidence revision; it supplies no reviewed confirmation. Repeated resource identities across sources must have equal content or explicit sourced correction.

A read selection supplies id/permitted:true and optional revision or cutoff, and optional viewId. Revision and cutoff are mutually exclusive. As-of selects persisted revision order through the owning review history selector. A cutoff is a recording boundary, not invented historical event time. Reads append no units. Read API failures propagate to the CLI's typed failure response.

## Envelope and units

`q4-resources/v1` requires a stable sourceId, coverage, effort, meters, usage, intervals and allocations arrays. Coverage supplies complete/partial/unknown/not-applicable, independent expectedUsage/expectedEffort identities and omissions. Admitted rows alone never establish whole-task completeness. Unit identity is `sourceId/id`; both components contain letters, numbers, dots, underscores, colons or hyphens and are scoped to one owning source/run. Unknowns carry reasons. Known facts carry value, source and provenance. Actual zero is a known observation; empty/no-applicable and unavailable remain distinct.

Effort entries bind sourceId/id/attemptId/actor/category and minutes. Categories retain preparation, context, prompting, setup, tuning, review, rework, rescue, follow-up, evidence-entry and report-review. Provenance `estimated` or `recalled` remains estimated; other unverified labels stay unknown for measurement and cannot establish observed targets. Entries may declare routine-closeout or weekly-review burden: observed 2/10-minute targets never waive checks or review; estimated minutes establish no measured target. Person-minutes sum across actors independently of elapsed time.

Timing intervals bind sourceId/id, elapsed/execution/waiting/interruption kind, start/end with timezone (or explicit null), and provenance. Overlapping intervals union within each kind. Open/unknown intervals yield partial observed duration; the projection does not invent intake-through-accepted-review whole-task completion. Raw intervals remain available.

Trace meters retain sourceId, provider/version facts and raw records. `foldLlmRecords` preserves owning call identity/lifecycle; failed and dispatched-without-completion calls stay visible. Raw DTOs and parent/purpose metadata remain retained. The historical owning rate authority is reused; a supplied rateAuthority can be retained without provider/network lookup. Tokens times rates are calculated cost, estimated tokens are estimated cost; missing provider/model/rate stays unavailable. Generic owning `measured` wrappers and legacy floor wording are retained as raw source labels with explicit T08 limits. Missing cache classes are gaps, not observed zeros. No config/model-routing metadata supplies actual billing.

Strategy-test meters declare kind:`strategy-test` and retain the owning canonical usage DTO. `buildRunUsageCapture` retains source, captured/missing keys, coverage and breakdown. Each registered key remains visible but cumulative totals are not assigned as invented per-key input/output usage. A subagent aggregate does not establish parent capture. Raw cumulative totals and optional source observations stay in the envelope; actual provider/rate evidence remains separately required.

Explicit usage units bind sourceId/id/attemptId/purpose, provider/model/version facts and amount. Known amounts have currency, billed/calculated/subscription basis, provenance and source. Operational, setup and tuning expenses remain separately projected. No wage value, subscription per-run charge, FX or economic saving is invented. Unknown/not-applicable amounts stay raw. Cost totals partition currencies and never imply an actual provider bill merely from token rates.

A cumulative usage unit can declare covers identities. Covered component rows remain raw and count once; cycles are refused and overlapping/unknown component coverage prevents complete cost. Shared units require a sourced allocation with conserved, unique viewId shares before complete view benefit. A selected goal/period view uses the declared share; an unallocated view remains unknown. Raw/global expenses deduplicate before the view; reads never add units.

A correction envelope has a new sourceId and correction.replacesSourceId/reason/source. It must replace an existing active source under the expected revision. Current projection uses corrected units once; raw envelopes and historical revisions remain retained. Source identity changes without an explicit correction conflict.

## Derived measure and claim limits

Optional evaluation metadata retains acceptedOutputIds, outputUnit, arm, scenario, asOf, quality, comparability, followUp, setup/amortization assumptions and other supplied scope. The denominator deduplicates unique final output IDs. Complete all-attempt operational cost per accepted output excludes separately identified setup/tuning; zero accepted outputs, missing numerator, unknown purpose or incomplete follow-up supplies no ratio. Estimated/calculated/billed/mixed measurement labels remain visible. Savings permissions are conservatively false: this capture slice supplies no comparison evaluator or AI judge.

Full AI qualifications remain the governing spec and accepted AI decision: actual-current baseline, frozen equal permitted input/target/check/rubric/timebox, 20 cases per applicable scenario (5 tuning/15 held out), separately retained test generation/triage/prioritization, seven-day follow-up, full adverse census, mandatory quality/no-critical-error and fresh held-out cases after tuning. Fully measured comparable positive-baseline pairs use median pair percentage reductions, distinct from ratio of cohort medians. Missing effort/follow-up/cost or quality/comparability blocks corresponding saving claims. Resource fixtures prove software behavior only; customer recovery, quality, retrieval, access, prevention, provider bills, capacity and conditional calendar milestones remain unverified owning obligations.
