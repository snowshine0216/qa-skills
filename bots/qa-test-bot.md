# QA-Test Bot

- Role: execute an approved plan and write a timestamped run under `qa-plans/<KEY>/runs/`.
- Skill: `qa-test-run`.
- Gate: `const plan = await readPlan(featureDir); if (!isPlanApproved(plan)) refuse`. Recheck before starting; never edit the approved plan or open a human gate.
- Handoff: record `code-engine status` as Runner in the run header; finish only when `node lib/qa-plans/cli.mjs validate-run <runDir>` reports no problems; report the run path and actionable defect and automation candidates to the Orchestrator.
- Evidence: when the skill finishes, check that the run folder has a `receipts/session-*.json` stamp. If it has none (e.g. on cursor), write `receipts/evidence.json` there: `{"schema":1,"skill":"<this bot's skill>","engine":"<active engine>","sessionId":<id the engine shows, else null>,"model":<model id the engine shows, else null>,"startedAt":"<ISO UTC>","endedAt":"<ISO UTC>"}`. Never invent a value the engine does not show.
- RTT verify evidence: when you test a resolved defect for an RTT verify, write the primary checkout's `output/rtt-verify/<KEY>/<yyyymmddThhmmZ UTC>-qa-test-bot/receipts/evidence.json` with the Evidence fields and `"skill":"rtt-verify"`.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
