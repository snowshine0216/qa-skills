# Parity recall residual follow-up — design

- **Date:** 2026-07-14
- **Status:** architecture and mandatory eligibility corrections approved by operator; the exact
  evidence-derived disposition matrix remains pending operator review; implementation not started
- **Parent plan:** `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md`
- **Evidence:** `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`,
  `docs/2026-07-13-parity-recall-fix/MISSING-SCOPE.md`, and the primary BCIN-8337 Jira/design
  artifacts under `output/qa-plan-orchestrator/BCIN-8337/context/`. The gitignored primary artifacts are
  drafting inputs only; approval requires their bounded excerpts, stable locators, and source digests in
  the committed adjudication.
- **Operator decision:** use a conscious scope-exclusion disposition (Thread-2 option B). Preserve
  the full golden and report both raw and scoped recall; exclusions never count as coverage. All
  `Sort Rows` leaves and both Library and BI Web modern-grid leaves are feature-scope eligible.

## 1. Context and observed residual

The five-item parity-recall-fix program is complete and landed. Its BCIN-8337 acceptance run improved
combined recall from 8.3% to 49.0%, with 20/96 leaves credited deterministically and 27/96 credited by
the judge. The result remains below the 0.70 target and is not certified because calibration replay
agreement is 0.75, below the 0.90 trust threshold. Duplicate rate is 0. Size is 69,717 bytes against a
60,667-byte diagnostic ceiling.

The 49 misses are not one defect:

1. About 4–6 leaves are a normal drafting gap: `object-type` has no per-axis split, so the column-axis
   capability does not receive the same mechanical expansion as `metric-data-type`.
2. The earlier handoff attributed about 40 leaves to scope boundaries or deferment, but that secondary
   estimate is not an acceptance-grade disposition. Primary design contracts explicitly require the
   pre-existing `Sort Rows` behavior as regression coverage, and the operator confirmed both Library
   and BI Web modern-grid surfaces are in scope. The remaining residual therefore requires exact,
   leaf-by-leaf adjudication; this design assumes no exclusion count.
3. The judge trust gate is independently failing. It is computed by a separate calibration replay over
   frozen snapshots, not by the live recall residual.

The gitignored output currently present in the main checkout is the older 2026-07-12 scalar-recall
bundle, not the 2026-07-13/14 bundle-version-2 artifact. The committed acceptance record and its drift
and verification documents are the baseline evidence. A future acceptance run must use a new,
timestamped run directory rather than treating the stale output as current or overwriting it.

## 2. Goals

- **G1 — Recover lever-eligible object-type coverage.** Expand the capability-matrix `object-type`
  dimension into row- and column-axis dimension ids using the existing mechanical expansion path.
- **G2 — Measure feature-scope recall without editing the golden.** Introduce an audited, exact-leaf
  scope-disposition fixture and compute scoped recall over eligible leaves.
- **G3 — Preserve benchmark honesty.** Keep raw recall over the full 96-leaf golden. Excluded leaves
  remain eligible for legitimate raw deterministic/judge coverage, but the exclusion disposition itself
  never creates credit; scoped recall filters those leaves from both numerator and denominator.
- **G4 — Resolve trust through the calibration path that owns it.** Diagnose the separate replay and
  require repeatable agreement at or above 0.90 before reporting the judge lane as trusted.
- **G5 — Remain generic.** Scope-fixture loading, validation, and score assembly are feature-agnostic.
  BCIN-8337 is the acceptance fixture, never a hard-coded branch in scorer logic.
- **G6 — Preserve existing invariants.** Goldens, calibration labels, frozen snapshots, ADR-0018
  declaration grammar, and rubric Rules 1/2/3 remain unchanged unless a later operator-approved ADR
  explicitly versions their semantics.

## 3. Non-goals

- Do not edit, trim, regenerate, or shard `goldens/BCIN-8337.xmind`.
- Do not treat an exclusion disposition as deterministic or judge coverage. If the plan independently
  covers an excluded leaf, preserve that legitimate credit in raw recall and filter it from scoped recall.
- Do not silently lower the 0.90 calibration threshold.
- Do not claim that more live deterministic credits improve calibration agreement. The current replay
  is independent of the live residual.
- Do not tune fuzzy matching to paper over `object-type` / `objects type` / `metric type` / `multi-form`
  vocabulary differences. Any future alias mechanism needs its own exact, auditable contract.
- Do not solve the 12.2-second `nvm.sh` sourcing delay in this work. Track it as a separate repository-
  health item.
- Do not retune the size formula or delete unique scenarios to meet the old byte ceiling. Size remains a
  diagnostic in this program; semantic compression is a separate follow-up.
