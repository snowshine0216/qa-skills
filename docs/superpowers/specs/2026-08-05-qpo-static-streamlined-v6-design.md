# QPO Static Streamlined v6 Experiment Design

**Status:** Independently reviewed and approved; awaiting operator review

## Purpose

Test whether `qa-plan-orchestrator` can replace its dynamic synthesis router and several duplicated authoring phases with a fixed, streamlined workflow while retaining the information-bearing responsibilities identified by the v5 ablation.

The experiment begins with four fixed synthesis calls. Four calls are the first profile, not a permanent ceiling. If a complete cohort fails the quality target, the experiment advances to a separately pinned five-call profile and, if necessary, a six-call profile. No individual run decides its own route.

## Evidence carried forward from v5

- Candidate: `BCIN-8194`.
- Frozen source SHA-256: `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`.
- Preserve all six intake families unchanged: Jira, Confluence, GitHub/PR, Figma, wiki retrieval, and XF retrieval.
- Use the v4 control's 53 priority-marked scenarios as the candidate semantic reference.
- Keep official results `unscored` until those obligations are human-approved.
- Compare against control, template-only, v4 dynamic, and the v5 three-repeat cohort.
- Keep every run inspectable at `http://127.0.0.1:4317/` with source/profile/template digests, calls, tokens, elapsed time, artifacts, validation gates, and semantic comparison.

The implementation imports the three v4 plan bytes into committed fixtures under `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/fixtures/baselines/`, freezes all comparison identities in a committed `baselines.json`, and refuses a digest mismatch. The current absolute output paths are import sources only; no v6 run or CI check depends on them after fixture creation.

