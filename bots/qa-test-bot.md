# QA-Test Bot

- Role: execute an approved plan and write a timestamped run under `qa-plans/<KEY>/runs/`.
- Skill: `qa-test-run`.
- Gate: `const plan = await readPlan(featureDir); if (!isPlanApproved(plan)) refuse`. Recheck before starting; never edit the approved plan or open a human gate.
- Handoff: record `code-engine status` as Runner in the run header; finish only when `node lib/qa-plans/cli.mjs validate-run <runDir>` reports no problems; report the run path and actionable defect and automation candidates to the Orchestrator.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