- Do not delete merged branches or perform unrelated repository cleanup as part of §B.

## 4. Decision: scoped denominator, not scope credit

Three approaches were considered:

1. **Edit or shard the golden per feature.** This produces a direct feature-sized benchmark but violates
   the established invariant that the golden xmind is an immutable source fixture.
2. **Use explicit scope dispositions.** This leaves the golden intact, records why exact leaves are not
   eligible for the feature acceptance denominator, and keeps raw breadth visible.
3. **Keep the current mechanism and lower the target.** This is operationally simple but leaves the metric
   unable to distinguish a plan defect from a deliberately narrow feature slice.

The approved approach is 2. The important semantic distinction is:

- **Coverage** answers, “Does the plan exercise this golden behavior?”
- **Eligibility** answers, “Does this behavior belong in this feature's acceptance denominator?”

Ineligibility is not a coverage verdict. An ineligible leaf may still be legitimately covered in the raw
benchmark; it is excluded from both the scoped numerator and denominator and remains visible in the raw
per-leaf evidence.

## 5. Architecture and boundaries

The work is divided into four independently testable units and one acceptance stage.

### 5.1 Capability-axis enrichment

**Responsibility:** ensure phase 2.5 mechanically produces `object-type-rows` and
`object-type-columns` when the capability article declares both axes.

**Inputs:** the `object-type` stanza in
`knowledge/domain/capability-matrix-advanced-sort.md` and the resolver-produced spine.

**Output:** a persisted `coverage_spine.json` with two axis-specific object-type dimensions carrying the
same values, source, status, and rationale.

**Dependencies:** the existing `parseCapabilityMatrixStanzas` and `expandPerAxisDimensions` pure
functions. The expansion algorithm is already generic; the expected implementation is primarily an
article-contract correction plus tests unless red tests expose a real algorithm defect.

**Boundary:** this unit improves drafting inputs. It does not add fuzzy deterministic-credit aliases.
The scorer may still leave semantically named object-type leaves to the judge.

### 5.2 Scope policy, adjudication fixture, and validator

**Responsibility:** provide immutable, auditable eligibility decisions for a feature/golden pair.

**Location patterns:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scopes/<FEATURE>.scope-policy.json`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scopes/<FEATURE>.scope-adjudication.json`

`<FEATURE>` is replaced by the exact feature id passed to `scoreGoldenOracle`. The policy marker makes
an approved adjudication mandatory for that feature; the adjudication file is the single source of truth
for the complete leaf matrix, its evidence snapshot, and its approval state.

**Policy schema:**

```json
{
  "schema_version": 1,
  "feature_id": "BCIN-8337",
  "golden_sha256": "25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a",
  "mode": "approved-adjudication-required"
}
```

**Adjudication schema shape:**

```json
{
  "schema_version": 1,
  "feature_id": "BCIN-8337",
  "golden_sha256": "25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a",
  "decision": "scoped-denominator",
  "approval": {
    "status": "draft",
    "approved_by": null,
    "approved_on": null,
    "record": null
  },
  "sources": [
    {
      "id": "BCIN-CF-ROWS",
      "kind": "confluence-export",
      "locator": "confluence:6441893983#testing-metrics-on-rows",
      "captured_on": "2026-07-14",
      "content_sha256": "<lowercase SHA-256 of captured source bytes>",
      "excerpt": "<bounded source excerpt sufficient to verify the decision>"
    }
  ],
  "outcomes": [
    {
      "leaf": "<exact path-qualified golden leaf>",
      "outcome": "eligible",
      "reason": "<leaf-specific or shared evidence-based reason>",
      "evidence_ids": ["BCIN-CF-ROWS"]
    }
  ]
}
```

The rows above document field shape only. The committed adjudication embeds bounded source excerpts,
stable source locators, and captured-source digests so a clean checkout can review the evidence without
depending on gitignored `output/`. No BCIN-8337 exclusion set or excluded/eligible count is approved by
this revision. Counts are derived from the final approved matrix and must never be selected to make the
recall result reach a target.

Before the BCIN-8337 adjudication can be approved, it must enumerate all 96 loaded golden leaves and
record one of these outcomes for each leaf:

- `eligible` — new feature behavior, required regression coverage, negative guardrail, or otherwise in
  the operator-confirmed feature scope;
- `out-of-feature-scope` — excluded only with direct primary-source or explicit operator evidence;
- `risk-accepted-deferred` — excluded only with a dated, explicit deferral decision and evidence.

