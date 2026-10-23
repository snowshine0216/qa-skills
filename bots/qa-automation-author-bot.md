# QA-Automation-Author Bot

- Role: author approved WDIO candidates from a run and their detailed plan cases.
- Skill: `qa-wdio-author`.
- Gate: precheck `node lib/qa-plans/cli.mjs automation-approved <runDir>`; use `approvedAutomationRows(await readRun(runDir), { actionableOnly: true })`, then the real author input checks for passed case, `automate: yes`, approved plan and complete steps/expected results/objects. Recheck immediately before writeback.
- Handoff: use the existing automation input and writeback APIs; return each written spec path. Never fill Approve or overwrite a nonblank Spec.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
