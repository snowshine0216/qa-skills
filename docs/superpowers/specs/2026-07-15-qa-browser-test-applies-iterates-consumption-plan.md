<!-- Plan structure for the plan gate (CLAUDE.md SOP step 2). -->

# Plan: qa-browser-test consumes `Applies to:` / `Iterates:` — planner enrichment end-to-end

## Context (required)

qa-plan-orchestrator plans are now structural: every scenario carries an `Applies to:`
surface×mode matrix (ADR 0012/0015) and optionally `Iterates:` declared dimension values
(ADR 0018). Live examples:

- `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` — 77 scenarios, 77 `Applies to:`, 48 `Iterates:`
- `output/qa-plan-orchestrator/BCIN-8171/qa_plan_final.md` — 59 scenarios, 51 `Applies to:`, 22 `Iterates:`

What qa-browser-test already does:

- `scripts/lib/parseQaPlan.mjs:201-222` parses both grammars into `scenario.matrix[]`
  ({surface, mode}) and `scenario.iterates[]` ({dimension, values[]}), lenient per ADR 0012.
  The file header explicitly declares per-value execution a **consumer responsibility, not
  implemented** (`parseQaPlan.mjs:32-33`); ADR 0018 says the same.
- `scripts/lib/testPlanBuilder.mjs:22-27` expands the matrix (`matrixExpansion.mjs`) into
  "Execution units" context lines in the Stage-3 planner prompt, and non-browser platforms
  become the `## Manual Execution` section (`testPlanBuilder.mjs:59-79`).

The gaps (why coverage silently drops):

1. **`iterates` never reaches the planner.** `formatScenarioSummary`
   (`testPlanBuilder.mjs:45-54`) renders steps + execution units only. Multi-value
   declarations exist *only* on the `Iterates:` line — e.g. BCIN-8337:219
   `Iterates: grid-metric-position-columns = top; middle; bottom` whose step text covers
   only "top"; BCIN-8171:80 declares 8 object types. Those values are silently lost.
2. **No output contract.** The planner prompt shows browser-executable execution units as
   context but no rule says what to *do* with them; `qa-test-planner.agent.md` only has
   Manual Execution awareness.
3. **Downstream is blind.** `parseTestProgress.mjs:38` `SECTION_KEYS =
   [Status, Uses, Steps, Expected, Notes]` — an unknown `**Iterates:**` line written after
   `**Uses:**` would be appended into the Uses buffer and *corrupt* `uses[]`
   (`parseUsesBlock` filters non-bullet lines once multi-line). `buildScenarioPrompt`
   (`scenarioRunner.mjs:160`) forwards only id/title/priority/steps. `reviewRubrics.mjs`
   has no criterion checking declared values, and `formatReviewPrompt` never sees the
   declarations, so a planner that drops values passes Stage-4 review.

Goal: the Stage-3 planner consumes both grammars and **enriches** them — each declared
value becomes a concrete, named-fixture step; each browser-executable surface/mode unit is
visibly covered — and Stages 4/6 can see and enforce that.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| D1 Enrichment shape | One `### scenario-NN` per plan scenario (count invariant kept); per-value coverage expressed as steps *inside* the scenario | Per-unit/per-value scenario explosion (77 → 300+ dispatch units) | Low-med — prompt-rule rewrite + scenario-count invariant change. ADR 0018 already rejected per-value enumeration for the same blow-up reason; staying aligned. |
| D2 Applies-to browser units | Primary surface gets full steps; each additional browser unit gets one compressed "repeat key assertion on `<surface>/<mode>`" verification step | (a) Full step group per surface (~4× execution time on BCIN-8337); (b) metadata-only, no steps | Low — planner rule text only. **This is the main depth-bar call for the operator.** |
| D3 Metadata carrier | New `**Applies to:**` / `**Iterates:**` lines in each scenario block (machine-readable, verbatim echo) *plus* enriched steps | Steps-only (reviewer/executor get no structured view) | Low-med — SECTION_KEYS + parser tests. |
| D4 Reviewer ground truth | Declarations block derived deterministically from `parseQaPlan` output injected into the review prompt | Trust the `**Iterates:**` echo inside test_progress.md (self-grading) | Low — prompt-builder signature change. |
| D5 Rubric shape | New `iterates_coverage` criterion, weight 10 (take 5 from `coverage_completeness` 25→20, 5 from `step_specificity` 20→15) | Fold into `coverage_completeness` description | Low. |