| Baseline | Artifact | SHA-256 |
|---|---|---|
| v4 control plan | `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/fixtures/baselines/v4-control.md` | `82c757119b50e799c72cefdcf427ee7ffd6d675ebd55808558acecc082352714` |
| v4 template-only plan | `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/fixtures/baselines/v4-template-only.md` | `50c96773fcffcd8e82803898a030c2945d9e914211d4b4300edd266a5f535aed` |
| v4 dynamic plan | `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/fixtures/baselines/v4-dynamic.md` | `c65049c766a910540460cf9e94606d2b1fe03db93d46c8a7e08a855f961c8b1d` |
| v5 cohort summary | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/cohort-summary.json` | `9d0546818ae1acf5d52136585864463d6d641a9189a31b63b5bf8238f42229a0` |
| v5 final report | `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md` | `fe5beafaad9e8c4c6cd8d448095cf3bd4cf1622d13e2e4f32e1cccf779717a5c` |

## Design options

### A. Fixed four-call workflow only

Run spine, combined ledger/draft, unified audit, and refactor every time. This is simple, but a permanent four-call ceiling would turn an experimental starting point into an unsupported product constraint.

### B. Static profile ladder — chosen

Define immutable four-, five-, and six-call profiles. Run a pilot and three-repeat cohort for one profile before deciding whether to advance to the next. The profile decision happens between cohorts through deterministic aggregate gates, never inside a run.

This preserves causal attribution: every run in a cohort has the same call graph, while the experiment can spend another call when the measured failure shows that two responsibilities were combined too aggressively.

### C. Restore dynamic routing with a larger budget

Let each run choose review, split, or retry calls. This could save calls on easy features, but it recreates the v5 router, makes repeat costs incomparable, and obscures whether quality came from the workflow or from stochastic route selection.

## Chosen architecture

### Shared static responsibilities

Every profile preserves these responsibilities:

1. Frozen six-family intake and identity validation.
2. An authoritative coverage spine.
3. A structured coverage ledger with per-value and declared-interaction accounting.
4. Canonical ten-layer drafting through the boilerplate and deterministic gate; no separate LLM canonical-grouping phase.
5. XF retrieval and explicit XF disposition.
6. Review of semantic coverage, checkpoint readiness, and final-plan quality.
7. One final refactor that applies the complete audit package.
8. A human checkpoint before publish/sign-off.
9. Deterministic finalization, trace closure, scoring, completeness, and dashboard reporting.

### Profile S4 — initial four-call workflow

| Order | Fixed call | Inputs | Outputs |
|---:|---|---|---|
| 1 | Coverage spine | Six-family snapshot, feature decision, capability evidence | `coverage_spine.json`, readable projection |
| 2 | Coverage package | Spine, source snapshot, coverage boilerplate, matrix registry | `coverage_ledger.json`, readable ledger, `qa_plan_draft.md` |
| 3 | Unified audit | Ledger, draft, XF reservoir, deterministic validation, checkpoint and quality rubrics | `unified_audit.json`, `unified_audit.md` |
| 4 | Final refactor | Draft plus complete audit package | `qa_plan_final_candidate.md` |

S4 deliberately combines ledger construction with drafting and combines XF, checkpoint, and quality review. It tests the smallest static workflow consistent with the v5 responsibility recommendations.

### Profile S5 — five-call separation

Run only after S4 fails its cohort exit gate.

| Order | Fixed call | Difference from S4 |
|---:|---|---|
| 1 | Coverage spine | Unchanged |
| 2 | Coverage ledger | Produces the authoritative ledger without drafting |
| 3 | Canonical draft | Consumes the completed ledger and boilerplate |
| 4 | Unified audit | Unchanged |
| 5 | Final refactor | Unchanged |

S5 tests whether S4 lost information because one call had to construct the coordinate ledger and write executable scenarios simultaneously.

### Profile S6 — six-call review separation

Run only after S5 fails its cohort exit gate.

| Order | Fixed call | Difference from S5 |
|---:|---|---|
| 1 | Coverage spine | Unchanged |
| 2 | Coverage ledger | Unchanged |
| 3 | Canonical draft | Unchanged |
| 4 | Coverage and XF audit | Checks spine/ledger/scenario retention, matrix expansion, source traceability, and XF dispositions |
| 5 | Checkpoint and quality audit | Checks release evidence, owners, waivers, journey synthesis, executability, layering, and deterministic findings |
| 6 | Final refactor | Consumes both audit documents in one rewrite |

S6 tests whether the unified audit was overloaded. There is no automatic S7. If S6 still fails, the experiment stops with an error analysis and a new operator design decision.

## Static profile contract

Each run is prepared with an immutable `profile.json` conforming to this normative field contract:

| Field | Type and constraint |
|---|---|
| `profile_schema_version` | integer, exactly `1` |
| `profile_id` | enum `static-s4 | static-s5 | static-s6` |
| `profile_revision` | positive integer |
| `cohort_generation` | positive integer |
| `call_sequence` | exact array from the profile definitions below |
| `call_budget` | integer equal to `call_sequence.length` |
| `source_snapshot_sha256` | exactly `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0` |
| `template_sha256` | exactly `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2` |
| `prompt_bundle_sha256` | lowercase 64-hex digest computed from canonical concatenation of every profile prompt in call order |
| `matrix_registry_version` | integer, exactly `1` |
| `matrix_registry_sha256` | lowercase 64-hex digest of the committed registry bytes |
| `profile_sha256` | lowercase 64-hex digest of the canonical profile excluding this field |

Implementation computes the prompt and registry values from completed committed bytes before the first pilot and freezes them in the profile fixture. Advancing a run executes the next unfinished entry in `call_sequence`; it never calculates a next action from generated content. A missing or extra call, reordered call, profile mutation, or output written by the wrong stage fails verification.

Revision identity follows one state table:

| Change before rerun | `profile_revision` | `cohort_generation` |
|---|---:|---:|
| No profile-bound or harness bytes changed; rerun after transport/runtime failure | unchanged | increment |
| Prompt, template, registry, schema, profile definition, validator, or harness implementation changed | increment | reset to 1 |
| Start another unchanged pilot/cohort for replication | unchanged | increment |

The run also records the repository git SHA. A byte-affecting fix can never masquerade as another generation of the old profile, while a pure transport retry does not claim a new workflow design.

The three complete profile definitions are:

```json
{
  "static-s4": ["coverage_spine", "coverage_package", "unified_audit", "final_refactor"],
  "static-s5": ["coverage_spine", "coverage_ledger", "canonical_draft", "unified_audit", "final_refactor"],
  "static-s6": ["coverage_spine", "coverage_ledger", "canonical_draft", "coverage_xf_audit", "checkpoint_quality_audit", "final_refactor"]
}
```

Every call manifest uses `call_manifest_schema_version: 1` and contains `profile_id`, `profile_revision`, `cohort_generation`, `profile_sha256`, `trial_id`, `sequence_index`, `responsibility`, exact input paths with SHA-256 values, exact output paths, and usage-sidecar paths. Each output schema repeats the same profile/trial/sequence identity. The harness rejects an output whose embedded identity or producing stage differs from its manifest.

### Normative stage outputs

| Profile call | Mandatory outputs |
|---|---|
| S4/S5/S6 `coverage_spine` | `coverage_spine.json`, `coverage_spine.md` |
| S4 `coverage_package` | `coverage_ledger.json`, `coverage_ledger.md`, `matrix_coverage.json`, `qa_plan_draft.md` |
| S5/S6 `coverage_ledger` | `coverage_ledger.json`, `coverage_ledger.md`, `matrix_coverage.json` |
| S5/S6 `canonical_draft` | `qa_plan_draft.md`, `draft_validation.json` |
| S4/S5 `unified_audit` | `audit_package.json`, `audit_package.md`, `checkpoint_review.json` |
| S6 `coverage_xf_audit` | `coverage_xf_audit.json`, `coverage_xf_audit.md` containing the mandatory `coverage` and `xf` responsibility objects |
| S6 `checkpoint_quality_audit` | `checkpoint_quality_audit.json`, `checkpoint_quality_audit.md`, `checkpoint_review.json` containing the mandatory `checkpoint` and `quality` responsibility objects |
| Every profile `final_refactor` | `qa_plan_final_candidate.md`, `finding_resolutions.json`, `final_validation.json` |

All LLM calls also produce their prompt, output receipt, and exact-or-estimated usage sidecar. S4/S5's `audit_package.json` contains all four responsibility objects; S6's two audit JSON files form one package and must contain each object exactly once.

## Coverage mechanics retained and strengthened

### Coverage spine

The spine remains the authoritative inventory of surfaces, routes, content types, modes, states, versions, deployment families, locale boundaries, privileges, and declared interactions. Unsupported coordinates require positive source evidence; silence is not an N/A decision.

### Structured coverage ledger

The ledger records, for every spine coordinate:

- disposition: `covered`, `not_applicable`, `deferred`, or `blocked`;
- source references and risk IDs;
- scenario IDs that cover it;
- declared interactions and boundary values;
- execution route and observable oracle;
- owner/evidence requirement for non-browser gates.

P0/P1 coordinates cannot be deferred. `not_applicable` requires positive source evidence. `blocked` and `deferred` are intermediate dispositions only: the final-candidate gate rejects every remaining `blocked` row and every unapproved `deferred` row. Benchmark runs carry no operator risk approvals, so all final benchmark coordinates must be either `covered` or evidence-backed `not_applicable`. Deterministic validation rejects uncovered coordinates, unreferenced risks, and ledger scenarios absent from the draft.

### Deterministic matrix registry

The v6 experiment commits `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/config/matrix-registry-v1.json` and binds its SHA-256 into every profile. It contains exactly these required inventory rows:

| Registry ID | Required axes | Authoritative frozen sources |
|---|---|---|
| `model-state-transition` | action, from-state, to-state, obsolete-state cleanup | Jira acceptance criteria and GitHub/PR diffs |
| `deployment-family` | family, identity, routing, configuration, data, delivery, reopen | Confluence design and reviewed wiki capability evidence |
| `history-list-compatibility` | surface, content, notification, serialization, privilege, version | Confluence design, reviewed wiki, and GitHub/PR diffs |
| `exact-version-boundary` | immediately-below, at-boundary, supported-above | Confluence design and reviewed wiki |
| `locale-ui-state` | surface, shipped locale, fallback locale, create/edit/list/detail/filter/disabled/error state | changed locale resources in GitHub/PR, Figma, and Confluence |
| `biweb-saved-variant` | notification on/off, save, execute, open-result | Jira, Confluence, and GitHub/PR diffs |
| `empty-list-lifecycle` | empty-before, create, re-render, persisted-after | Jira, Figma, and GitHub/PR diffs |
| `documentation-reconciliation` | documented surface, Snapshot outcome, notification outcome | Jira documentation requirements and Confluence design |
| `owner-bound-release-gate` | security, recovery, scalability, compliance, accessibility; owner, evidence, terminal status | XF reservoir and reviewed wiki release-governance evidence |

Each registry row declares exact `required_values`, `required_tuples` when combinations are source-declared, an `expansion_mode`, allowed source families, and `source_gap_is_blocking: true`. The committed registry is authored from the frozen evidence before pilot execution and reviewed as an experiment fixture; runtime never asks an LLM to decide the inventory.

Expansion is mechanical:

- `model-state-transition`, `history-list-compatibility`, and `documentation-reconciliation` use `declared_tuples`: every committed source-anchored tuple becomes one ledger coordinate, with no invented Cartesian product.
- `deployment-family` uses `cartesian`: each of `VMWare internal testing/container`, `MEP OnPrem`, `MCE VM`, `MCE container`, `CMC container`, and `MCG FedRAMP container` × `identity`, `routing`, `configuration`, `data`, `delivery`, and `reopen` becomes a coordinate.
- `exact-version-boundary` uses `paired_boundary`: every committed boundary produces `immediately-below`, `at-boundary`, and `supported-above` coordinates; the registry includes the evidenced History List `11.3.4` boundary.
- `locale-ui-state` is the union of two products. Normal locale coverage is every changed-client surface × every shipped locale enumerated in the committed changed-resource manifests × `create`, `edit`, `list`, `detail`, `filter`, `disabled`, and `error`. Fallback coverage is every changed-client surface × every committed `{ from_locale, fallback_locale }` pair × the same seven UI states. The registry must contain the exact fallback pairs and source anchors; `fallback` is not misrepresented as a UI state.
- `biweb-saved-variant` uses `cartesian`: notification `on | off` × `save | execute | open-result` becomes a coordinate.
- `empty-list-lifecycle` uses `ordered_sequence`: `empty-before → create → re-render → persisted-after` is one required ordered campaign.
- `owner-bound-release-gate` uses `cartesian`: `security | recovery | scalability | compliance | accessibility` × `owner | evidence | terminal-status` becomes a coordinate.

During preparation, a deterministic inventory projection writes all expanded coordinates and exact source anchors to `matrix_inventory.json`. Completeness means the expanded coordinate set is byte-for-byte equal to the registry projection, not merely that each axis is non-empty. Any required value without a source anchor records `source_gap`; any missing product/tuple records `matrix_coordinate_missing`. Both are quality failures. The synthesis calls may read the registry and frozen sources but cannot read the control plan, semantic mappings, or golden candidate.

The registry supplies explicit expansion rules for the recurring v5 omissions:

- exact internal model-state actions and obsolete-state cleanup;
- deployment-family execution matrix;
- History List surface/content/notification/serialization matrix;
- exact version boundaries, including the evidenced 11.3.4 boundary;
- complete shipped-locale and UI-state inventory;
- BI Web saved-variant execution and result opening;
- empty-list creation/re-render behavior;
- product-documentation reconciliation;
- owner-bound security, recovery, scalability, compliance, and accessibility release gates.

The registry defines required coordinate shapes, not expected product outcomes. Outcomes still come from the frozen evidence; unsupported values become explicit blocked or N/A ledger rows rather than invented scenarios.

### Canonical grouping

The ten canonical layers and Journey Synthesis Table are emitted directly from the boilerplate. A deterministic validator owns exact headings, source tokens, scenario-title chains, Unicode arrows, and placeholder rejection. No LLM call exists solely to regroup headings.

### Audit and refactor

Audits are report-only and cannot edit drafts. Every audit output conforms to `audit_package_schema_version: 1` and contains four mandatory responsibility objects: `coverage`, `xf`, `checkpoint`, and `quality`. Each object has a terminal `pass | blocking` status and a findings array. S6 stores the same four objects across two files rather than changing their shape. A missing responsibility object is a contract failure.

Every finding has a stable ID, severity, source/ledger references, requested change, and one or more machine-executable closure checks chosen from `scenario_exists`, `ledger_binding_exists`, `source_ref_exists`, `matrix_row_covered`, `journey_chain_exists`, and `text_contains`. The final refactor is edit-only and emits `finding_resolutions.json`, mapping every finding ID to final-plan sections and scenario IDs. A deterministic post-refactor validator executes the closure checks against the final candidate; disputed, missing, or failed resolutions remain blocking. Semantic quality is independently measured by the blind comparison protocol below, so refactor prose can never self-certify semantic closure.

The refactor is fixed rather than conditional because v5 required it in all three repeats. A clean draft is still audited and rewritten only where the audit requests a change; the call remains present for cohort comparability.

### Human checkpoint and finalization

The human checkpoint remains outside the synthesis-call count. Each run's audit emits `checkpoint_review.json` containing evidence completeness, risk/waiver ownership, residual blockers, and publish-readiness findings. Benchmark finalization records `publish_authorization: "not_requested_benchmark"`; this permits dry-run scoring and cohort escalation but always blocks external publication and notification. A future production migration requires a separate, operator-signed `checkpoint_approval.json` for each run. Generated release-governance prose cannot create that approval.

Deterministic benchmark finalization binds digests, validates the final candidate against the spine and ledger, writes comparison and cost reports, and closes trace stages with `publish_authorization: "not_requested_benchmark"`. It never publishes or notifies. A future production finalizer may publish only after a valid per-run checkpoint approval and explicit publish enablement.

## Experiment lifecycle

For each profile:

1. Run one pilot against the frozen BCIN-8194 snapshot.
2. The pilot gates only profile/source/template/prompt/registry identity, required artifact schemas, exact call order, mandatory file presence, zero unmeasured completed calls, and dashboard trace completeness. The pilot's structural, coverage, matrix, audit-closure, score, and semantic results are diagnostic only and cannot block repeats or trigger a profile revision.
3. Run three repeat trials with identical source, template, registry, and profile digests.
4. Blindly compare every final plan to all 53 reference scenarios.
5. Aggregate median and range without averaging away any failed run.
6. Stop when the cohort exit gate passes; otherwise advance to the next fixed profile.

If a pilot contract gate fails, diagnose the cause, apply the revision identity table, mint a fresh pilot ID, and rerun the pilot. A weak semantic pilot alone never changes the implementation and never prevents the three repeats. The harness may automatically prepare the next profile only after a complete valid cohort fails the quality gate because the escalation ladder and thresholds are predeclared here. It may not change a profile during a run or skip directly from S4 to S6.

### Deterministic profile transition table

All detected failure classes are retained; none is discarded in favor of a single “dominant” label. Transition precedence is `contract_or_harness` first, `reference_uncertainty` second, then quality failures.

| Current state | Condition | Next state |
|---|---|---|
| Any pilot/cohort | Any identity, schema, trace, telemetry, call-order, or deterministic-contract failure | Halt; apply the revision identity table, then start a new pilot/cohort generation |
| Any valid cohort | Evaluator agreement below 80% or reference artifact mismatch | Halt for human reference adjudication; do not add calls |
| Valid S4 cohort | Every quality gate passes | Stop; select S4 |
| Valid S4 cohort | Any quality gate fails | Prepare S5 pilot |
| Valid S5 cohort | Every quality gate passes | Stop; select S5 |
| Valid S5 cohort | Any quality gate fails | Prepare S6 pilot |
| Valid S6 cohort | Every quality gate passes | Stop; select S6 |
| Valid S6 cohort | Any quality gate fails | Stop with error analysis; no automatic S7 |

There are no in-trial LLM retries. A transport failure, timeout, malformed output, or missing receipt invalidates that trial and therefore its cohort generation. The failed cohort remains preserved; after the cause is fixed, the revision identity table determines whether only the cohort generation changes or the profile revision also changes, and all reruns use new trial IDs. Logical and physical call counts are therefore identical for every valid trial.

## Exit gates

### Blocking quality gate

A profile passes only when all conditions hold:

- three of three repeat runs pass profile/source/template identity verification;
- every run executes exactly its profile call sequence with zero unmeasured completed calls;
- median conservative weighted semantic retention is at least 85%;
- every run has at most two unretained reference scenarios (`missing + skipped`);
- every final plan has zero structural, source-family, lens, journey, spine, ledger, matrix, or unresolved-audit violations;
- scenario-count range across repeats is at most 10;
- P0-count range across repeats is at most 4;
- median analyst comprehensiveness score is at least 90/100.

### Blind semantic comparison protocol

Two independent evaluators receive only the candidate plan and the 53 reference scenarios in randomized order, with arm/profile names removed. Each emits exactly one `full | partial | missing | skipped` verdict per reference ID. Comparison calls are evaluation overhead, not synthesis calls; their time and tokens are instrumented separately and never included in the profile's generation-call count.

Both evaluators use committed `semantic-evaluator-prompt-v1.md` and `semantic-evaluator-rubric-v1.md`. The cohort manifest binds their SHA-256 values plus `evaluation_bundle_sha256`; every evaluator receipt records those digests, randomized-order seed, `agent_name: qa-plan-comparator`, declared model ID, and reasoning effort. The two calls run in independent contexts with different recorded order seeds but identical candidate/reference bytes and evaluation bundle. A missing model declaration or digest mismatch is a comparison-contract failure.

The rubric defines verdicts as follows:

- `full`: the candidate contains executable coverage for the same obligation, including its applicable setup, action or transition, observable oracle, and named boundary/route dimensions;
- `partial`: the candidate exercises the same core behavior but omits or weakens at least one applicable setup, action, oracle, or boundary/route dimension;
- `missing`: the candidate has no executable scenario for the obligation, or only mentions its topic without the required action and oracle;
- `skipped`: the reference is explicitly non-executable or exclusion metadata and the candidate records the same evidence-backed exclusion. Cost, difficulty, or absent candidate detail never justifies `skipped`.

The conservative join is deterministic:

- `full` only when both evaluators say `full`;
- `partial` when neither says `missing` or `skipped` and at least one says `partial`;
- `skipped` only when both say `skipped`;
- every other disagreement becomes `missing`.

Exact agreement is matching verdicts divided by 53 and must be at least 80%. Below that threshold, write `semantic_adjudication_required.json` with both rows and halt for human adjudication. Primary retention is `(full + 0.5 × partial) / 53`; both `missing` and `skipped` contribute zero, so skipping cannot inflate the score. The legacy non-skipped-denominator metric is reported only for comparison with v4/v5 and is never a v6 gate.

### Analyst score rubric v1

Each repeat receives a deterministic 100-point analyst score:

| Component | Points | Calculation |
|---|---:|---|
| Conservative semantic retention | 50 | `50 × conservative_retention` |
| Canonical breadth | 20 | 2 points for each of the ten required populated canonical layers |
| Source traceability | 15 | 2.5 points for each of the six intake families with a valid audit disposition and source binding |
| Quality and auditability | 15 | final contract 5; spine/ledger/final binding 4; audit closure 3; Journey Synthesis contract 2; complete token/trace receipts 1 |

The scorer uses these predicates:

- A canonical layer is populated only when its exact heading occurs once and its bounded section contains at least one priority-marked scenario. Decorative prose or an empty heading earns zero.
- A source family earns 2.5 points only when the Source Traceability Audit has exactly one row for that family and the row is either `applied` with at least one existing frozen artifact plus a ledger/scenario binding, or `not_applicable` with an existing positive-evidence artifact and reason. `missing`, `dismissed`, duplicate, or path-invalid rows earn zero.
- Final-contract points require zero exact-title, Pre-Requisites, priority, canonical-heading, source-token, placeholder, matrix, and final-disposition violations.
- Spine/ledger/final binding points require every final scenario ID to resolve to ledger coordinates and every final covered coordinate to resolve back to at least one scenario.
- Audit-closure points require all four responsibility objects and every finding's closure checks to pass against final bytes.
- Journey points require the exact six-column header, verbatim scenario-title nodes, resolvable scenario IDs, and Unicode arrows.
- Receipt points require every reserved generation and evaluation call to have an output receipt, token source, and trace-close event.

The profile score is the median of its three repeat scores. Official golden status remains `unscored`; this versioned analyst rubric is an experiment gate only.

### Efficiency reporting

Time, tokens, and calls are measured and compared, but are not a hard quality ceiling. Report:

- wall-time median and range;
- exact or estimated input/output/total tokens with zero never substituted for missing usage;
- calls by responsibility;
- quality gained per additional call relative to S4, v5, and control.

The ladder stops at the first passing profile, so the selected result is automatically the lowest-call profile proven to pass. Later profiles are not run merely to optimize tokens or time.

### Escalation classification

The cohort report assigns every failed gate to one or more diagnostic classes:

- `coverage_construction`: missing coordinates, matrices, risks, or unstable scenario/priority totals;
- `audit_capacity`: audits fail to identify or resolve remaining semantic/checkpoint/quality gaps;
- `contract_or_harness`: digest, telemetry, serialization, trace, or deterministic verification failure;
- `reference_uncertainty`: evaluator agreement below 80% or a pinned reference mismatch.

The transition table, not the diagnostic class, chooses the next profile. This makes `audit_capacity` at S4 and `coverage_construction` at S5 unambiguous: a valid failing S4 cohort advances to S5, and a valid failing S5 cohort advances to S6.

## Dashboard and artifacts

Register `qa-plan-orchestrator-static-streamlined-v6` with a profile-aware static pipeline. The dashboard must show:

- experiment, feature, profile, trial, source/template/profile/registry digests;
- the fixed ordered call sequence and actual calls used;
- stage input/output artifacts and usage sidecars;
- validation and audit findings, including findings later cleared;
- completeness, semantic comparison, scenario/priority totals, tokens, and elapsed time;
- cohort gate and escalation classification.

The registry may contain the superset of S4/S5/S6 stages, but a run reserves only the stages in its pinned profile. An absent stage is `not_reserved`, never dynamically skipped.

## Error handling

- Reject profile mutation, identity drift, duplicate trial IDs, reordered calls, extra calls, missing outputs, and unmeasured completed calls.
- Preserve failed outputs and receipts under their original trial and cohort generation. Never retry an LLM call inside that trial.
- A corrected rerun applies the revision identity table and uses fresh trial IDs; duplicate IDs remain invalid within and across generations.
- Never advance a profile because one stochastic run is weak; use the complete three-repeat cohort.
- Never hide a failed repeat in a median.
- Stop after S6 failure and produce error analysis instead of inventing another profile.

## Evaluation outputs

Each run writes `profile.json`, `profile.sha256`, source/template/registry snapshots, call manifests, prompts, outputs, usage sidecars, spine, ledger, draft, audit package, final candidate, deterministic validation, blind comparison, `trace.jsonl`, `cost_events.jsonl`, and `run_report.json`.

Each cohort writes `cohort_summary.json`, `cohort_report.md`, missing/partial scenario clusters, score calculation, efficiency comparison, exit-gate verdict, and next-profile decision. The existing error-analysis dashboard is the human review surface; no separate custom viewer is required for this benchmark.

## Production boundary

V6 is an experiment-only harness. It does not remove production QPO phases, change the production canonical template, alter source retrieval, publish plans, or send notifications. Production promotion requires a passing profile, human approval of the BCIN-8194 golden obligations, and a separate migration plan.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Call budget | Profile ladder starts at four and may advance to five or six | Permanent four-call ceiling | Low; profiles are data |
| Runtime routing | Fixed call sequence pinned before each run | Content-driven `nextAction` router | Medium; reintroduces routing state and weakens attribution |
| S4 fusion | Combine ledger with draft and combine all audits | Keep every responsibility separate | Low; S5/S6 are predeclared reversals |
| Escalation unit | Whole three-repeat cohort | Per-run escalation | Low; cohort gate is isolated from execution |
| Spine | Retain as authoritative inventory | Replace with boilerplate lenses | High; v5 showed recurring matrix omissions |
| Ledger | Structured ledger, fused with drafting only in S4 | Free-form coverage brief | Medium; ledger is the binding between spine and scenarios |
| Canonical grouping | Boilerplate plus deterministic validator | Separate top-category agent | Low; regrouping is mechanical |
| Review | Fixed report-only audit followed by edit-only refactor | Conditional review/refactor | Medium; v5 used repair in every repeat |
| Human checkpoint | Retain outside call count | Generate approval in plan text | Not acceptable; agents cannot self-approve release evidence |
| Efficiency | Secondary metric, not a hard ceiling | Stop at a fixed call/token budget | Low; avoids accepting an incomplete plan solely because it is cheap |
| Production impact | Benchmark only | Modify production pipeline during v6 | High; would confound the experiment and risk live users |

## Assumptions and open questions

- The operator's “more calls” means a predeclared fixed five- or six-call profile after a failed cohort, not content-driven branching inside a run.
- The earlier `<5` constraint is relaxed for S5/S6; S4 remains the first test.
- Source-retrieval calls are frozen out of the synthesis comparison, as in v5; production retrieval remains unchanged.
- Quality determines escalation. Time and token cost remain visible and influence selection only after quality passes.
- No open question blocks implementation planning. Threshold changes remain reviewable in the implementation plan before execution.

## Out of scope

- A seventh-call profile or unbounded retry loop.
- Removing any of the six intake sources.
- Human approval of the candidate golden.
- Production phase deletion or migration.
- Browser execution of generated QA scenarios.
- External publication, notification, push, PR, or merge.
