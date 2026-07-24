# Phase 6 Review Rubric

## Purpose

Produce the final layered QA plan after Phase 5b and enforce final-quality structure before promotion.

## Required Inputs

- latest Phase 5b draft
- `review_notes_<feature-id>.md`
- `review_delta_<feature-id>.md`
- `checkpoint_audit_<feature-id>.md`
- `checkpoint_delta_<feature-id>.md`

## Required Outputs

- `drafts/qa_plan_phase6_r<round>.md`
- `context/quality_delta_<feature-id>.md`

## Final Layering

1. central topic
2. canonical top category
3. subcategory
4. scenario
5. atomic action chain
6. observable verification leaves

## Coverage Rule

- preserve reviewed coverage scope from Phase 5b unless an explicit exclusion is carried with evidence
- preserve support-derived scenarios, Workstation functionality scenarios, and Library-vs-Workstation gap scenarios through the final cleanup pass
- preserve pack-backed scenarios through the final cleanup pass and record that preservation explicitly in `quality_delta_<feature-id>.md`

## Minimum Scenario Count per Canonical Top Layer

The validator enforces `minScenariosPerCanonical = 1` (spec §3 / Task 2.4 — the priority budget,
not a fixed per-layer floor, is what bounds volume now). Every canonical top-layer block that
appears in the final draft **must contain at least 1 executable scenario line** (a line matching
`* <P` at indent 8) — an empty canonical layer is still rejected. A layer with exactly 1 scenario
is allowed, but only when that scenario is evidence-backed and its coverage choice is justified
(why the layer needs no second scenario, or why a related scenario was cut below the priority
budget line). Do not manufacture a second scenario just to hit a count. If a layer has one
scenario with no justification, either add the justification or merge it into a closely related
top layer and remove the sparse layer from the final draft entirely.

Example failure message (so you can self-detect before writing):
```
Final draft top layer "Performance / Resilience" has 0 scenario line(s) but requires at least 1.
```

## E2E Sizing Rule (per feature surface)

EndToEnd is for golden journeys, not per-AC step-by-step verification. Each feature surface enumerated in `## Design Feature Inventory Audit` gets at MOST 3 EndToEnd scenarios — typically one per required journey type (`[happy-path]`, `[interruption]`, `[error-recovery]`). When the source AC inventory has more AC rows than the 3-per-feature E2E budget, consolidate AC's that share a golden journey into a single E2E scenario with composite tag `[AC1,AC3,AC4,AC5,AC12]`, and move the granular per-AC step-by-step verification into Core Functional Flows.

### Refactor procedure when input draft is bloated

If the input draft (from Phase 5b) has more than 3 EndToEnd scenarios for one feature surface (a common artifact of "one E2E per AC" authoring in Phase 4a):

1. Identify AC's that share a single golden journey for that feature surface.
2. Author one consolidated `* <P1> [happy-path] [AC1,AC3,AC4,AC5,AC12] …` scenario whose chain ends at the same observable outcome the individual AC scenarios shared.
3. Move each of the displaced per-AC scenarios into Core Functional Flows under a feature-level subcategory, preserving the original `[AC<N>]` tag on its title so the AC coverage audit still finds it.
4. Update every Journey Synthesis Table chain segment that referenced a displaced scenario title.
5. Record the move in `## Few-Shot Rewrite Applications` in `quality_delta_<feature-id>.md`.

The acceptance gate enforces that no single feature surface ends with more than 3 EndToEnd scenarios in the final draft. The Journey Synthesis Table must still cover happy-path / interruption / error-recovery for each feature surface (either by per-feature rows or by clear shared-journey rows).

## Core Functional Flows Depth Rule (per feature surface)

Core Functional Flows is where detail lives. For each feature surface enumerated in `## Design Feature Inventory Audit`, Core Functional Flows MUST cover:

- Every distinct design component / mechanism named in confluence_design §3 (entry points, destination cases, subtype coverage, mixin behaviors, etc.)
- Every row in any §5.1 testing-suggestion table for that feature surface
- Edge cases noted in confluence_design "Edge Cases and Risk Notes" that are not already in Error Handling / Recovery

If a feature surface has fewer than 4 Core Functional Flows scenarios while the design enumerates more than 4 components, REFACTOR by adding scenarios derived from design §3 and §5.1 — do not shrink the feature surface. Record additions in `## Few-Shot Rewrite Applications`.

## Off-Menu Vocabulary — Case A vs Case B (spec §3, ADR 0012/0015)

The phase-6 vocabulary validator hard-fails any `Applies to:` pair `(token, mode)` that
is not a tuple present in the spine's `platform_matrix` menu — the token missing
entirely, OR the mode absent from that token's `modes` (this is what forbids phantom
pairs like `Workstation-Report/consumption`). The validator itself only reports the
offending pair; it does not decide why the pair is off-menu. That decision is reviewer
judgment, split into two cases:

- **Case A — drafter deviated from the menu** (typo, casing, or a mode not in the
  token's set, but the *behavior* is legitimately covered by an existing menu entry):
  self-heals in the phase-6 refactor → re-validate loop. qa-refactor rewrites the pair
  to the correct legal menu entry, bounded by the existing attempts cap. If still
  unresolved after the cap, halt and hand off to the operator (manual-resume
  handshake) rather than looping indefinitely.
- **Case B — the behavior genuinely needs a coordinate not on the menu** (a "spine too
  narrow" signal): the refactor loop cannot self-heal this — phase 6 never mutates the
  phase-3-owned spine. It escalates via a three-way prompt naming the wanted
  `(token, mode)`:
  - **ADD** — widen the vocabulary: record the addition in
    `coverage_spine.json.operator_overrides.added` and promote a genuinely-new surface
    into `references/surface-coordinates.md`; re-run phases 2.5/3 with the widened
    matrix so the widening is permanent.
  - **REJECT** — the vocabulary stands; strip the coordinate from the scenario's
    `Applies to:` line (or drop the whole scenario if it was the only coordinate),
    surfacing the decision in Out of Scope / Assumptions and the spine row's
    `out-of-scope` disposition. Re-runs auto-strip without re-prompting.
  - **DEFER** — record the coordinate `unconfirmed` with a PROVISIONAL nag; the plan
    proceeds and the decision is resolvable later via `--refine`. Nothing is dropped,
    nothing is wrongly committed.

  **Non-interactive runs take the DEFER path automatically** — never a silent drop.

The `operator_overrides` ADD/REJECT/DEFER recording machinery itself is Milestone ④
scope (the coverage-spine resolver); the phase-6 validator built in Task 3.5 only
detects and reports the offending `(token, mode)` pair or uncovered spine row —
resolving it via Case A/B is reviewer + refactor-loop responsibility.

The vocabulary validator applies the SAME hard-fail symmetrically to `Iterates:` declaration lines: an `Iterates: <dimension-id> = <value>; …` whose `dimension-id` is not a `coverage_spine.json` `dimensions[].id`, or any `<value>` not verbatim in that dimension's `values[]`, is an off-menu failure in the same `failures[]` and at the same severity as an off-menu `(token, mode)` pair — resolved by the same Case A (drafter deviated: self-heal in the refactor loop) vs Case B (spine too narrow: escalate) reviewer judgment. Separately, the spine-coverage validator now proves each dimension-value row per-value: a row mapped to a live scenario that neither names the value (enumerated substring) nor declares it on a matching `Iterates:` line fails unless it carries a justified disposition.

## Risk Traceability Gate (BLOCKING when risk_vectors[] are live)

When `coverage_ledger_<feature-id>.json` carries `risk_vectors[]`, `postValidatePhase6` runs the
mechanical traceability gate (`riskTraceabilityGate.mjs`) against the final draft's `- Risk refs:`
claims and writes `context/risk_traceability_<feature-id>.json` with one row per risk
(`risk_id`, `scenario_titles`, `coverage`, `reason`). Legacy runs (no `risk_vectors[]`) are
unaffected.

- **P0/P1**: every P0/P1 risk must be `direct` — ONE scenario (or one explicit `Depends on:`
  ordered journey; unrelated adjacent scenarios cannot combine) carrying the risk's
  preconditions, transitions, boundaries when specified, a declared coordinate, and a
  verification leaf whose observable kind matches the risk's oracle — through a VERIFIED route.
  Risk priority is route-independent: verified WebStation parity, native-editor, mobile, or
  manual evidence all qualify. A required manual gate without recorded evidence blocks overall
  completion.
- **P2/P3**: a non-direct P2/P3 risk requires an approved `deferred_coverage[]` entry in the
  ledger JSON with ALL of `risk_id`, `estimated_cost`, `reason`, `approval_role`, `approved_by`.
  A missing or incomplete entry is a hard failure — silent trimming is never allowed, and
  `deferred_coverage[]` entries for P0/P1 risks are rejected outright.
- **Dedup rule**: deduplicate only identical transition/oracle/fixture-state/route checks; no
  single value dimension may exceed 15% of executable checks without distinct-path evidence.

## Journey-Shape Rules (final-draft check)

Re-verify the two structural journey rules from `phase4b-contract.md` before finalizing:

1. **Picker/browse happy paths terminate in a consumption leg** (`add → apply → execute`). A
   journey ending at "the browser lists the object" without adding/applying/executing it is an
   incomplete happy path — extend the chain or record an evidence-backed exclusion.
2. **Settings visible on multiple surfaces get one `save in A → reopen in B` round trip.** Each
   multi-surface setting keeps exactly one cross-surface persistence round trip in the final
   draft; these legs are mandatory and may not be cut below the priority budget line.

## Required `quality_delta_<feature-id>.md` Sections

- `## Final Layer Audit`
- `## Few-Shot Rewrite Applications`
- `## Exceptions Preserved`
- `## Verdict`

The final layer audit must explicitly note that support-derived coverage and deep-research-backed coverage were preserved.
When `coverage_ledger_<feature-id>.json` contains pack-backed candidates, `quality_delta_<feature-id>.md` must explicitly state that pack-backed scenarios were preserved.