## Assumptions & open questions (required)

- **A1** — Stage-2 `qa-dep-classifier` reads the raw plan (incl. Pre-Requisites), so fixtures
  covering iterated values (e.g. `RPT_ColMetricAllDataTypes`) already land in
  `objects_to_create.json`. If a declared value has no plausible fixture, the planner must
  keep the value's step and flag the missing fixture in **Notes:** — never invent objects,
  never silently drop the value.
- **A2** — No qa-plan-orchestrator changes; qa-browser-test stays decoupled from QPO run
  artifacts (ADR 0015 boundary).
- **A3** — Stage-6 `result.json` schema unchanged: per-value granularity comes free because
  values become steps (`steps[]` already reports pass/fail per step).
- **Q1 (blocks nothing, flips D2)** — Is primary-surface-plus-compressed-check the right
  execution depth, or must every browser-executable Applies-to unit get full step groups?
  Default: compressed.
- **Q2** — Should the reconciler/progress writers ever rewrite the new metadata lines? Plan
  assumes no (they patch Status/checkboxes in place); Task 2 adds a pin test.

## Steps

Implementation branch: `feat/qa-browser-test-iterates-consumption` (worktree discipline).
TDD per task: failing test first. All test paths under `skills/qa-browser-test/scripts/test/`.

**Task 1 — Shared grammar helpers.**
Extract/export `parseIteratesLine` + `parseMatrixLine` from `parseQaPlan.mjs` (or a tiny
`planGrammar.mjs`) so parseTestProgress can reuse them verbatim.
Files: `scripts/lib/parseQaPlan.mjs` (+ maybe `scripts/lib/planGrammar.mjs`).
Verify: existing `parseQaPlan*.test.mjs` stay green; new export unit tests.

**Task 2 — parseTestProgress: recognize the new lines.**
`SECTION_KEYS` += `'Applies to'`, `'Iterates'`; `buildScenario` emits `applies_to[]`
({surface, mode}) and `iterates[]` ({dimension, values[]}); absent lines → `[]`.
Regression pins: (a) `uses[]` NOT polluted when new lines follow `**Uses:**`; (b) legacy
files parse byte-identically; (c) reconciler round-trip (`progressReconciler`) preserves the
new lines.
Files: `scripts/lib/parseTestProgress.mjs`; tests `parseTestProgress.test.mjs`,
`progressReconciler.test.mjs`.

**Task 3 — testPlanBuilder: feed the planner and demand enrichment.**
- `formatIteratesLines(scenario)` → `Iterates (declared values — EVERY value must be
  exercised by a concrete step): <dimension> = v1; v2; …` appended in
  `formatScenarioSummary` (flows to both `buildTestPlanPrompt` and `buildRewritePrompt`).
- New MANDATORY RULES (both prompts + `scenarioTemplate`):
  8. Each scenario block carries `**Applies to:**` (browser-executable units only, verbatim
     `surface/mode` tokens) and `**Iterates:**` (verbatim `dimension = values`) lines after
     `**Uses:**`.
  9. For every declared Iterates value: ≥1 step that names the exact fixture/control from
     the Dependencies section and states that value's expected result. Missing fixture →
     keep step, flag in **Notes:** (A1).
  10. Primary surface steps in full; one compressed verification step per additional
     browser unit (D2).
