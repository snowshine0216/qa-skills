---
name: automation-review
description: Review a Jenkins view's failed WDIO jobs into qa-review/v1 cases (stub; V1 in progress).
command: bash skills/automation-review/scripts/run.sh
---

# automation-review (stub)

Work in progress (V1 plan, `docs/2026-11-18-automation-review/tasks/todo.md`). `run` snapshots the
profile's Jenkins views, fetches the consoles of failed, unstable and aborted jobs, extracts one Case
per failed TC, and decides what the rule pack can. Cases still pending go to the
`automation-review-judge` agent: `run` writes the frozen inputs and a spawn manifest, stops at state
`awaiting-judgment`, and prints `SPAWN_MANIFEST:` and `RESUME:`. With nothing pending, or with
`--no-judge`, it renders `report.html` + `review-summary.json` at once (pending cases shown as
`NOT ASSESSED` "pending judgment"). Set `AUTOMATION_REVIEW_QE` to show a QE name in the header.

```bash
bash skills/automation-review/scripts/run.sh run --profile reporteditor [--date YYYY-MM-DD] [--dry-run] [--no-judge]
bash skills/automation-review/scripts/run.sh resume --run <run folder> [--finalize]
bash skills/automation-review/scripts/run.sh --help
```

- Profiles: `skills/automation-review/profiles/<id>.json` (`afternoon`, `reporteditor`).
- Run folder: `<primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/`
  (`QA_SKILLS_MAIN_ROOT` overrides). It holds `run.json`, `snapshot.json`, `cases/*.json` (full
  form, with secrets, never shared), `evidence/`, and `judgment/` (`in/<cluster>.json` public-only
  judge inputs, `manifest.json`, `out/<cluster>.json` written by the judge).
- Jenkins is read only through `skills/jenkins/scripts/jenkins.mjs`, and the profile proxy goes
  only into that child process.
- Output: one JSON line (`apiVersion: automation-review/v1`), then `SPAWN_MANIFEST:` / `RESUME:`
  lines when the run waits for judgment. Exit 0 ok, 1 usage or validation, 2 environment (network,
  lock held).

## At SPAWN_MANIFEST

The script never runs an agent. You dispatch every request in the manifest (in parallel), each
writes its `dispatch.args.output_file`, then you run the printed `RESUME:` command.

- **Claude Code:** one Agent call per request: `subagent_type` = `dispatch.agentName`
  (`automation-review-judge`), `description` = `args.label`, `prompt` = `args.task` verbatim.
- **Copilot:** `runSubagent({ agentName: dispatch.agentName, prompt: args.task })`.
- **Codex:** the matching project role `.codex/agents/<agentName>.toml`, task forwarded verbatim
  (`docs/reference/codex-subagent-dispatch.md`).
- **Grok:** `spawn_subagent({ subagent_type: agentName, prompt: task, description: label })`; pass
  `model` only for `grok-4.5` / `grok-4.6`, never set thinking effort
  (`docs/reference/grok-subagent-dispatch.md`).

`resume` validates every judge output. A missing or invalid output gets one repair round: resume
prints `SPAWN_MANIFEST:` (judgment/repair/manifest.json) and `RESUME:` again; dispatch it the same
way, then resume. Still invalid after that → NOT ASSESSED (guardrail G4). Then guardrails G1–G5,
decisions, and the render (T12). No output at all → exit 1 OUTPUTS_MISSING (dispatch first; nothing
changes). A rendered run is a no-op. `--finalize` (awaiting-repair only) closes an unfinished repair
round: still missing or invalid repair outputs → G4, then decisions and the render. Synthesis
(pattern notes) arrives in T13.
