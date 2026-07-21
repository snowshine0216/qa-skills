# Coverage Completeness Lenses

## Purpose

Nine feature-agnostic lenses applied during Phase 5a review to catch recurring planner blind spots. The planner reliably covers happy-path destinations and golden-journey shapes but misses the **completeness** dimensions below. Each lens is a question, not a checklist of scenarios — the lens applies whether the feature is a copy operation, a form submission, a navigation flow, an export pipeline, or anything else that exhibits the lens's structural shape.

Once the priority budget (spec §3) is reached, the 9 lenses emit at most **advisory (non-blocking)** findings — a lens gap past budget is advice, not a blocking add-scenario finding. This caps the lens audit as a volume amplifier: it may still surface missing structural coverage, but it no longer forces new scenarios past the point where the budget has already made a ranked cut.

## When to apply

Every Phase 5a round produces a `## Coverage Completeness Lens Audit` table in `context/review_notes_<feature-id>.md`. Each lens gets exactly one row. The validator `validateCoverageCompletenessLensAudit` enforces presence, schema, and disposition consistency.

## Table schema

```
| lens_id | lens_name | applicable | evidence | gap_summary | status |
| --- | --- | --- | --- | --- | --- |
```

- `lens_id` — one of the canonical 7 (below). Required for every row.
- `lens_name` — human-readable name. Free text but should match the lens.
- `applicable` — `yes` if the feature exhibits the lens's structural shape; `no` otherwise.
- `evidence` — when applicable=yes, cite the context artifact section that established applicability (e.g. `confluence_design_<id>.md §3.2`). When applicable=no, explain WHY the lens does not apply.
- `gap_summary` — list specific missing scenarios when status=fail. `none` when status=pass or n/a.
- `status` — `pass` (lens covered), `fail` (gaps identified — rewrite required), or `n/a` (lens not applicable).

Rules enforced by the validator:

- All 9 lens rows must be present.
- `applicable=no` requires an explicit reason in `evidence` and `status=n/a`.
- `applicable=yes` requires a non-empty `evidence` citation.
- `status=fail` requires a non-empty `gap_summary`.
- `status=fail` lenses MUST be paired with `BF-LENS-<id>` Blocking Findings + Rewrite Requests — **below the priority budget**. Once the priority budget (spec §3) is reached, this pairing requirement demotes to an advisory (non-blocking) finding — see [Pairing failed lenses with Blocking Findings](#pairing-failed-lenses-with-blocking-findings).

## The nine lenses

### 1. SET_MEMBERSHIP — Set-membership completeness

**Question.** When a scenario verifies behavior over a set of referenced items (targets, members, associations, dependents), are **all set-membership variants** tested?

- All items in scope (all-in)
- No items in scope (none-in)
- **Partial — some items in scope, some out** ← the variant planners reliably forget
- Edge cases — empty set (zero-member), single-member, max-member

**Applicability heuristic.** Applies whenever the design enumerates a relationship between a primary entity and a set of secondary entities, AND the feature can mutate or copy the primary while leaving the secondary set partially intact.

**Worked example (feature-agnostic).** A "share document with team" action where each team member can be in-team or external. Plan must cover: share to all-internal team, share to all-external team, share to mixed (partial) team, share to empty team, share to one-member team.

### 2. NEGATIVE_VISIBILITY — Negative visibility matrix

**Question.** For every new affordance / menu entry / control the feature introduces, **where must it NOT appear**?

- Other display modes (presentation vs design, read-only vs edit, preview surfaces)
- Other unit types or contexts (standalone vs grouped, owner vs viewer)
- Ineligible states (unsaved, error, single-member group, no selection)
- Adjacent feature surfaces that look similar but are not the target

A negative-visibility assertion is distinct from a role-based gating assertion. Role gating is one axis; mode / surface / state / type are separate axes that must each be asserted.

**Applicability heuristic.** Applies whenever the feature adds a visible affordance to an existing menu, toolbar, or context surface.

**Worked example.** A new "Convert to template" button on document right-click. Plan must assert it is HIDDEN on: read-only documents, documents without save permission, documents already in template state, the home / dashboard right-click menu, and the multi-select menu.

### 3. INTERNAL_MODEL_PARITY — Internal-model parity with visual

**Question.** For every **internal-state contract** surfaced by the design (named registries, mode flags, structural invariants, indexed maps, lifecycle hooks), is there an internal-model assertion paired with the visual outcome?

The planner naturally produces "the user sees X" assertions and stops there. The design doc often surfaces internal contracts ("registry entry must exist before server response", "mode flag must equal 1", "tree node must be inserted as float child not regular child") that fail silently — the visual looks right but the next operation crashes.

**Applicability heuristic.** Applies whenever the design names an internal data structure, registry, mode constant, or lifecycle ordering constraint that must hold for correctness.

**Worked example.** A "draft auto-save" feature where the design says "draft record must be inserted into the offline queue before the network call returns". Plan must assert the queue contains the new entry (internal state) AND the user sees a "saved" indicator (visual outcome) — not just the visual.

### 4. COMPOSITION_MATRIX — Composition matrix

**Question.** When the feature operates on **heterogeneous compositions** of member types (a container of A + B + C), does the scenario set exercise each combination the design enumerates — including the "no-X" combinations and the "X alone" combinations?

The planner reliably picks ONE composition (the most complete heterogeneous fixture) and runs every scenario against it. The combinations that omit a critical member (no-visualization-but-still-has-selector, no-image, no-panel-stack) are blind spots — they verify that initialization paths still fire when the dominant member is absent.

**Applicability heuristic.** Applies whenever the design enumerates a list of member types ("a group may contain A, B, C, D, …") and the feature copies / moves / transforms the container as a unit.

**Worked example.** An "export folder as zip" feature where folders may contain documents, images, sub-folders, links. Plan must cover: folder with all four types, folder with only documents, folder with only links (no documents), folder with only sub-folders (no leaves), empty folder.

### 5. PATH_PARITY — Path parity

**Question.** For every **parity path** (undo / redo, save-reload, regression of pre-existing flows), is each path the new operation reaches covered with at least one scenario?

Parity paths are easy to forget because they extend the test surface without changing the user-visible feature shape. The planner produces undo coverage for the most prominent operation but skips undo for sibling operations on the same surface; it covers regression of one pre-existing unit type but skips others.

- **Undo / redo parity** — every NEW operation the feature adds must have at least one undo scenario AND one redo scenario.
- **Save / reload parity** — every persistent side effect must survive save + reload, on every storage shape (responsive layout vs freeform layout, drafts vs published, etc.).
- **Regression parity** — every pre-existing operation the new feature lives next to must be asserted unchanged, especially unit types the new feature does not directly target.

**Applicability heuristic.** Applies whenever the feature adds new operations that mutate persistent state or share a surface with pre-existing operations.

**Worked example.** A "favorite this item" feature added to an item right-click menu. Plan must cover undo of favorite, redo, save-reload of favorite state, AND regression of the other right-click entries (share, delete, rename) so the new entry does not hijack the menu.

### 6. UNIT_VS_CONTAINER — Unit-vs-container distinction

**Question.** When the same right-click surface or affordance exposes both **unit-level** and **container-level** operations, is the **negative-collision case** asserted — unit op does NOT trigger container logic, and container op does NOT spill into unit-only behavior?

The planner reliably covers each operation in isolation but forgets to assert that operations addressed to one level do not bleed into the other. The risk is that a unit-level click on a member-inside-a-container accidentally fires the container-level path.

**Applicability heuristic.** Applies whenever the same menu / toolbar surface exposes operations addressing different scope levels.

**Worked example.** A file-tree view where right-clicking a file shows "delete file" and right-clicking the parent folder shows "delete folder". Plan must assert that right-clicking a file does NOT delete the parent folder, and right-clicking an empty folder does NOT delete individual files inside.

### 7. CROSS_BOUNDARY_REF_CLEARING — Cross-boundary reference clearing

**Question.** When cross-references span a boundary the feature does NOT preserve on copy / move (cross-layout, cross-page, cross-container, cross-template), are the references explicitly **cleared on the destination** with no broken-reference indicator?

This lens is the dangling-reference cleanup question. A copy / move that takes the referencing entity but leaves the referenced entity behind must produce a clean state on the destination — empty reference list, no broken-target indicator, no error on first interaction.

**Applicability heuristic.** Applies whenever the feature copies / moves an entity that holds cross-references AND the destination context may not contain the referenced targets.

**Worked example.** A "duplicate report to another workspace" feature where the report has cross-references to data sources, calculated columns, and saved filters. Plan must assert that when the workspace boundary excludes the references, the destination copy lands with cleared references and no broken-reference error indicator.

### 8. NEGATIVE_OF_POSITIVE — Negative variant of every positive rule

**Question.** For every **positive rule** the design enumerates ("rule R applies in context X"), is there an explicit scenario in a non-X context asserting that **R does NOT apply**?

The planner reliably covers the positive cell ("Y holds when X is true") but skips the corresponding negative cell ("Y does NOT hold when X is false"). The risk: a regression that fires the rule unconditionally — or never fires it — still passes the positive scenario, because the only place R is observable is the X context the plan already exercises. The negative case is the only assertion that distinguishes a correctly-conditioned rule from an always-on / never-on bug.

**Applicability heuristic.** Applies whenever the design says "when X then Y" or "if X then Y" — the inverse phrasing ("when not-X then not-Y", or "in the absence of X, Y does not fire") is a separate testable cell. Common shapes:
- "the 20px offset applies on same-panel destinations" ↔ "no offset on cross-panel destinations"
- "the new menu entry appears when the unit is grouped" ↔ "the new menu entry is absent on standalone units"
- "a new group container wraps the copies on a group operation" ↔ "no group container wraps a single-unit operation"

**Worked example.** A "convert table to chart" feature where the design says "the chart toolbar appears once a column selection exists". Plan must cover: column selection present → toolbar appears (positive); no column selection → toolbar absent (negative); selection cleared after creation → toolbar disappears again (negative-after-positive).

### 9. CROSS_REF_FAMILY_ENUMERATION — Enumerate every cross-reference family on the surface

**Question.** When the feature touches an entity that holds **multiple distinct families of cross-references** (selector→viz targets, legend associations, vis-as-filter bindings, panel-stack member links, formula-cell dependencies), does the draft enumerate **every family** the surface admits — not just the one most prominently named in the design?

The planner reliably covers the cross-reference family the design author named explicitly. The risk: the same operation also mutates other cross-reference families on the same surface that the design did not call out (because the design author treated them as "obvious" or didn't realize they share the path). A copy / move that correctly remaps Family A but breaks Family B is silently shipped.

**Applicability heuristic.** Applies whenever the draft enumerates ONE cross-reference family in its remap / clear scenarios. Trigger: search the surface for parallel families — does the same container type also hold legends, vis-as-filter bindings, formula deps, layout anchors? Each parallel family gets its own remap-or-clear scenario set, mirroring the named family.

**Worked example.** A "copy a chart with its legend" feature where the design names legend-association remapping. Plan must cover that family AND any parallel cross-reference families the surface supports: vis-as-filter bindings (when one chart filters another), formula-cell dependencies (when a chart cell references another cell), shared-axis bindings (when two charts share an axis). For each family, mirror the remap / clear / partial branches the design used for the named family.

## Anti-patterns the lens audit catches

| Symptom in the draft | Lens that should have caught it |
|---|---|
| "Author copies X with all targets in group" + "with no targets in group" — but no partial case | SET_MEMBERSHIP |
| "Menu entry appears in design mode" — but no negative cases for other modes/surfaces/states | NEGATIVE_VISIBILITY |
| "The user sees the new item on the destination" — but no assertion about underlying state shape | INTERNAL_MODEL_PARITY |
| One fixture with all member types — but no scenarios with reduced compositions | COMPOSITION_MATRIX |
| Undo covered for operation A — but operation B on the same surface has no undo scenario | PATH_PARITY |
| Container operation tested — but no negative test that unit operation stays unit-scoped | UNIT_VS_CONTAINER |
| Copy operation tested with all references inside the boundary — but no test of references-outside-boundary that should be cleared | CROSS_BOUNDARY_REF_CLEARING |
| Positive rule "X applies in context Y" tested — but no negative scenario asserting X does NOT apply outside Y | NEGATIVE_OF_POSITIVE |
| Cross-reference family A (e.g. selector→viz target) is remapped — but parallel families on the same surface (legend associations, vis-as-filter bindings) are not enumerated | CROSS_REF_FAMILY_ENUMERATION |

## Worked audit example

For a hypothetical "copy widget to another dashboard" feature:

```
## Coverage Completeness Lens Audit

| lens_id | lens_name | applicable | evidence | gap_summary | status |
| --- | --- | --- | --- | --- | --- |
| SET_MEMBERSHIP | Set-membership completeness | yes | confluence_design_FOO.md §3.1 lists widget dependencies | Missing partial-dependencies case where some dependencies copy and others do not | fail |
| NEGATIVE_VISIBILITY | Negative visibility matrix | yes | confluence_design_FOO.md §3.2 names presentation / preview modes | none | pass |
| INTERNAL_MODEL_PARITY | Internal-model parity | yes | confluence_design_FOO.md §3.3 names widget-registry insertion | none | pass |
| COMPOSITION_MATRIX | Composition matrix | yes | confluence_design_FOO.md §3.4 enumerates 4 widget child types | Missing 'widget with only filters, no chart' composition | fail |
| PATH_PARITY | Path parity | yes | jira_issue_FOO.md AC9 lists undo + save-reload | none | pass |
| UNIT_VS_CONTAINER | Unit-vs-container distinction | no | feature exposes only widget-level operations — no parent container menu introduced | none | n/a |
| CROSS_BOUNDARY_REF_CLEARING | Cross-boundary reference clearing | yes | confluence_design_FOO.md §3.5 names cross-dashboard references | none | pass |
```

Each `fail` row is paired with a `BF-LENS-<lens_id>` row in `## Blocking Findings` and a matching `## Rewrite Requests` row that names the specific scenarios to add. Below the priority budget, the acceptance gate blocks `accept` until every `fail` row has been resolved this way; once the priority budget is reached, an unpaired `fail` row surfaces as an advisory instead (see below).

## Pairing failed lenses with Blocking Findings

Below the priority budget (spec §3), the reviewer pairs each `status=fail` row with a Blocking Finding using the canonical id `BF-LENS-<lens_id>`:

```
## Blocking Findings

| finding_id | section | issue | why_blocking | required_action |
| --- | --- | --- | --- | --- |
| BF-LENS-SET_MEMBERSHIP | Core Functional Flows | Partial-dependencies case missing | lens audit failed | Add scenarios for partial-dependencies set membership |
| BF-LENS-COMPOSITION_MATRIX | Core Functional Flows | filters-only composition missing | lens audit failed | Add scenario for widget composition with only filters and no chart |

## Rewrite Requests

| finding_id | rewrite_summary |
| --- | --- |
| BF-LENS-SET_MEMBERSHIP | Add scenario: widget copy with some dependencies inside boundary and some outside; assert partial remapping |
| BF-LENS-COMPOSITION_MATRIX | Add scenario: copy a widget that contains filters only (no chart member); assert destination still initializes correctly |
```

**Once the priority budget is reached**, this pairing is no longer required to unblock `accept`: an unpaired `status=fail` row is surfaced as an advisory (non-blocking) finding instead of a `Coverage Completeness Lens Audit` failure. This is the spec §3 volume-amplifier cap — the lens audit may still name a structural gap past budget, but it no longer forces a new scenario past the point where the budget has already made a ranked cut. A `status=fail` row that IS paired with a `BF-LENS-<lens_id>` Blocking Finding continues to pass cleanly regardless of budget.

## Implementation

- Validator: `validateCoverageCompletenessLensAudit(content, { overBudget })` in `scripts/lib/reviewContracts/qaPlanValidators.mjs` — `overBudget` demotes only the pairing-with-Blocking-Findings rule above; every other rule (schema, evidence, gap_summary) stays blocking regardless of budget.
- Canonical lens list exported as `COVERAGE_COMPLETENESS_LENSES` (9 entries) from the same module
- `overBudget` is computed by the caller via `isDraftOverPriorityBudget(draftContent, task.priority_budget)` in `scripts/lib/promptDrafting/priorityBudget.mjs` — absent `priority_budget` (older runs / no ledger) always evaluates to `false`, so the gate stays blocking (back-compat).
- Wired into `runValidations('phase5a', ...)` in `scripts/lib/runPhase.mjs`
- Tests: `scripts/test/reviewContracts/qaPlanValidators.completenessLensAudit.test.mjs`, `scripts/test/promptDrafting/priorityBudget.test.mjs`