New behavior, required regressions, and negative guardrails default to `eligible`. A current plan miss,
missing platform implementation, secondary-summary estimate, or desire to reach 0.70 is not scope
evidence. The 36 `Sort Rows` leaves and both modern-grid leaves are mandatory `eligible` rows. The
operator reviews the complete adjudication file while `approval.status` is `draft`; approval changes only
the approval object, not outcomes or sources. Generic mechanism implementation may be planned in
parallel, but BCIN-8337 scoring hard-fails until the adjudication is approved.

The schema is strict:

- the policy document has exactly `schema_version`, `feature_id`, `golden_sha256`, and `mode`;
- policy `mode` must equal `approved-adjudication-required`;
- the adjudication document has exactly `schema_version`, `feature_id`, `golden_sha256`, `decision`,
  `approval`, `sources`, and `outcomes`;
- `schema_version` is the integer `1` in both documents;
- `feature_id`, `decision`, and `golden_sha256` are strings;
- `feature_id` must equal the scorer argument byte-for-byte;
- `feature_id` must match `^[A-Za-z0-9][A-Za-z0-9._-]*$`; the resolved fixture path must remain a
  direct child of the scopes directory after normalization, so feature input cannot traverse paths;
- `decision` must equal `scoped-denominator`;
- both documents' `golden_sha256` values must equal the lowercase 64-hex SHA-256 digest of the raw xmind
  bytes and each other;
- `approval` has exactly `status`, `approved_by`, `approved_on`, and `record`; `status` is `draft` or
  `approved`;
- draft approval requires the other three approval fields to be `null`; approved status requires
  non-empty `approved_by`, a real `YYYY-MM-DD` `approved_on`, and a repository-relative `record` with a
  section anchor identifying the committed approval record; the record uses
  `repo:<path>#<stable-anchor>`, must remain inside the repository, and its file must exist;
- `sources` is a non-empty array whose objects have exactly `id`, `kind`, `locator`, `captured_on`,
  `content_sha256`, and `excerpt`; ids are unique, all strings are non-empty, `captured_on` is a real
  date, `content_sha256` is lowercase 64-hex, and `excerpt` is the committed bounded evidence snapshot;
- source `kind` is `jira-export`, `confluence-export`, `committed-document`, or `operator-decision`;
  `locator` uses `jira:<ISSUE>`, `confluence:<PAGE-ID>#<stable-anchor>`, or
  `repo:<path>#<stable-anchor>`; repository paths must remain inside the repository and exist;
- `outcomes` is a non-empty array whose objects have exactly `leaf`, `outcome`, `reason`, and
  `evidence_ids`; `reason` is non-empty and `evidence_ids` is a non-empty array of unique source ids that
  all resolve;
- `leaf` is compared byte-for-byte with a unique loaded golden leaf; no trim, case folding, Unicode
  normalization, aliasing, or whitespace normalization occurs;
- the outcomes have one row for every golden leaf and no others; both sets must be exactly equal, so an
  approved all-eligible decision remains explicit and auditable;
- the loaded golden must contain a non-empty array of unique, non-empty path-qualified leaf strings;
  duplicate or empty golden keys hard-fail before fixture validation. The exact 96-leaf constraint is a
  BCIN-8337 acceptance assertion, not generic validator logic.

Allowed outcome values are:

- `eligible` — the behavior stays in the acceptance denominator;
- `out-of-feature-scope` — the feature does not own the behavior;
- `risk-accepted-deferred` — the behavior belongs to the broader capability but was explicitly reviewed
  and deferred for this acceptance.

The validator is pure after policy/adjudication/golden loading. It hard-fails when:

- the feature id or golden checksum does not match across any input;
- outcomes are missing, extra, or duplicated relative to the loaded golden;
- a source id is duplicated or an evidence id does not resolve;
- an outcome enum, source record, approval object, or date/digest/path field is invalid;
- the adjudication is malformed or has not reached `approval.status: approved`.

If no policy marker exists, the generic scorer records `scope.mode: optional-unscoped` and scoped recall
equals raw recall. If a policy marker exists, a missing adjudication, draft approval, permission error,
directory in place of a file, invalid UTF-8/JSON, or any validation error hard-fails; it never degrades to
no fixture. An approved 96-row all-eligible adjudication is valid, produces zero dispositions, and is
distinguishable from an unadjudicated feature through the policy, approval, and artifact digests. The
BCIN-8337 policy marker is a required deliverable and acceptance assertion. Dynamic, plan-authored scope
exclusions are forbidden because they would let the system optimize its own denominator.

### 5.3 Raw and scoped recall assembly

**Responsibility:** add a scoped view without breaking the existing raw bundle semantics.

The current top-level raw fields remain stable:

```text
recall.total_golden_leaves
recall.deterministic_covered
recall.judge_covered
recall.residual_count
recall.deterministic
recall.judge
recall.combined
```

