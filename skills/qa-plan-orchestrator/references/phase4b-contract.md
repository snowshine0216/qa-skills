# Phase 4b Contract

## Purpose

Group the Phase 4a draft into the canonical top-layer taxonomy without merging away scenario granularity.

## Required Inputs

- latest `drafts/qa_plan_phase4a_r<round>.md`
- any supporting `context/` artifacts needed to justify grouping decisions
- `context/artifact_lookup_<feature-id>.md` so the round can record what it read

## Required Output

- `drafts/qa_plan_phase4b_r<round>.md`

## Output Shape

- preserve the XMindMark central topic line
- group scenarios under canonical top-layer categories
- preserve the subcategory layer between top layer and scenario
- preserve scenario nodes, atomic action chains, and observable verification leaves
- **preserve every scenario's `Applies to:` first leaf line verbatim** — see [Surface×mode Matrix Preservation](#surfacexmode-matrix-preservation) below
- **preserve every scenario's `Iterates:`, `Risk refs:`, and `Depends on:` declaration lines verbatim** — the `- Risk refs: risk_<8hex>; …` line is the machine-checked claim that the scenario directly covers those ledger `risk_vectors[]` rows; dropping or rewording it breaks the phase-5a/6 traceability gate (P0/P1 direct coverage is mandatory and cannot be silently trimmed)
- **preserve the `## Common Setup` section verbatim** (if present in the Phase 4a draft) — see [Common Setup Preservation](#common-setup-preservation) below
- **preserve the `## Journey Synthesis Table` verbatim** — copy it from the Phase 4a draft as-is; do not drop or truncate it (validator enforces row count ≥ Phase 4a row count)
- grouping and refactor may not silently shrink coverage
- when `coverage_ledger_<feature-id>.json` contains pack-backed candidates, grouping must not drop or merge scenarios that trace to those candidates
- do not apply few-shot cleanup in this phase; Phase 6 owns the final few-shot rewrite pass
- **do not append `## Usage` inside the draft artifact file** — Usage reporting belongs only in the agent's return message, not in the `.md` file written to disk

## Surface×mode Matrix Preservation

Every scenario's `- Applies to: <Surface-coordinate>/<mode>; …` first leaf line (selected verbatim from `platform_matrix` in Phase 4a — see `phase4a-contract.md`) MUST survive canonical grouping unchanged — do not rewrite, drop, or merge it into prose. A scenario listing multiple coordinates on one `Applies to:` line already covers all of them; grouping must never split it into a separate roll-up scenario. The matrix IS the roll-up: reject or fold in any scenario that claims the feature is consistent across surfaces instead of stating a concrete matrix line (banned shapes: "behaves consistently across surfaces", "renders on every surface it was saved on"). New Standard QA Checklist stub scenarios (Platform, Upgrade, UI Responsive, Pendo) follow the same rule — give each a concrete `Applies to:` line, never cross-surface prose.

## Common Setup Preservation

If the Phase 4a draft contains a `## Common Setup` section (`### CS-1`, `### CS-2`, … immediately after `## Pre-Requisites` — grammar defined in `phase4a-contract.md`), copy it into the Phase 4b draft verbatim, in the same position. Do not merge, rename, renumber, or empty a `CS-N` entry — an empty CS block (a `### CS-N` heading with zero indented steps) is FORBIDDEN and silently drops every scenario step that references it. Preserve every `From Common Setup CS-N …` reference in scenario steps unchanged unless a scenario rename requires updating the reference alongside it.

## Value Equivalence Enforcement

The `Iterates:` line preserved verbatim under [Output Shape](#output-shape) carries the
Task 4B value-equivalence contract (`scripts/lib/spine/valueEquivalence.mjs`); Phase 4b's
job is to preserve that line unchanged, never to re-derive or re-resolve the equivalence
decisions behind it. Two enforcement facts govern what "preserved" must mean downstream:

- **P0/P1 unresolved equivalence blocks finalization.** A dimension whose collapse
  evidence does not resolve against the frozen evidence inventory is not "verified" —
  the finalization gates (Phase 5a acceptance and Phase 7 plan promotion, i.e.
  `scripts/lib/postValidate/postValidatePhase5a.mjs`'s fixture gate and
  `scripts/lib/final/phase7PlanPromotion.mjs`) MUST run the priority-aware check
  (`partitionDimension`, or an equivalent re-derivation) with that run's frozen evidence
  inventory before accepting or promoting a plan whose spine carries P0/P1 value-role
  metadata. Bare id-shape checking with no inventory is insufficient — free-text
  citations can never prove collapse. `P2`/`P3` unresolved equivalence instead executes
  one representative plus one applicable boundary canary and records
  `equivalence_status: unverified` on the affected values and dimension; that is the
  expected, non-blocking terminal state for lower-priority classes, not a defect to
  re-resolve at grouping time.

- **Executed-value projection is a drafting convention, not `Iterates:` grammar.** On an
  `Iterates:` line drafted from a representative (e.g. `- Iterates: metric-data-type =
  Integer; Long`), the FIRST value is the one the scenario actually executes; every
  remaining value is a collapsed member's VISIBLE EQUIVALENCE CLAIM riding that line —
  not an additional executed unit. Phase 4b must not reorder, truncate, or otherwise
  disturb the value order on a preserved `Iterates:` line, since reordering silently
  changes which value counts as "executed" under this convention. Tasks 6-7's v3
  scheduler consumes this same first-value-executed projection when computing
  schedulable units and realized amplification — a plan that reorders the line without
  updating the scheduler's assumption would silently misreport what actually ran.

## Canonical Top Layer

Every canonical layer below MUST appear as a top-level `- <Label>` node in the Phase 4b draft. Omitting a layer (the most-common one omitted is `Compatibility`) is a hard validator failure — emit either a stub scenario or an explicit `Out of Scope / Assumptions` rationale, never silently drop the layer.

| Layer | One-line rationale | Stub strategy when evidence is thin |
| --- | --- | --- |
| `EndToEnd` | end-to-end user journeys with happy / interruption / error-recovery variants | one stub scenario referencing the most representative `## Journey Synthesis Table` row |
| `Core Functional Flows` | primary surfaces and happy-path operations | always populated for user-facing features |
| `X-Func` | interactions with other product functions (sort, filters, page-by, drill, export, prompt, security filter, design vs consumption) | `    - Not applicable: <reason>` when the feature touches no other function |
| `Error Handling / Recovery` | user-visible failure modes and recovery | stub: "no recoverable failure modes identified in evidence" + Out-of-Scope rationale |
| `Regression / Known Risks` | historically-fragile areas around this surface | stub citing the closest related risk OR "no historical regressions identified" |
| `Compatibility` | version-range / platform / browser combinations | minimum: release-version stub referencing `references/standard-qa-checklist.md` |
| `Security` | privilege boundaries, cross-tenant access, auth | stub describing the privilege model OR Out-of-Scope rationale |
| `i18n` | locale-aware verification of changed UI strings | stub: "no user-visible string changes — locale parity check only" |
| `Accessibility` | keyboard navigation, screen reader, contrast | stub for the primary surface OR Out-of-Scope rationale |
| `Performance / Resilience` | latency, large-dataset, network resilience | stub citing the primary surface's performance budget |
| `Out of Scope / Assumptions` | explicit exclusions and stub rationale | always populated; never empty |

## Stub-When-No-Evidence Rule

When a canonical layer has no direct evidence in Phase 4a or supplemental sources, emit one of:

1. **Stub scenario** — a single scenario bullet referencing `references/standard-qa-checklist.md` (preferred for Compatibility, Platform, Pendo, UI Responsive):

   ```md
   - Compatibility
       * <P2> Release version compatibility check
           - Run the standard compatibility matrix from references/standard-qa-checklist.md
               - Confirm the feature works on each supported version
                   - All matrix cells pass without regression
   ```

   **What the checklist may be cited FOR (#478).** `references/standard-qa-checklist.md`
   defines **which sections must appear** — Platform, Upgrade, UI Responsive, Pendo. It
   contains **no thresholds**: no response-time budget, no latency figure, no numeric timing
   target of any kind. Never write an oracle that cites it as the source of a number.

   BCIN-8194 shipped checks reading "...within the response-time budget documented in
   `references/standard-qa-checklist.md`". No such budget exists in that file, so the
   executor had nothing to assert against and fell back to a practical no-stall judgment.
   A citation that does not back the claim attached to it is worse than no citation: it
   reads as authority and sends the executor looking for something that was never there.

   For a genuine performance expectation, state it in the scenario with its own evidence, or
   write the qualitative bar plainly ("no stall, no blank state, Type column populated").

2. **Out-of-Scope rationale** — a row under `Out of Scope / Assumptions` naming the layer and explaining why it is intentionally empty:

   ```md
   - Out of Scope / Assumptions
       - Layer Stubs
           * <P3> i18n is intentionally empty
               - No user-visible string changes in this release
                   - Locale parity is exercised by the standard regression pass
                       - No feature-specific i18n verification needed
   ```

Either form satisfies `validateCanonicalLayerCompleteness`; both are canonical layer labels.

## Journey-Shape Rules

Two structural rules for grouped journeys (enforced by reviewer judgment here and re-checked by
the Phase 6 rubric):

1. **Picker/browse happy paths terminate in a consumption leg.** A happy-path journey that ends
   at "the picker/browser lists the object" is incomplete — it must terminate in a consumption
   leg of the shape `add → apply → execute` (pick the object, apply it to the consuming surface,
   and execute/render so the selection provably took effect). Browsing without consuming proves
   listing, not integration.
2. **Settings visible on multiple surfaces get one `save in A → reopen in B` round trip.** When
   a setting/state is visible on more than one surface (e.g. authored in Developer, consumed in
   Library; saved in the editor, reopened in consumption mode), the plan must include exactly one
   cross-surface persistence round trip per such setting: save/change it on surface A, then reopen
   and verify it on surface B. Do not multiply the round trip across every surface pair, and do
   not drop it — cross-surface persistence legs are mandatory.

## Layering Rules

- top category
- subcategory
- scenario
- atomic action chain
- observable verification leaves

## Bounded Research Rule

- Use local run artifacts first.
- When grouping evidence is still insufficient, do at most one bounded supplemental research pass.
- Save any new research artifact under `context/` using the `research_phase4b_<feature-id>_*.md` pattern.
- Do not edit `artifact_lookup_<feature-id>.md`; the orchestrator regenerates actual producer/consumer lineage from trace I/O after the round.

## Anti-Compression Rule

- Do not merge distinct Workstation-only and Library-gap scenarios when their outcomes or risks differ.
- Relation-map-derived support risks must remain visible after canonical grouping.

Every scenario must land under a canonical layer (ADR 0037). There is no `top_layer_exception` escape hatch: a non-canonical top layer always fails.

## Subcategory Cohesion Rule

- When a subcategory name from the Phase 4a input contains scenarios touching multiple
  concerns (e.g., happy-path states + error states), keep the ENTIRE subcategory under
  ONE canonical top layer based on its primary concern.
- Do not split a Phase 4a subcategory across multiple top layers.
- Exception: em-dash variant subcategories share a prefix but differ after ` — ` (e.g.,
  "File Type Validation — Supported Types" vs "File Type Validation — Unsupported
  Extensions"). These are distinct subcategories and may go to different top layers.
- The primary concern of a subcategory is the concern that the majority of its scenarios
  address, or the concern matching its name (e.g., "File Upload States" primarily concerns
  upload state management, not error handling, even when some states are error states).

## Standard QA Checklist Sections

After grouping all Phase 4a scenarios, append the following stub sections if not already
covered by evidence-derived content. Read `references/standard-qa-checklist.md` for
full requirements.

Required for `user_facing` features:
- `Platform` — sub-items: Workstation (always), iOS and Android (when mobile-applicable)
- `Upgrade` — sub-item: version-range stub (e.g., `pre26.04`)
- `UI Responsive` — sub-items: Mobile View, Tablet View (when the feature has UI)
- `Pendo` — sub-item: Analytics Tracking Verification

These sections use stub format (subcategory labels only, no `<P1>/<P2>` scenarios required)
unless source evidence warrants full scenario chains. Stubs do not require exception
comments — they are allowed top-layer labels alongside the canonical set. When evidence
does not cover a checklist area, collapse the stub to a single `not applicable — <reason>`
line rather than an empty scenario stub (`references/standard-qa-checklist.md`).