Files: `scripts/lib/testPlanBuilder.mjs`; tests `testPlanBuilder.test.mjs` + new
`testPlanBuilderIterates.test.mjs` (multi-value case pinned on the
`top; middle; bottom` fixture shape, inline per `matrixExpansion.bcin8337.test.mjs`
convention).

**Task 4 — scenarioRunner: forward declarations to the executor.**
`buildScenarioPrompt` gains a `## Declared coverage` block (rendered only when
`applies_to`/`iterates` non-empty) instructing the executor that every listed value must be
exercised and reflected in per-step results.
Files: `scripts/lib/scenarioRunner.mjs`; tests `scenarioRunner` suite +
`runStageExecutionUsesTestProgress.test.mjs`.

**Task 5 — Review loop enforcement.**
- `reviewRubrics.mjs`: add `iterates_coverage` (weight 10; rebalance per D5; weights sum
  pinned to 100 by test). Description: "Every declared Iterates value and every
  browser-executable Applies-to unit is exercised by at least one concrete step."
- `formatReviewPrompt` gains a declarations block built from the *parsed QA plan* (D4):
  `scenario-NN → Applies to …; Iterates dimension = values`. Wire through
  `reviewPromptBuilder.mjs` / `runStage.mjs` call sites.
Files: `scripts/lib/reviewRubrics.mjs`, `scripts/lib/reviewPromptBuilder.mjs`,
`scripts/lib/runStage.mjs`; tests `reviewRubrics.test.mjs`, `reviewPromptBuilder.test.mjs`,
`runStageReviewLoop.test.mjs`.

**Task 6 — Agent files, templates, SKILL.md.**
- `qa-test-planner.agent.md` (BOTH `.claude/agents/` and `.github/agents/` mirrors): new
  "Applies to / Iterates awareness" section mirroring rules 8–10; scenario format block
  updated. Pin with a clause test like `agentTestPlannerManualExecutionClause.test.mjs`.
- `qa-test-reviewer.agent.md` (both mirrors): mention the 7th rubric.
- `templates/test_progress.md`: document the new scenario-block lines.
- `SKILL.md`: one-line note on Stage 3/4 rows.

**Task 7 — End-to-end fixture test + real-plan smoke.**
Inline BCIN-8337-shaped fixture (scenario with 4 browser units + `Iterates: … = top;
middle; bottom`) → `parseQaPlan` → `buildTestPlanPrompt` asserts all three values and the
mandatory-rule text appear. Guarded (existsSync) smoke against the real
`output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` when present.

## Verification (required)

1. `cd skills/qa-browser-test && npm test` — full vitest suite green (new + regression pins).
2. **Self-test (SOP step 5):** build the real Stage-3 prompt from BCIN-8337's plan +
   its `objects_to_create.json`, spawn the `qa-test-planner` subagent, then assert on the
   produced `test_progress.md`: exactly 77 `### scenario-` sections; `**Iterates:**` present
   on the 48 declaring scenarios; `grep -c "top\|middle\|bottom"` covers all three placement
   values as steps; `**Applies to:**` lists browser units only. Then run `qa-test-reviewer`
   on it and confirm `iterates_coverage` is scored.
3. `parseTestProgress` round-trip on the generated file: `uses[]` clean, `iterates[]`
   populated, reconciler no-op preserves metadata lines.
4. NUL-byte gate on every authored file: `tr -cd '\000' < file | wc -c` → 0.

## Out of scope (required)

- Any qa-plan-orchestrator change (drafter, validator, judge). The BCIN-8337 recall
  residual is a QPO-side issue and stays OPEN independently.
- Per-value or per-surface scenario explosion into separate dispatch units (rejected, D1).
- Stage-6 `result.json` schema changes (A3).
- Stage-2 fixture-vs-value audit tooling (candidate follow-up: warn when an Iterates value
  has no matching fixture in `objects_to_create.json`).
- Manual Execution semantics — unchanged; non-browser units keep flowing to
  `## Manual Execution` verbatim.
