# Item 005 — Implementation plan

## Files touched

- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — add `formatStructuredHalt`, modify `runValidations` to write artifacts + throw structured error, modify the two "draft differs" sites.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` — reference `validator_feedback_phase4a_<featureId>.md`.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs` — same for phase 4b.
- `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` — add tests for the helper + the artifact write.

## Steps

1. **runPhase.mjs**: add a pure helper near the top:
   ```js
   function formatStructuredHalt({ phaseId, reason, expectedInput, expectedOutput, nextAction, failures = [] }) {
     const lines = [
       `HALT_REASON: ${reason}`,
       `PHASE: ${phaseId}`,
     ]
     if (expectedInput) lines.push(`EXPECTED_INPUT: ${expectedInput}`)
     if (expectedOutput) lines.push(`EXPECTED_OUTPUT: ${expectedOutput}`)
     if (nextAction) lines.push(`NEXT_ACTION: ${nextAction}`)
     if (failures.length > 0) {
       lines.push('', 'VALIDATOR_FAILURES:')
       for (const failure of failures) lines.push(`  - ${failure}`)
     }
     return lines.join('\n')
   }
   ```
2. Modify `runValidations` so when there's a failure:
   - Compose the structured halt message: reason `validation-failed`, phaseId, optional expected paths if available, nextAction = "Address the validator failures listed below, re-run with --resume", failures = the collected failures list.
   - Write `context/validator_feedback_<phase>_<featureId>.md` containing the failures (markdown bullets).
   - Write `halt_<phase>.md` at the run-dir root containing the structured halt.
   - Throw `new Error(<structuredHalt>)`.
   - The featureId is derivable from runDir by reading the task.json (or pass it in). Easiest: read `task.json` once at the start of runValidations to get featureId.
3. Modify the two "draft differs" sites to call `formatStructuredHalt` with reason `phaseXa-no-diff` / `phaseXb-no-diff` and an explicit `EXPECTED_OUTPUT must differ from EXPECTED_INPUT` rationale.
4. Update phase4a.mjs / phase4b.mjs to add a paragraph: "If a previous attempt at this phase failed validation, you'll find the validator's failure list at `${runDir}/context/validator_feedback_phase4{a,b}_${featureId}.md`. Read it before authoring this round's draft and fix every listed issue."
5. Tests:
   - `formatStructuredHalt` produces the expected shape.
   - `runValidations` with a failing check writes both files and throws with the structured message.

## Verification

- `npm test` exits 0.

## Adversarial check

A second `--resume` after a 4a validation failure should find the validator_feedback file already on disk and the agent should fix the listed issues. (Hard to assert in unit tests; covered by the BCED-4819 dry-run downstream of this autodev run.)
