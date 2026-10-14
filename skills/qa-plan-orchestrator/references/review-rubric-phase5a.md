# Phase 5a Review Rubric

## Purpose

Review the draft against the real `context/` artifact set, prove no coverage leak, and refactor the draft before handing off to Phase 5b.

## Required Outputs

- `context/review_notes_<feature-id>.md`
- `context/review_delta_<feature-id>.md`
- `drafts/qa_plan_phase5a_r<round>.md`

## Required Inputs

- latest `drafts/qa_plan_phase4b_r<round>.md` or the latest draft returned from a later phase
- every intermediate artifact already present under `context/`
- `context/artifact_lookup_<feature-id>.md`

## Review + Refactor Behavior

- Audit the real `context/` artifact set, not just the latest draft.
- Review every active top-layer section against the canonical checklist.
- Refactor the draft only when findings are evidence-backed.
- Do not remove, defer, or move a concern to Out of Scope.
- Only do so when source evidence or explicit user direction requires it.
- Otherwise enrich the plan by preserving, splitting, clarifying, or extending coverage.
- Self-review the rewritten draft before finishing the round.
- Do not rewrite `artifact_lookup_<feature-id>.md`; the orchestrator regenerates new artifacts and actual read-state from trace I/O after the successful round.

## Bounded Research Rule

- Use local run artifacts first.
- When evidence is still insufficient, do at most one bounded supplemental research pass.
- Save any new research artifact under `context/` using the `research_phase5a_<feature-id>_*.md` pattern.
- Bounded research should be used before shrinking scope when the local artifact set is not enough to evaluate a concern confidently.

## Pass / Return Criteria

- `review_delta_<feature-id>.md` must end with an explicit disposition:
  - `accept`
  - `return phase5a`
- `accept` means the round passes and clears any pending Phase 5a rerun.
- `return phase5a` means the round needs another bounded Phase 5a review/refactor pass before handing off to Phase 5b.
- Phase 5a Acceptance Gate: `accept` is forbidden while any round-integrity or coverage-preservation item remains `rewrite_required` or otherwise unresolved.
- `accept` is forbidden while any required pack-backed row in `coverage_ledger_<feature-id>.json` remains `unmapped`.
- `accept` is forbidden while any advisory finding listed in `## Advisory Findings` of `review_notes_<feature-id>.md` lacks a terminal-status entry in `## Advisory Findings Resolution` of `review_delta_<feature-id>.md`.
- `accept` is forbidden until the orchestrator's shared foundational-readiness contract passes source/ledger accounting, contradiction adjudication, required analog gates, exact Standard QA checklist shape, integration/i18n/regression coverage, prior-round coverage preservation, executable language, and draft/ledger lineage. Only then does the orchestrator write `context/foundational_readiness_<feature-id>.json`, digest-binding the accepted draft, ledger, reviewer notes, prior draft, preservation/risk evidence, and audited context-source inventory and bytes for Phase 5b.
- A draft-only validation failure keeps the review notes and delta digest-pinned and enters at most two refactor-only repairs in the same reviewer round. Reviewer/schema failures consume the next reviewer round; operator-owned source invariants halt.

## Required Sections

### `review_notes_<feature-id>.md`