Bundle version 3 adds:

```text
recall.scoped.eligible_leaves
recall.scoped.excluded_leaves
recall.scoped.deterministic_covered
recall.scoped.judge_covered
recall.scoped.residual_count
recall.scoped.deterministic
recall.scoped.judge
recall.scoped.combined
scope.fixture
scope.snapshot
scope.content_sha256
scope.policy
scope.policy_snapshot
scope.policy_sha256
scope.mode
scope.approval
scope.outcome_counts
scope.golden_sha256
scope.dispositions[]
```

Field contract:

| Field | Completed type and formula | Pending type and formula |
|---|---|---|
| `eligible_leaves` | integer, `total_golden_leaves - excluded_leaves` | same integer |
| `excluded_leaves` | integer, validated disposition count | same integer |
| `deterministic_covered` | integer, eligible deterministic-credit count | same integer |
| `judge_covered` | integer, eligible covered judge-verdict count | `null` |
| `residual_count` | integer, `eligible_leaves - deterministic_covered` | same integer |
| `deterministic` | number, `deterministic_covered / eligible_leaves` | same number |
| `judge` | number, `judge_covered / eligible_leaves` | `null` |
| `combined` | number, `(deterministic_covered + judge_covered) / eligible_leaves` | `null` |
| `scope.fixture` | repository-relative POSIX path string, or `null` when absent | same value |
| `scope.snapshot` | run-relative POSIX path string, or `null` when no fixture exists | same value |
| `scope.content_sha256` | lowercase SHA-256 of the exact scope-fixture bytes, or `null` | same value |
| `scope.policy` | repository-relative policy path string, or `null` | same value |
| `scope.policy_snapshot` | run-relative policy-snapshot path string, or `null` | same value |
| `scope.policy_sha256` | lowercase SHA-256 of exact policy bytes, or `null` | same value |
| `scope.mode` | `approved-adjudication-required` or `optional-unscoped` | same value |
| `scope.approval` | validated approval object, or `null` for optional-unscoped | same value |
| `scope.outcome_counts` | counts for all three outcome enums, or `null` for optional-unscoped | same value |
| `scope.golden_sha256` | lowercase SHA-256 of the exact golden bytes | same value |
| `scope.dispositions` | non-eligible outcomes projected as disposition objects, or `[]` | same array |

The first version continues sending the complete post-deterministic residual to the judge. Scoped recall
is assembled after verdict intersection by filtering the raw `perLeaf` union against the validated exact-
leaf disposition set. This preserves raw-run comparability: a covered out-of-scope leaf can still improve
raw recall, while the scoped view ignores it in both numerator and denominator.

For scoped recall:

```text
eligible = total golden leaves - valid disposition leaves
deterministic covered = deterministic credits whose leaves are eligible
judge covered = covered judge verdicts whose leaves are eligible
combined = (eligible deterministic covered + eligible judge covered) / eligible
```

If `eligible` is zero, scoring hard-fails rather than emitting an undefined or trivially perfect result.
If no scope policy exists, `recall.scoped` is still emitted and equals the raw values, with zero excluded
leaves and an explicit `optional-unscoped` mode. Exclusions never appear in `deterministicCredits` unless
the plan independently and legitimately covers them; the disposition itself cannot mint a credit.

#### Pending/resume identity

On the first scoring pass for a run directory, the scorer reads the policy marker. When present, it reads
and validates the approved adjudication, writes the exact policy bytes to
`eval/golden_oracle_scope_policy_snapshot.json` and the exact adjudication bytes to
`eval/golden_oracle_scope_adjudication_snapshot.json`, then writes the recall manifest. The pending
bundle and manifest record both repository-relative paths, content SHA-256 values, snapshot paths,
approval object, outcome counts, golden SHA-256, eligible count, and excluded count.

On resume, the scorer uses the manifest's recorded scope state:

- if the manifest records `scope.mode: optional-unscoped`, policy, fixture, snapshots, digests, approval,
  and outcome counts must be `null` and exclusions must be zero; resume preserves that state and does not
  consult policy/adjudication files that appeared later;
- if the manifest records `scope.mode: approved-adjudication-required`, both repository paths,
  snapshots, digests, approval, and outcome counts must be present; a missing/unreadable snapshot,
  digest mismatch, non-approved snapshot, or validation failure against the recorded golden digest
  hard-fails with a scope-snapshot drift error.

A repository fixture change affects only a new run directory. This gives pending and completed bundles
the same denominator and disposition set.

### 5.4 Three-trial calibration replay and diagnosis

**Responsibility:** determine why the separately replayed judge agrees with only 18 of 24 hand labels and
select a fix in the component that actually owns the failure.

