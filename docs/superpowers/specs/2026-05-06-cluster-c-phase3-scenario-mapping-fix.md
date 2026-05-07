# Cluster C — Phase 3 Scenario Mapping Table column count

**Sources:** `output/qa-plan-orchestrator/BCDA-9155/problems_log.md` P4; `improvement_suggestions.md` #5.
**Subsystem:** Phase 3 prompt + validator. **Severity:** significant.

## Executive summary

**Problem.** Phase 3 prompt does not pin the legacy `## Scenario Mapping Table` column shape. The agent infers a 4-column table (`scenario id | mapped capability | recommended section | priority`). The validator's `extractScenarioRows` calls `extractTableRows(section, 5)` (`skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:218`) and silently drops every row with fewer than 5 cells, so 17 mapping rows evaluate to 0 → a vague "must contain scenario rows" failure. In BCDA-9155 the first attempt cost ~4m 36s and required a manual repair.

**Fix in one line.** Pin the 5-column header verbatim in the Phase 3 prompt **and** improve the validator's diagnostic when rows exist but have too few cells.

**Files touched.**
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase3.mjs:50` — extend the `PRESERVE PRE-SEEDED SECTIONS` paragraph with a worked example for the 5-column legacy table.
- `skills/qa-plan-orchestrator/references/phase3-contract.md` — add a one-line "Validator note: requires 5 cells per row" callout documenting the shape.
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:590-609` — when `mappingSection` contains `|`-rows but `extractScenarioRows` returns 0, push a column-count-mismatch error naming the expected header.
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — new test for the column-count diagnostic.
- `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` (or a new dedicated `phase3Description.test.mjs`) — assert the 5-column header literal is in the prompt build output.

**Acceptance criteria.**
- [ ] New unit test `extractScenarioRows surfaces column-count mismatch` passes.
- [ ] Prompt-build test asserts the literal header `scenario id | mapped candidate | mapped capability | recommended section | priority` is present.
- [ ] Replaying Phase 3 against a BCDA-9155-style fixture produces a 5-column table on the first attempt.
- [ ] Existing `validateCoverageLedger` tests still pass.

**Out of scope.** Phase 3's other tables (`Mandatory Coverage Candidates`, `Scenario Units`) — those already carry worked examples.

## Approaches considered

- **A. Prompt-only fix.** Pin column shape in the prompt; rely on the byte-identical snapshot test to lock the prompt. ⊖ Validator error stays vague when prompt drifts again.
- **B. Validator-only fix.** Lower `minCells` to 4. ⊖ Loses the semantic check on cell shape; downstream parsing of `cells[0]` works but column meaning is no longer enforced.
- **C. Both (recommended).** Pin in prompt **and** add a column-count diagnostic to the validator. ⊕ Aligns prompt and validator; the next regression failure mode is a clear error naming the missing column.

## TDD step list

1. **RED** — add test `extractScenarioRows surfaces column-count mismatch when 4-cell rows present` to `qaPlanValidators.test.mjs`. Feed a 4-column `## Scenario Mapping Table` with three rows; assert the failure message contains `5 cells` and the literal header `scenario id | mapped candidate | mapped capability | recommended section | priority`.
2. **GREEN** — in `validateCoverageLedger`, before the existing zero-row branch, count raw `|`-rows in `mappingSection`. If raw > 0 and `extractScenarioRows` returns 0, push the new column-count error.
3. **RED** — add test `phase3 prompt pins Scenario Mapping Table column shape`. Assert `buildPhase3Description` output contains the literal header above.
4. **GREEN** — extend the `PRESERVE PRE-SEEDED SECTIONS` block in `phase3.mjs` with a worked example mirroring the existing examples for `## Mandatory Coverage Candidates` and `## Scenario Units`.
5. **REFACTOR** — bring `references/phase3-contract.md` in sync; add the validator-note callout.
6. Update the byte-identical snapshot fixture if it exists.

## Regression coverage

- Existing `validateCoverageLedger` cases (zero-row, missing-candidate, explicit-none) must still pass.
- The byte-identical snapshot test in `phaseDescriptions.byteIdentical.test.mjs` may need a regenerated snapshot; update both file and snapshot together.

## Rollout

1. Land prompt change (step 4) and contract doc (step 5) first; this alone reduces 4-column emissions on most subsequent runs.
2. Land validator diagnostic (step 2) second so legacy fixtures or operator-pasted plans still hit a clear error rather than an opaque one.
3. Manual verification: replay the BCDA-9155 fixture's Phase 3 and confirm a single-attempt pass.