- `## Context Artifact Coverage Audit`
- `## Supporting Artifact Coverage Audit`
- `## Deep Research Coverage Audit`
- `## Coverage Preservation Audit`
- `## Knowledge Pack Coverage Audit`
- `## Cross-Section Interaction Audit`
- `## Section Review Checklist`
- `## Design Feature Inventory Audit`
- `## Coverage Completeness Lens Audit`
- `## Blocking Findings`
- `## Advisory Findings`
- `## Rewrite Requests`
- `## Acceptance Criteria Coverage Audit`
- `## Risk Traceability Audit` (required whenever `coverage_ledger_<feature-id>.json` carries `risk_vectors[]`)
- `## Value Class Integrity Audit` (required whenever the run's `coverage_spine.json` `dimensions[].values[]` entries carry `role` metadata — the `VALUE_CLASS_INTEGRITY` lens)

### `review_delta_<feature-id>.md`

- `## Source Review`
- `## Blocking Findings Resolution`
- `## Advisory Findings Resolution`
- `## Still Open`
- `## Evidence Added / Removed`
- `## Verdict After Refactor`

## Blocking Findings Resolution Schema

`## Blocking Findings Resolution` table (in `review_delta_<feature-id>.md`) requires **5 columns** — the validator's `extractTableRows(blockingSection, 5)` rejects shorter rows. Column header (the literal column names can vary; the validator parses by position):

```
| Finding | Scenario | Description | Impact | Status |
| --- | --- | --- | --- | --- |
| BF-1 | EndToEnd > AC1 happy path | Missing AC1 mapping | acceptance gate failure | resolved |
```

Allowed Status values: `resolved`, `blocked`. `blocked` keeps the BF open across rounds; `resolved` closes it when the refactor lands.

When there are no blocking findings, either emit an empty 5-column header row OR a literal `- none` bullet after the heading. Both forms satisfy the validator.

## Advisory Findings Resolution Schema

`## Advisory Findings Resolution` table columns: `finding-id | resolution-summary | status`

Terminal statuses (acceptance gate passes):
- `resolved` — scenario added or draft edited to address the finding
- `acknowledged` — no draft change; explicit justification required explaining why the finding does not warrant a change
- `accepted-risk` — finding is inapplicable in this context; reason required

Failing statuses (acceptance gate blocks `accept`):
- `open`, `deferred`, `not_resolved`, or any other value

Old heading `## Non-Blocking Findings Resolution` is accepted by the validator for backward compatibility with artifacts produced before this schema was introduced.

## Section Review Checklist

Every active plan section must be explicitly assessed:

- `EndToEnd`
- `Core Functional Flows`
- `X-Func`
- `Error Handling / Recovery`
- `Regression / Known Risks`
- `Compatibility`
- `Security`
- `i18n`
- `Accessibility`
- `Performance / Resilience`
- `Out of Scope / Assumptions`

## Context Artifact Coverage Audit Format (REQUIRED)

The `## Context Artifact Coverage Audit` table is a **6-column markdown table**.
Every artifact under `context/` must appear at least once. For multi-section
files such as `coverage_ledger_<feature-id>.md`, **emit one row per top-level
`## ` heading** in that file (use `(document)` only for single-section files).

If this section is missing, empty, or has fewer than the required rows the
phase5a validator rejects the round with `Missing context audit row for …`
errors and the entire review pass must be redone.

Column header (must match exactly):

```
| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |
| --- | --- | --- | --- | --- | --- |
```

Allowed `disposition` values: `consumed`, `referenced`, `excluded`,
`out_of_scope`. When `disposition = consumed` the `mapped_plan_section`
column MUST cite at least one canonical plan section.

Worked example (covers three context files including a multi-section ledger):

```
## Context Artifact Coverage Audit

| artifact_path | artifact_section | disposition | mapped_plan_section | checkpoint | notes |
| --- | --- | --- | --- | --- | --- |
| context/artifact_lookup_<feature-id>.md | (document) | consumed | EndToEnd | source_inventory_present | confirms artifact lookup covers requested source families |
| context/coverage_ledger_<feature-id>.md | ## Feature Summary | consumed | EndToEnd | feature_summary_traced | feature summary mapped to E2E happy-path journey |
| context/coverage_ledger_<feature-id>.md | ## Source Inventory | consumed | EndToEnd | source_inventory_traced | each source artifact mapped at least once |
| context/coverage_ledger_<feature-id>.md | ## Primary User Journeys | consumed | EndToEnd | journeys_traced | every journey appears as an E2E scenario |
| context/coverage_ledger_<feature-id>.md | ## Core Capability Families | consumed | Functional | capabilities_traced | each capability has a Functional scenario |
| context/coverage_ledger_<feature-id>.md | ## Error / Recovery Behaviors | consumed | Error | error_recovery_traced | error paths mapped to Error section |
| context/coverage_ledger_<feature-id>.md | ## Known Risks / Regressions | consumed | Regression | risks_traced | risks mapped to Regression scenarios |
| context/coverage_ledger_<feature-id>.md | ## Explicit Exclusions | consumed | OutOfScope | exclusions_traced | exclusions explicitly captured |
| context/confluence_design_<feature-id>.md | (document) | referenced | Functional | design_referenced | confluence design used for functional shape |
| context/request_fulfillment_<feature-id>.md | (document) | referenced | EndToEnd | fulfillment_referenced | drives E2E acceptance gating |
```

## Coverage Preservation Audit (REQUIRED FORMAT)

The `## Coverage Preservation Audit` table is a **6-column markdown table**. The column header MUST be verbatim (case-insensitive, underscore-tolerant):

```
| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
| --- | --- | --- | --- | --- | --- |
```

Allowed `disposition` values: `pass`, `rewrite_required`.

Allowed `prior_round_status` / `current_round_status` values: `present`, `preserved`, `clarified`, `split`, `drift`, `removed`, `deferred`, `out_of_scope` (and synonyms — see `classifyAuditCurrentStatus` in qaPlanValidators.mjs).

When several prior scenarios are consolidated into one survivor, describe each losing row as `removed` and require the refactor audit sidecar to use `merged-into` (or `superseded-by`) with the exact surviving `target_title`. `clarified` is reserved for one scenario whose body survives a retitle. For compatibility with already-produced review notes, the validator also accepts `clarified` only when that sidecar names a target that exists in the rewritten draft; a missing or stale target still fails.

The `disposition` column is the ACTION verdict (does this row require a rewrite?), distinct from `current_round_status` which is a DESCRIPTIVE status of the scenario itself. Do not put `pass`/`rewrite_required` in `current_round_status` or `present`/`drift` in `disposition` — the validator parses by column position and the wrong column produces "invalid disposition" errors.

Worked example:

```
## Coverage Preservation Audit

| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |
| --- | --- | --- | --- | --- | --- |
| Functional > Sign-in > Happy path | preserved | preserved | jira.md §AC1 | pass | unchanged |
| EndToEnd > Author copies group | preserved | drift | confluence.md §Free-form | rewrite_required | scenario title diverged from Journey Synthesis Table chain segment |
```

## Section Review Checklist (REQUIRED FORMAT)

The `## Section Review Checklist` table is a **5-column markdown table** with one row per canonical top-layer section. The column header MUST be verbatim (case-insensitive, underscore-tolerant):

```
| section | checkpoint | status | evidence | required_action |
| --- | --- | --- | --- | --- |
```

Allowed `section` values are the 11 canonical layers (EndToEnd, Core Functional Flows, X-Func, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions).

Allowed `checkpoint` tokens: `Checkpoint 1` through `Checkpoint 14`, plus `supporting_context_and_gap_readiness`. Use a single checkpoint per section row — the section gets one row per active checkpoint and the validator only requires that every canonical section has at least one row.

Allowed `status` values: `pass`, `fail`, `n/a`. When `status = fail`, the `required_action` cell MUST be non-empty (and not the literal `none`).

Worked example:

```
## Section Review Checklist

| section | checkpoint | status | evidence | required_action |
| --- | --- | --- | --- | --- |
| EndToEnd | Checkpoint 1 | pass | jira.md §AC1 | none |
| Core Functional Flows | Checkpoint 2 | pass | confluence.md §Functional shape | none |
| Compatibility | Checkpoint 3 | pass | references/standard-qa-checklist.md | none |
| Security | Checkpoint 4 | n/a | no privilege-boundary surface in this release | none |
| i18n | Checkpoint 5 | pass | jira.md §Localized strings | none |
| Accessibility | Checkpoint 6 | pass | jira.md §a11y notes | none |
| Performance / Resilience | Checkpoint 7 | pass | confluence.md §SLO | none |
| Error Handling / Recovery | Checkpoint 8 | pass | jira.md §Failure modes | none |
| Regression / Known Risks | Checkpoint 9 | pass | jira_related_issues.md | none |
| Out of Scope / Assumptions | Checkpoint 10 | pass | confluence.md §Non-goals | none |
```

## Blocking Findings + Rewrite Requests Pairing (REQUIRED FORMAT)

Use two co-located tables. Every `BF-N` row in `## Blocking Findings` must be paired by a row in `## Rewrite Requests`. Two paths are accepted:

1. **Recommended — `BF-N` row-id pairing** (cleanest, no fuzzy matching):

   ```
   ## Blocking Findings

   | finding_id | section | issue | why_blocking | required_action |
   | --- | --- | --- | --- | --- |
   | BF-1 | Compatibility | Compatibility layer is empty | hard validator failure on canonical-layer completeness | add a release-version stub scenario citing references/standard-qa-checklist.md |
   | BF-2 | EndToEnd | Two journey synthesis chains reference renamed scenarios | hard validator failure on JST preservation | rename chain segments to match the renamed scenarios verbatim |

   ## Rewrite Requests

   | finding_id | rewrite_summary |
   | --- | --- |
   | BF-1 | Append a release-version Compatibility stub scenario referencing standard-qa-checklist.md |
   | BF-2 | Update happy_path_chain row 1 and row 3 to use the new scenario titles |
   ```

2. **Legacy — required-action substring pairing**: a rewrite-request row whose text contains the blocking finding's `required_action` substring also satisfies the pairing (used by older artifacts; kept for backward compat).

Use form 1 whenever you author a new review pass.

## Finding Tiering Policy (Round 1 vs Round 2+)

The validator does not enforce tiering — this is editorial guidance for reviewers. Use `## Blocking Findings` only for items that BLOCK round 1. Everything else goes in `## Advisory Findings` (which has its own resolution gate in `review_delta`).

| Tier | When to use `## Blocking Findings` | Examples |
| --- | --- | --- |
| Round-1 hard blocker | acceptance gate or validator failure | missing AC mappings, empty Pre-Requisites tables, missing canonical layers, banned tokens at leaf depth, stale Journey Synthesis chain references |
| Round-1 advisory → Round-2 promotable | recoverable taxonomy / scope concerns; if unresolved by round 2, promote to blocker | section taxonomy drift (e.g. "Workstation belongs under Compatibility"), fixture rename suggestions, missing Out-of-Scope rationale rows |
| Round-3 blocker only | low-confidence stylistic or completeness preferences | prose polish, optional checklist sub-items, low-confidence regression hints |

When in doubt on round 1, prefer Advisory — the round-2/round-3 promotion paths exist to escalate persistent issues.

## Duplicate Candidate Gate (BLOCKING)

Spec §4 duplicate gate (Task 3.4): a mechanical token-overlap pre-pass —
`findDuplicateCandidates` in `scripts/lib/scenarioOps/duplicateGate.mjs`, reusing
`overlapRatio` from `qaPlanValidators.mjs`, threshold `0.6` — runs over the
input draft's scenarios before this phase and lists same-behavior-different-title
candidate pairs directly in the task prompt under `DUPLICATE CANDIDATE
PRE-PASS`. The pre-pass is hints only, tuned loose: it does not remove or
merge anything itself, and a flagged pair is not automatically a real
duplicate.

Same-behavior-different-title pairs (candidates listed in the prompt) MUST be
resolved by qa-refactor via a merge disposition (`merged-into`/`superseded-by`)
recorded in the audit sidecar — an un-merged flagged pair is a blocking
finding. As with the other BLOCKING dimensions in this rubric (`BF-FEAT-<n>`,
`BF-LENS-<lens_id>`), a pair still unresolved by the end of the round MUST be
paired with a `BF-DUP-<n>` row in `## Blocking Findings` and a matching
rewrite-request row (same `BF-DUP-<n>` id as the first cell, per "Blocking
Findings + Rewrite Requests Pairing" above) so `validateSectionReviewChecklist`
and `validateReviewDelta` enforce the merge before `accept`.

- **Real duplicate** — merge the redundant scenario into the survivor, remove
  it from the draft, and record it in the round's
  `coverage_preservation_audit_phase5a_r<round>.json` sidecar (Task 3.1–3.3)
  with `disposition: merged-into` (or `superseded-by`) and a `target_title`
  pointing at the surviving scenario. Note the merge in `## Rewrite Requests`.
  When the merge lands within the same round before `review_notes_<feature-id>.md`
  is finalized, no `BF-DUP-<n>` row is required — the sidecar disposition and
  the `## Rewrite Requests` row are sufficient.
- **False positive** — when closer review shows the trigger, risk, or
  observable outcome genuinely differ, keep both scenarios and record the
  pair in `## Advisory Findings` with an `AF-DUP-<n>` id and a one-line reason
  the pair is not a true duplicate. Do not silently ignore a flagged pair
  without a recorded disposition either way.
- **Unresolved by round's end** — when a flagged pair has neither a merge
  disposition in the sidecar nor an `AF-DUP-<n>` false-positive entry by the
  time `review_notes_<feature-id>.md` is finalized, add a `BF-DUP-<n>` row to
  `## Blocking Findings` (issue: the two scenario titles and their overlap
  ratio; why_blocking: un-merged same-behavior-different-title duplicate per
  spec §4; required_action: merge via `merged-into`/`superseded-by` and
  record the sidecar disposition, or determine false-positive and record
  `AF-DUP-<n>` instead) and a matching `## Rewrite Requests` row using the
  same `BF-DUP-<n>` id. `review_delta_<feature-id>.md`'s
  `## Blocking Findings Resolution` must then close it `resolved` (merge or
  false-positive disposition landed) or `blocked` before `accept`.

## Request Fulfillment Gate

- `accept` is forbidden while `request_fulfillment_<feature-id>.json` still contains unsatisfied blocking requirements.
- `accept` is forbidden while any knowledge-pack capability or required interaction pair lacks a mapped scenario, gate, or explicit exclusion.
- `Knowledge Pack Coverage Audit` rows must cite the concrete `knowledge_pack_row_id` values that were preserved, mapped, gated, or explicitly excluded.
- `accept` is forbidden while any `interaction_pairs` entry from the active knowledge pack lacks a cross-section scenario audit entry in `## Cross-Section Interaction Audit`.
- `accept` is forbidden while any `state_transitions` entry from the active knowledge pack lacks a mapped scenario chain (from-state → trigger → to-state → observable outcome) in the plan.

## Design Feature Inventory Audit (REQUIRED)

The `## Design Feature Inventory Audit` table enumerates every top-level feature surface from the design doc and asserts that each has been authored as a feature-level subcategory in the draft. This is the structural counterpart to the AC coverage gate: AC's track jira-side acceptance criteria; the Feature Inventory tracks design-side feature surfaces. When the design enumerates multiple parallel features, the AC list may constrain only one of them and the orchestrator must not silently drop the others.

### When to enumerate multiple feature surfaces

Treat any of the following as evidence that the design lists more than one parallel feature, and emit one row per feature:

- Numbered enumeration in §1 (Introduction): "1. Copy Selectors — …  2. Copy Groups — …"
- "Two features:" / "Two related capabilities:" framing
- Distinct §3.1.x subsections each with its own dedicated §5.1 testing-suggestion table
- Bold capability headings in §1 / §3 paired with their own design rationale paragraphs

When the design has only one feature surface, emit a single row with `disposition = covered`.

### Table format

| feature_id | design_doc_section | feature_name | e2e_subcategory_present | core_subcategory_present | mapped_scenario_titles | disposition |
| --- | --- | --- | --- | --- | --- | --- |
| FA | §1.1, §3.1.1, §5.1 #1–#10 | Copy Selectors | yes | yes | Author copies a filter selector… ; Filter selector right-click menu shows Duplicate alongside Copy To… | covered |
| FB | §1.2, §3.1.2, §3.1.3, §5.1 #11–#22 | Copy Groups | yes | yes | Author copies an entire heterogeneous Free Form group… ; Kebab menu on a Free Form group container shows Copy To… | covered |

Allowed `disposition` values:
- `covered` — feature surface has at least one EndToEnd scenario AND at least one Core Functional Flows scenario in the draft
- `partial` — feature surface has scenarios in one of EndToEnd / Core Functional Flows but not both
- `missing` — feature surface has NO scenarios in any canonical layer

### Acceptance gate

`accept` is forbidden while any row has `disposition = partial` or `disposition = missing`. Each such row becomes a Round-1 blocking finding with id `BF-FEAT-<n>`. The refactor pass must:

1. Author or import a feature-level subcategory under EndToEnd for the missing feature (≤ 3 golden-journey scenarios per the E2E sizing rule).
2. Author or import detailed Core Functional Flows subcategories for the missing feature covering every design §3 component and §5.1 testing-suggestion row.
3. Update the Journey Synthesis Table with at least one journey per feature surface.

## AC Consolidation Policy

When the coverage ledger lists more than 3 AC rows, multiple AC's that share a single golden user journey for the same feature surface MAY be consolidated into ONE EndToEnd scenario whose title carries a composite tag:

```
* <P1> [happy-path] [AC1,AC3,AC4,AC5,AC12] Author copies an entire heterogeneous Free Form group …
```

The `## Acceptance Criteria Coverage Audit` table accepts any of the following as a valid `mapped` disposition for `AC<N>`:

- A scenario title containing `[AC<N>]` as a single-AC tag
- A scenario title containing `[AC<N>]` as part of a composite tag `[AC1,AC3,AC4,AC5,AC12]`
- A `[AC<N>]`-tagged scenario in Core Functional Flows (not only EndToEnd)

The validator counts AC's as mapped when ANY scenario title in the draft contains `[AC<N>]`, regardless of which top layer holds it.

Phase 5a MAY refactor a draft that has one EndToEnd scenario per AC into a consolidated form when the AC's share a golden journey, recording the consolidation in `## Rewrite Requests` and updating Journey Synthesis Table chain segments verbatim. The granular per-AC step-by-step verification that previously lived in EndToEnd MUST be moved to Core Functional Flows (not deleted) so coverage is preserved.

## Acceptance Criteria Coverage Gate

`accept` is forbidden while any `AC<N>` row in `## Acceptance Criteria
Coverage Audit` has `disposition = unmapped`. The Phase 5a refactor pass
must add a `[AC<N>]`-tagged EndToEnd scenario or move the AC to
`out_of_scope` with an evidence-backed justification.

When the upstream `context/coverage_ledger_<feature-id>.md` emitted
`_no acceptance criteria found_`, the audit section emits a single line
`_no acceptance criteria — gate auto-satisfied_` and the gate passes.

Audit table format:

| ac_id | ac_text | disposition | mapped_scenario_titles |
| ---   | ---     | ---         | ---                    |
| AC1   | ...     | mapped      | EndToEnd / [AC1] Title |
| AC2   | ...     | unmapped    | —                      |

Allowed `disposition` values: `mapped`, `unmapped`, `out_of_scope`.

## Coverage Completeness Lens Audit (REQUIRED FORMAT)

The `## Coverage Completeness Lens Audit` table enumerates the nine feature-agnostic
completeness lenses defined in `references/coverage-completeness-lenses.md`. The reviewer
applies each lens to the draft and the available evidence; the validator
`validateCoverageCompletenessLensAudit` enforces presence, schema, and disposition
consistency.

Column header (must match exactly):

```
| lens_id | lens_name | applicable | evidence | gap_summary | status |
| --- | --- | --- | --- | --- | --- |
```

- All 9 canonical `lens_id` values MUST appear as rows. Allowed ids:
  `SET_MEMBERSHIP`, `NEGATIVE_VISIBILITY`, `INTERNAL_MODEL_PARITY`,
  `COMPOSITION_MATRIX`, `PATH_PARITY`, `UNIT_VS_CONTAINER`,
  `CROSS_BOUNDARY_REF_CLEARING`, `NEGATIVE_OF_POSITIVE`,
  `CROSS_REF_FAMILY_ENUMERATION`.
- `applicable` ∈ `yes` / `no`.
  - `applicable = yes` requires a non-empty `evidence` citation pointing at a
    context artifact section that established the lens applies (e.g.
    `confluence_design_<id>.md §3.2`).
  - `applicable = no` requires `evidence` to explain WHY the lens does not
    apply to this feature, AND `status` MUST be `n/a`.
- `status` ∈ `pass` / `fail` / `n/a`.
  - `status = fail` requires a non-empty `gap_summary` listing the specific
    missing scenarios. Below the priority budget (spec §3), each `fail` row
    MUST be paired with a `BF-LENS-<lens_id>` row in `## Blocking Findings`
    and a matching rewrite-request row so the refactor pass adds the missing
    scenarios before `accept`. Once the priority budget is reached, an
    unpaired `fail` row is advisory (non-blocking) instead — see
    `references/coverage-completeness-lenses.md#pairing-failed-lenses-with-blocking-findings`.
- `status = pass` means the draft already covers the lens.
- `status = n/a` is only valid when `applicable = no`.

### Mechanical INTERNAL_MODEL_PARITY enforcement

`INTERNAL_MODEL_PARITY = pass` is NOT a judgment call when
`context/design_contracts_<feature-id>.md` is present. The reviewer MUST:

1. Extract the design vocabulary from `context/design_contracts_<feature-id>.md` —
   every identifier the design author wrapped in backticks (mode flags, named
   registries, lifecycle hooks, dotted paths, enum members).
2. Grep the current draft for each vocabulary token verbatim.
3. If any vocabulary token is absent from the draft, `INTERNAL_MODEL_PARITY`
   MUST be marked `status = fail` with `gap_summary` listing the missing
   tokens AND a paired `BF-LENS-INTERNAL_MODEL_PARITY` Blocking Finding that
   names the specific tokens.
4. UI-behavioral coverage ("the new panel is in free-form layout mode") does
   NOT substitute for model-state assertions (`` `layoutMode` `` equals 1).
   Both forms are required.

Put design-vocabulary tokens such as `msDynamicUCAffectedViews` on an
indent-4 subcategory heading (`- Execution round and <token>`). Never put
them on a `* <P?>` scenario-title line (indent-8). `validateExecutableSteps`
treats that line as an action step.

The post-validation `phase5a_internal_state_invariants` check surfaces the
same missing tokens as a warning. When that warning fires, the reviewer
cannot mark `INTERNAL_MODEL_PARITY` as `pass` — the warning IS the evidence
the lens fails.

A feature without a `design_contracts_<feature-id>.md` file has an empty
vocabulary; in that case the reviewer may mark `INTERNAL_MODEL_PARITY =
applicable=no` with the absence of design_contracts as the cited evidence.

See `references/coverage-completeness-lenses.md` for the full lens definitions,
applicability heuristics, and a worked audit example.

### Enumerate-vs-iterate guard (dimension iteration)

- Challenge any `Iterates:` declaration on a spine dimension whose `rationale` / design evidence shows per-value behavioral differences; demand enumeration (per-value scenarios) or a written justification for collapsing the dimension onto one iterated scenario. This is human-judgment guidance — the reviewer is the layer that reads the evidence — not a mechanical validator gate.
- Uniform values belong in ONE `Iterates:` scenario; separate per-value scenarios are allowed only when behavior or the oracle differs per value. Flag any single value dimension exceeding 15% of executable checks without distinct-path evidence.

## Risk Traceability Audit (BLOCKING when risk_vectors[] are live)

Required whenever `coverage_ledger_<feature-id>.json` carries `risk_vectors[]`. The mechanical
counterpart (`postValidatePhase5a` → `riskTraceabilityGate.mjs`) evaluates every risk against the
refactored draft's `- Risk refs:` claims, writes `context/risk_traceability_<feature-id>.json`
(`risk_id`, `scenario_titles`, `coverage`, `reason` per risk), and blocks the phase when the gate
fails. The reviewer's audit is SEPARATE evidence — re-derive coverage from the draft and the
ledger; never copy the implementer's claims forward.

Column header:

```
| risk_id | priority | scenario_titles | coverage | route | disposition |
| --- | --- | --- | --- | --- | --- |
```

- `coverage` ∈ `direct` / `partial` / `deferred` / `none`.
- **Directness**: `direct` requires ONE scenario (or one explicit `Depends on:` ordered journey —
  unrelated adjacent scenarios cannot combine) carrying the risk's preconditions, transitions,
  boundaries when specified, a declared `Applies to:` coordinate, and a verification leaf whose
  observable kind matches the risk's oracle. Nearby coverage is not a reproduction oracle —
  "checkbox persists after reopen" cannot catch "unchecked checkbox still executes hierarchical
  sort", and "mixed object types render metadata" does not prove the search → folder-switch
  transition.
- **P0/P1 gate**: `accept` is forbidden while any P0/P1 risk is not `direct` through a VERIFIED
  route. Risk priority is route-independent: verified WebStation parity
  (`workstation_via_webstation` + confirmed parity evidence), native-editor, mobile, or manual
  evidence all satisfy P0/P1. A required manual gate without recorded evidence blocks overall
  completion and blocks `accept`.
- **P2/P3 deferral**: `partial`/`deferred`/`none` P2/P3 rows are acceptable ONLY with an
  evidence-backed accepted-risk disposition recorded as an approved `deferred_coverage[]` entry in
  the ledger JSON (`risk_id`, `estimated_cost`, `reason`, `approval_role`, `approved_by`).
  Implementers may prepare the evidence but may not self-approve.
- **Source conflicts**: an unresolved ledger `contradictions[]` row without a mapped risk is a
  blocking finding — pair it with a `BF-RISK-<n>` row in `## Blocking Findings` and a matching
  rewrite request.
- When the ledger JSON has no `risk_vectors[]` (legacy run), emit the heading followed by
  `_no risk vectors — audit auto-satisfied_`.

## Value Class Integrity Audit (lens `VALUE_CLASS_INTEGRITY` — BLOCKING when value-role metadata is live)

Required whenever the run's `coverage_spine.json` `dimensions[].values[]` entries carry
`role` metadata (`representative` / `promoted` / `collapsed` — the Task 4B
value-equivalence contract). This lens is reviewer-applied and lives OUTSIDE the
nine-row mechanical `## Coverage Completeness Lens Audit` table (its `lens_id`
vocabulary is closed); emit it as its own `## Value Class Integrity Audit` section in
`review_notes_<feature-id>.md`. Re-derive every judgment from the spine, the draft,
and the evidence inventory — never copy the resolver's claims forward.

Column header:

```
| dimension_id | value | role | check | evidence | disposition |
| --- | --- | --- | --- | --- | --- |
```

One row per role-carrying value; `disposition` ∈ `pass` / `fail`. The three checks:

- **Every collapse is resolved and confirmed.** A `collapsed` value needs
  `collapsed_into` naming an authorable, observable representative in the same class
  AND resolved shared-path/common-oracle evidence — every `evidence_ids` entry must
  resolve against the frozen inventory (a `change_id`, `design_contract_id`, or
  reviewed-knowledge id; free-text citations cannot prove collapse). For a P0/P1
  dimension, the reviewer's `pass` on the row IS the required reviewer confirmation —
  record the re-derived evidence in the `evidence` cell as a **verbatim quoted
  span from the cited artifact**, never merely a citation id or "per resolver".
  Fail the row when that span concerns a different mechanism than the collapse
  claim. For example, in BCIN-8194 a Document-only citation does not support a
  Dashboard collapse: quote the cited text and fail the Dashboard row unless it
  actually establishes the Dashboard mechanism. Review
  `context/collapse_evidence_advisories.md` as a non-blocking topicality signal,
  then make the row's own pass/fail judgment from the quoted evidence.
  An unresolved P0/P1 collapse blocks `accept` until evidence lands, the value is
  promoted, or the priority is explicitly re-approved. Unresolved P2/P3 requires the
  sampled form: one representative plus one applicable boundary canary and
  `equivalence_status: unverified` on the dimension — anything else fails the row.
- **Every promotion is grounded.** A `promoted` value needs one or more valid
  `promotion_reasons` codes (`R1` evidence-named, `R2` standing boundary class with
  matching `applies_when`, `R3` distinct oracle, `R4` sibling-defect prior) plus
  resolvable evidence references, and its declared `boundaries[]` must appear as
  explicit boundary checks in the value's direct scenario.
- **Every representative is feasible and observable.** A `representative` must pass
  feasibility (authorable on a verified route) AND typed observability
  (`observability.status: verified` with `oracle_kind` / `required_probe` /
  `preflight_evidence_ref` populated), and its scenario's `Iterates:` line must list
  every collapsed member as the visible equivalence claim.

Any `fail` row below the priority budget MUST be paired with a `BF-VAL-<n>` row in
`## Blocking Findings` and a matching rewrite-request row (same id), and
`review_delta`'s `## Blocking Findings Resolution` must close it before `accept`.
When the spine carries no value-role metadata (legacy run), emit the heading followed
by `_no value-role metadata — audit auto-satisfied_`.

### Fixture-capability guard (shape-dependent scenarios)

Two deterministic gates run before you: a compatibility gate (every `Requires fixture capabilities:` line must bind to a referenced fixture whose `Provides` satisfies it) and a bounded vacuity lint (a reorder / move-before / move-after / swap outcome over fixtures that all declare `axis-cardinality` below 2 asserts nothing). Both of them FAIL the phase outright when the plan proves the mismatch, so do not re-litigate a deterministic failure — by the time you read the draft it has already been corrected or the run has halted.

Your job is the case the gates deliberately cannot decide: a fixture that declares no explicit `axis-cardinality` is UNKNOWN, never zero, so neither gate may fail on it. Those scenarios arrive as advisories. For each one, read the evidence and judge:

- Does the fixture's shape description actually supply two or more members on the axis the scenario reorders? If yes, ask for `axis-cardinality=N` to be declared on the fixture so the gate can prove it next round.
- If the shape is genuinely a single member, the assertion is vacuous — demand the scenario be dropped or rewritten against a wider fixture.
- If the evidence does not say, that is a Pre-Requisites gap: demand the fixture's shape be pinned before the plan is accepted.

An advisory naming a fixture that definitively cannot satisfy the requirement alongside an unknown one still means the plan is under-specified — treat the named failing fixture as evidence the author picked the wrong binding.

A third advisory shape says the scenario's fixtures are declared in `## Pre-Requisites` but carry no `Provides fixture capabilities:` line at all. That is not an error in the table — the row is fine — it means nobody has pinned the shape yet. Ask for the `Provides` line when the evidence supports a value, and treat a shape the evidence cannot settle as a Pre-Requisites gap.

Note that a scenario may bind its fixture indirectly, by citing a `## Common Setup CS-N` block that names it; the gates resolve that reference, so do not ask an author to inline a fixture name that Common Setup already supplies.

## Required Final Step — output_file

After writing all context artifacts (`review_notes_<feature-id>.md`, `review_delta_<feature-id>.md`,
and the updated draft), write a brief completion summary to the `output_file` path specified in your
task arguments. This is the signal the orchestrator reads to confirm subagent completion.

**Without this file the orchestrator will re-spawn you on every resume cycle.**

Minimum content:
```
## Review Complete
- review_notes: context/review_notes_<feature-id>.md
- review_delta: context/review_delta_<feature-id>.md
- draft: drafts/qa_plan_phase5a_r<round>.md
- Disposition: accept   (or: return phase5a)
```