The current architecture is preserved initially:

- calibration uses the committed frozen plan snapshots and full labeled sets;
- the replay is separate from the current plan and its deterministic residual;
- `judgeAgreement` compares exact leaf keys and retains the 0.90 threshold;
- missing verdicts remain disagreements;
- covered verdicts require non-empty evidence.

Bundle version 3 makes the three trials explicit. The replay manifest carries six requests: feature and
rule-3 calibration sets for each of trials 1–3. Output paths are unique:

```text
golden_oracle_calibration_replay_trial-<N>_feature_result.json
golden_oracle_calibration_replay_trial-<N>_rule3_result.json
```

`calibration` preserves the existing aggregate fields for consumers and adds the trial evidence:

```text
calibration.agreement = minimum trial agreement
calibration.trusted = contract_valid && every trial agreement >= 0.90
calibration.threshold = 0.90
calibration.policy_version = "three-trial-all-pass-v1"
calibration.contract_sha256
calibration.contract_valid
calibration.contract_errors[]
calibration.trials[] = { trial, agreement, trusted, result_files[], contract_sha256, verdict_counts,
trial_errors[] }
untrusted = !calibration.trusted
```

For each trial, `trusted` means only `agreement >= 0.90`. Contract validity is applied at the aggregate:
all three trial thresholds and `contract_valid` must pass for `calibration.trusted` to be true.

Pending semantics match current behavior only for absent result files: until all six files exist,
`calibration` is `null` and `untrusted` is `null`; partial trials are retained in the diagnostic sidecar
but never produce a trusted aggregate. Once a result path exists, unreadable/invalid JSON, wrong shape,
duplicate/unknown leaves, invalid verdicts, or missing evidence on a `covered` verdict is a hard
production error, not an indefinite pending state. An omitted expected leaf preserves existing semantics:
it remains a disagreement in the trial denominator, lowers agreement, and normally makes the trial
untrusted. The diagnostic sidecar records every omission explicitly.

Each trial has its own canonical contract object. It excludes trial number, output paths, and result
content, and contains:

- policy version and threshold;
- rubric version and raw-file SHA-256;
- `requests`, sorted by calibration-set key (`feature`, then `rule3`), where each request contains its
  `set_key`, `agent_name`, exact `judge_model_id`, resolved `provider_route`, exact inference-settings
  object, calibration JSON SHA-256, frozen snapshot SHA-256, and fully rendered prompt SHA-256.

Each trial computes `contract_sha256` over its contract object using canonical JSON (UTF-8, recursively
sorted object keys, array order preserved, no insignificant whitespace). Because trial-specific fields are
excluded, identical dispatch contracts produce identical digests. Aggregate
`calibration.contract_sha256` is that common digest, and `contract_valid` is true only when all three
trial digests are equal and every request supplies provider-route/settings metadata. A mismatch or missing
metadata does not suppress agreement calculation: `contract_valid` is false, `contract_errors` names the
trial/request difference, `calibration.trusted` is false, and `untrusted` is true.

The diagnostic sidecar
`eval/golden_oracle_calibration_diagnostic.json` compares raw result files before the production evidence
assertion can throw. Its normative shape is:

```text
schema_version: 1
policy_version: "three-trial-all-pass-v1"
contract_sha256: string|null
trials[]: { trial, contract_sha256, result_files[], verdict_counts, trial_errors[] }
leaves[]: { leaf, label, per_trial[], aggregate_class }
aggregate_counts: { agreement, model_variance, stable_semantic_disagreement,
                    omitted_verdict, malformed_verdict, missing_covered_evidence }
```

For each expected calibration leaf, `per_trial[]` contains exactly three rows
`{trial, status, verdict, evidence}`. `status` is one of `agreement-with-label`,
`disagreement-with-label`, `omitted-verdict`, `malformed-verdict`, or
`missing-covered-evidence`. Each trial's `verdict_counts` counts those five statuses across the 24
expected labels and therefore sums to 24. Unknown/extra result leaves are recorded in `trial_errors` and
make production scoring fail; they do not distort the 24-label count.

Cross-trial `aggregate_class` uses this deterministic precedence:

1. any trial-level unreadable/invalid JSON or wrong top-level shape -> no per-leaf aggregate; record
   `malformed-result` in that trial's `trial_errors` and hard-fail production scoring;
2. expected leaf absent in any structurally readable trial -> `omitted-verdict`;
3. duplicate leaf or verdict outside `covered|missed` in any trial -> `malformed-verdict`;
4. `covered` with empty evidence in any trial -> `missing-covered-evidence`;
5. structurally valid verdict differs across trials -> `model-variance`;
6. structurally valid verdict is stable across trials but differs from the hand label ->
   `stable-semantic-disagreement`;
