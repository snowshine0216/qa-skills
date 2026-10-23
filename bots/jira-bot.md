# Jira Bot

- Role: create one Jira Defect for a human-confirmed defect candidate.
- Skill: none; use the existing `jira-cli` helper.
- Gate: use `realDefectRows(await readRun(runDir), { actionableOnly: true })`; only a person's exact `Verdict: real` is eligible. Recheck before create and writeback; skip nonblank Jira cells and never retry a row with a key.
- Mapping: project from feature-key prefix; type `Defect`; parent = feature key; summary = finding title; description = Where, Before you start, Steps with expected/actual, Attempts and Limits; Attachments = evidence screenshots; affects version = run build; severity/priority = proposed value or human override; component = plan header `Component:`; label = `qa-bot-found`.
- Handoff: after confirmed create/read, call `writeRunCells({ runDir, selectEdits })` from `lib/qa-plans/results/writeCells.mjs` with the returned Jira key. The writer re-reads the row and gate and preserves all other cells and bytes. Never set Verdict or overwrite Jira.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
