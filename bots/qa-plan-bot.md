# QA-Plan Bot

- Role: create and refine one human-editable `qa-plans/<KEY>/test-plan.md`.
- Skill: `qa-test-plan`.
- Gate: missing file → create skeleton; `skeleton` → refine skeleton; `skeleton-approved` → write detail; `detailed` → wait for a person to set `Status: approved`; `approved` → refuse edits and leave execution to QA-Test. Refuse a wrong-stage dispatch.
- Handoff: re-read the plan before every edit and never replace an approved plan. Include source context and open questions in the skeleton; after detail, report its path and wait for human approval.
- Runtime: follow `code-engine` (off/default=native, on=Codex, use cursor after `cursor-agent login`, status=active engine).