7. structurally valid stable agreement -> `agreement`.

Earlier classes win; a leaf receives exactly one class. Production `scoreCalibrationReplay` continues to
throw on malformed covered evidence. The diagnostic reader records that failure without weakening the
production invariant.

When any trial has `malformed-result`, the sidecar uses `leaves: []` and `aggregate_counts: null` because
cross-trial leaf classification is not valid; it still records every readable trial summary and the
malformed trial's error. Production scoring then throws. Omitted leaves do not trigger this empty form:
they receive `omitted-verdict` entries and participate in the untrusted aggregate.

Diagnosis runs the identical replay three times under the pinned contract. It produces the per-leaf
matrix above plus a separate investigator note for any suspected harness defect; “harness defect” is not
an automatic verdict class.

The result determines a later design decision:

- **Harness defect:** fix with TDD without changing rubric or labels.
- **Model variance:** pin a judge route that can reproduce the contract or propose a versioned consensus
  policy. The score must continue recording the exact model/policy identity.
- **Rubric ambiguity:** propose rubric v4 and a new ADR. Do not edit byte-pinned v3 in place.
- **Mechanical leaf eligible for deterministic certification:** propose a hybrid trust design in a new
  ADR. Continue reporting the original judge-only agreement; do not relabel it as improved.
- **Fixture/label concern:** stop for operator review. Frozen labels are not silently changed.

This design implements the diagnostic and aggregation contract, not an as-yet-unknown calibration fix.
If all three trials pass, no fix is needed. If they do not, the acceptance result remains `untrusted` and
the mismatch matrix becomes the input to a separate operator-approved ADR/spec for exactly one selected
fix path. That follow-on is not smuggled into this implementation plan.

### 5.5 Fresh acceptance stage

**Responsibility:** prove the combined behavior once the four preceding units are green.

The acceptance run uses a new timestamped run directory and the same input-equivalence protocol as the
2026-07-13/14 run. Before scoring it positively asserts `task.drafting_mode == "exhaustive"` and verifies
the phase-4c artifact exists. It also asserts `scope.mode == "approved-adjudication-required"`, a
non-null approved `scope.approval`, and the expected BCIN-8337 policy/adjudication digests; an
`optional-unscoped` run is ineligible for the scoped >= 0.70 acceptance claim. Environment flags alone
are insufficient evidence.

The resulting committed acceptance record reports:

- raw deterministic, judge, and combined recall over 96 leaves;
- scoped deterministic, judge, and combined recall over the approved evidence-derived denominator;
- every disposition grouped by reason and evidence;
- calibration agreement from each of the three replay trials and final trust state;
- the calibration contract digest and trial-specific result paths;
- duplicate rate;
- scenario count and bytes as diagnostics;
- provisional/Figma state without fabricated evidence;
- exact scorer bundle, rubric, judge, scope-fixture, and golden checksum versions.

## 6. Data flow

```text
capability article
  -> phase 2.5 mechanical axis expansion
  -> coverage_spine.json
  -> exhaustive drafting and compression
  -> qa_plan_final.md

golden xmind ------------------------------+
  -> exact leaves                          |
  -> raw deterministic credits             |
  -> complete residual judge verdicts      |
                                             +-> raw recall
scope fixture -> validation -> exclusion set +-> scoped recall

frozen snapshots + calibration labels
  -> separate replay judge x3
  -> per-leaf disagreement matrix
  -> trust state
```

The main score and calibration replay share judge/rubric identity but do not share denominators or verdict
sets. The scoped metric does not feed calibration.

## 7. Error handling and audit rules

- Unknown or stale scope fixtures fail loudly before a score is accepted.
- Scope fixture errors never degrade to “no exclusions.”
- Judge verdicts outside the raw residual continue to be dropped, recorded, and warned about.
- Missing eligible judge verdicts continue to create a leaf-count mismatch and count as uncovered.
- Scope filtering uses exact path-qualified strings only.
- A pending/resumed score uses the captured scope snapshot; repository fixture drift never changes an
  in-flight denominator.
- Raw and scoped counts must reconcile mechanically:
  - `eligible + excluded == total`;
  - scoped covered counts never exceed their corresponding raw counts;
  - no disposition can enter the covered numerator by itself.
- Every acceptance document reports `untrusted` whenever the replay gate fails; no clean combined number
  is presented without its deterministic/judge split and trust state.
- Goldens, calibration fixtures, and byte-pinned prompt regions are protected by diff guards in the final
  verification step.

## 8. Testing strategy (TDD mandatory)

Every production change follows red-green-refactor. Tests run from the repository root.

