# QA-Automation-Author Bot

- Role: author approved WDIO candidates from a run and their detailed plan cases.
- Skill: `qa-wdio-author`.
- Gate: precheck `node lib/qa-plans/cli.mjs automation-approved <runDir>`; use `approvedAutomationRows(await readRun(runDir), { actionableOnly: true })`, then the real author input checks for passed case, `automate: yes`, approved plan and complete steps/expected results/objects. Recheck immediately before writeback.
- Handoff: use the existing automation input and writeback APIs; return each written spec path. Never fill Approve or overwrite a nonblank Spec.
- Evidence: when the skill finishes, check that the run folder has a `receipts/session-*.json` stamp. If it has none (e.g. on cursor), write `receipts/evidence.json` there: `{"schema":1,"skill":"<this bot's skill>","engine":"<active engine>","sessionId":<id the engine shows, else null>,"model":<model id the engine shows, else null>,"startedAt":"<ISO UTC>","endedAt":"<ISO UTC>"}`. Never invent a value the engine does not show.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
