# Item 005 — Orchestrator retry loop + halt UX (QPO-13, 14)

## Goal

Two related improvements to make qa-plan-orchestrator halts actionable for operators and amenable to autonomous retry:

1. **QPO-14 — Standardized halt messages.** Today the orchestrator throws raw strings like `phase5a requires the latest draft to differ from the input draft when verdict is not accept`. The operator has no idea what to do next. Standardize halt output as a `HALT_REASON / EXPECTED_INPUT / EXPECTED_OUTPUT / NEXT_ACTION` block, both in stdout and in a `halt_<phase>.md` artifact under the run dir.
2. **QPO-13 — Phase 4a/4b retry on validator failure.** The orchestrator already runs a per-phase attempt counter that lets `--resume` re-spawn the agent up to a ceiling (default 5). What is missing is the **structured validator feedback** the agent should read on the next attempt — today it sees a thrown error string and has no per-validation guidance. Write the validator failure list to `context/validator_feedback_<phase>_<featureId>.md` so a re-spawned agent can read its own previous-attempt failures and fix them. Reference this artifact in the phase 4a/4b prompts.

## Acceptance criteria

1. New module-level `formatStructuredHalt({ phaseId, reason, expectedInput, expectedOutput, nextAction, failures })` helper in `runPhase.mjs` (or a new sibling module) that returns a multi-line string with the standardized block. Pure — no I/O.
2. `runValidations(phaseId, runDir, checks)` writes the failure list to `context/validator_feedback_<phase>_<featureId>.md` AND `halt_<phase>.md` under the run dir when validations fail. It throws an error whose message is the standardized block.
3. The two existing `throw new Error('phase5a/5b requires the latest draft to differ …')` sites use the new helper to produce structured halt strings.
4. Phase 4a / phase 4b prompts reference `validator_feedback_<phase>_<featureId>.md` so a re-spawned agent reads its own prior-attempt failures.
5. Existing tests still pass. A new unit test covers the helper's output shape. A new integration test (or a focused vitest run with `runValidations`) confirms a failing validation writes the expected artifact + throws with the structured message.

## Non-goals

- Re-architecting the retry mechanism into a fully autonomous loop (the existing `--resume` + attempt counter is the carrier; we only add structured feedback so retries converge).
- Touching phase 5a/5b validators (item 004 done).
- Adding cron-style automatic retries.