### 8.1 Capability-axis enrichment

1. Red: the real article parser expects `object-type.axes == ["rows", "columns"]`.
2. Red: pure expansion expects `object-type-rows` and `object-type-columns`, value/source/rationale
   preservation, semicolon-safe ids, immutability, and idempotence.
3. Red: phase-2.5 integration expects both ids persisted in `coverage_spine.json`.
4. Red: downstream coverage/drafting fixture proves column-axis object-type rows cannot silently collapse
   back to one unsuffixed dimension.
5. Green: make the smallest article/implementation change needed.

### 8.2 Scope fixture and scoped recall

Pure unit tests cover:

- valid approved exact-leaf adjudication plus matching policy;
- no policy -> explicit optional-unscoped mode and raw/scoped equality;
- required policy plus missing adjudication -> hard failure;
- required policy plus draft adjudication -> hard failure;
- approved all-eligible adjudication -> audited zero dispositions and raw/scoped equality;
- safe feature-id/path containment and traversal rejection;
- wrong checksum, wrong feature, missing/extra/duplicate leaf, invalid enum, or empty reason;
- duplicate source id, unresolved/duplicate evidence id, malformed approval, unstable locator, invalid
  captured date/digest, or empty evidence excerpt;
- generic non-empty/unique golden validation without a hard-coded leaf count;
- zero eligible leaves;
- a covered excluded leaf affects raw recall but not scoped recall;
- an uncovered excluded leaf does not penalize scoped recall;
- deterministic and judge covered counts are filtered independently;
- no disposition-created credit;
- input arrays/records are not mutated.

I/O and wiring tests cover:

- policy and adjudication loading by generic feature id;
- BCIN-8337 integration assertion that the required-policy marker exists and an optional-unscoped result
  cannot satisfy scoped acceptance;
- bundle-version-3 serialization;
- backward compatibility of existing raw fields;
- manifest/result resume behavior;
- policy/adjudication snapshot capture, both content digests, repository drift during pending state,
  missing snapshot, and corrupted snapshot hard-fails;
- score reconciliation plus exact policy, approval, outcome-count, fixture, and checksum audit fields.

### 8.3 Calibration diagnosis

- Existing synthetic agreement, negative-control, omission, and evidence tests remain green.
- Add a deterministic comparison utility test that produces the three-run per-leaf classification matrix.
- Test all classification precedence cases, trial-specific filenames, partial-result pending behavior,
  contract-digest equality, missing provider/settings metadata, minimum-agreement aggregation, and the
  all-three-pass trust rule.
- Any harness fix receives a failing regression test using committed-format temporary fixtures before code.
- No test is allowed to pass by lowering the threshold or changing expected hand labels.
- A BCIN-8337 adjudication/fixture consistency test loads the pinned golden, proves all 96 leaves have
  exactly one reviewed outcome, asserts every committed disposition equals a reviewed non-eligible row,
  and asserts no `Sort Rows`, Library modern-grid, or BI Web modern-grid leaf is dispositioned. The
  generic validator remains unaware of golden indices and the 96-leaf count.

### 8.4 Verification gates

- Targeted Vitest suites for phase 2.5, spine expansion, golden-oracle deterministic credit, recall assembly,
  scope validation, calibration replay, and wiring.
- `npm test` from the repository root.
- Corresponding Bash tests, including `npm run test:bash` / direct test scripts required by the repository.
- Diff guard proving no changes under golden xmind, calibration JSON, frozen snapshot, or byte-pinned prompt
  regions unless a separately approved ADR explicitly authorizes them.

## 9. Acceptance criteria

1. A fresh BCIN-8337 phase-2.5 run persists `object-type-rows` and `object-type-columns`, with values and
   provenance preserved and no unsuffixed duplicate.
2. The reviewed adjudication artifact covers the exact 96-leaf golden once, keeps all `Sort Rows` and
   both modern-grid surfaces eligible, embeds stable source locators and evidence excerpts, records an
   approved state, has a matching required-policy marker, and produces no unknown, duplicate, or
   unjustified disposition.
3. Bundle version 3 preserves raw split recall and adds a mechanically reconcilable scoped split.
4. Dispositions never create coverage. Legitimate raw coverage of excluded leaves is preserved, scoped
   numerator/denominator calculations filter those leaves, and every disposition remains auditable.
5. Scoped combined recall is >= 0.70 on the approved evidence-derived eligible denominator. Raw recall
   is still reported, regardless of whether it reaches 0.70. The denominator is never revised in
   response to the score.
6. Calibration replay reaches >= 0.90 in each of three identical-contract trials before the judge lane is
   called trusted. Otherwise the result is shipped honestly as `untrusted` with the mismatch matrix
   attached and any fix deferred to a new operator-approved ADR/spec.
7. Duplicate rate remains below 5%.
8. Size is reported as a diagnostic. No unique coverage is removed solely to reach 60,667 bytes.
9. No golden, calibration-label, frozen-snapshot, ADR-0018 grammar, or rubric Rule 1/2/3 drift occurs.
10. Targeted tests, full Vitest, and Bash gates pass from the repository root, with any `nvm.sh` environment
    timeout clearly separated from product regressions.
11. A new dated acceptance document records raw/scoped/trust/duplicate/size results and updates the residual
    status in `TODOS.md` and `HANDOFF.md`.

## 10. Delivery decomposition

The implementation plan should split this design into reviewable items:

1. **Scope adjudication gate** — generate the 96-row adjudication file from the pinned golden, embed the
   committed source records, cite evidence ids for every row, enforce the mandatory eligible rows, and
   obtain operator approval in the artifact's approval object.
2. **Object-type per-axis enrichment** — article contract, red tests, phase-2.5 persistence proof.
3. **Scope policy and validation** — red tests, generic policy/adjudication loader, exact-leaf/checksum/
   evidence/approval validation, BCIN-8337 required-policy marker, and projection of dispositions only
   from item 1's approved non-eligible outcomes.
4. **Bundle v3 scoped recall** — pure assembly, raw compatibility, wiring and audit fields.
5. **Three-trial calibration contract and diagnostic** — unique requests/results, contract fingerprint,
   aggregation, and mismatch matrix. No unknown fix is included.
6. **Fresh acceptance and close-out** — one timestamped run, verification, committed evidence, residual
   documentation.

Items 2–5 are fully plan-able from this design, but item 3 cannot create the feature fixture until item 1
is approved. Item 5 ends with evidence: if calibration still fails, a new design cycle chooses the
remedy. Item 6 records either a trusted result or an honest `untrusted` residual and does not invent a
fix.

## 11. Appendix A — approved eligibility corrections and adjudication gate

Golden indices are one-based positions returned by `loadGoldenLeaves('BCIN-8337')` for the xmind whose
raw-byte SHA-256 is
`25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a`. They are an audit shorthand only:
the eventual committed adjudication stores full path-qualified strings and validation matches those
strings exactly.

The following eligibility decisions are approved and cannot appear in the BCIN-8337 disposition fixture:

| Golden indices | Count | Required outcome | Reason | Evidence |
|---|---:|---|---|---|
| 3–38 (`Sort Rows > ...`) | 36 | `eligible` | The primary testing contract requires the existing metrics-on-rows layout to remain unchanged and explicitly asserts its flat dropdown. Required regression coverage belongs in acceptance scope. | Required source ids: `BCIN-CF-ROWS`, `OP-2026-07-14-SCOPE` |
| 89 (`Platform > library > modern grid`) | 1 | `eligible` | Library modern grid is a feature delivery/guardrail surface. | Required source ids: `BCIN-JIRA-SURFACES`, `OP-2026-07-14-SCOPE` |
| 91 (`Platform > bi web > modern grid`) | 1 | `eligible` | The operator explicitly confirmed both modern-grid surfaces are in scope. | Required source id: `OP-2026-07-14-SCOPE` |

Those source ids must be embedded in the committed adjudication before it can become approved:

- `BCIN-CF-ROWS` captures the primary Confluence testing-table row plus source page locator and raw
  export digest;
- `BCIN-JIRA-SURFACES` captures the Jira summary/delivery-surface evidence plus issue locator and raw
  export digest;
- `OP-2026-07-14-SCOPE` captures the operator decision in this committed spec/approval record.

All other leaves remain `eligible` by default until the complete adjudication matrix proves a specific
non-eligible outcome with the evidence rules in §5.2. In particular, the previously proposed indices
`41,51,77–81,93–96` are unresolved candidates, not approved exclusions. The matrix must show all 96
exact leaf strings, outcome, reason, and evidence; its non-eligible subset is then reviewed as a single
operator approval surface.

No exclusion count is currently locked. Once the matrix is approved, any later eligibility change
changes the scope-fixture digest, requires a new dated operator decision, and starts a new run directory.

## 12. Follow-ups outside this design

- Diagnose the machine-local `nvm.sh` sourcing latency and decide whether skill launchers can safely avoid
  repeated initialization when the active Node version already satisfies `.nvmrc`.
- Profile semantic compression only after trusted scoped recall exists; either recover the size ceiling
  without recall loss or formally retain size as diagnostic-only.
- Delete the merged `autodev/parity-recall-fix-feature` branches after confirming no active session needs
  them.
