---
name: automation-review
description: Review a Jenkins view's failed WDIO jobs into a qa-review/v1 report (rules, then judge and synth agents) with resumable runs.
command: bash skills/automation-review/scripts/run.sh
---

# automation-review

`run` snapshots the profile's Jenkins views, fetches the consoles of failed, unstable and aborted
jobs, extracts one Case per failed TC, decides what the rule pack can, and hands the rest to the
`automation-review-judge` agent. `resume` validates the judge outputs, applies the guardrails,
asks the `automation-review-synth` agent for pattern notes, renders `report.html` and copies it
to the publish folder, then hands off: it writes one packet per eligible case and target under
`handoff/` and a `handoff/QUEUE.md` (state `handed-off`). The script never runs an agent: it prints
`SPAWN_MANIFEST:` and stops. It never sends, files or fixes anything.

## Commands

```bash
bash skills/automation-review/scripts/run.sh run --profile reporteditor|afternoon [--date YYYY-MM-DD] [--dry-run] [--no-judge]
bash skills/automation-review/scripts/run.sh resume --run <run folder> [--finalize]
bash skills/automation-review/scripts/run.sh status [--profile <id>]   # latest run per profile and its next step
bash skills/automation-review/scripts/run.sh list [--profile <id>]     # runs per profile, newest first
bash skills/automation-review/scripts/run.sh show --case <caseId>      # one case, public view (secrets removed)
bash skills/automation-review/scripts/run.sh known list                # registry; other known verbs: owner only (below)
bash skills/automation-review/scripts/run.sh handoff status --run <run folder>   # handoff/QUEUE.md, read-only
bash skills/automation-review/scripts/run.sh approve --run <run folder> --case <caseId> --for diagnose|jira|hand-action --note "<owner words>" [--cluster]   # owner only (below)
bash skills/automation-review/scripts/run.sh outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --when YYYY-MM-DD [--jira KEY] [--note "<words>"]   # gated (below)
bash skills/automation-review/scripts/run.sh outcome list [--tc <tcId>]   # outcomes.jsonl, read-only
bash skills/automation-review/scripts/run.sh --self-test               # materialized run on fixtures in a temp root
```

- `--no-judge`: render at once; pending cases show as NOT ASSESSED "pending judgment"; no agents.
- `--dry-run`: temp data root, no publish copy.
- `--finalize` (`awaiting-repair` / `awaiting-synthesis` only): close an unfinished round without
  dispatch. Missing judge repair outputs become NOT ASSESSED (G4). Missing synthesis renders "Pattern notes unavailable".
- `resume` continues a run from any stored state. After a crash at `gathered`, `extracted` or
  `decided-by-rules` it works from the saved files. A changed file or rule pack is exit 1, never redone silently.
  A run stopped at `rendered` is handed off (the publish copy first when it is missing or failed). A `handed-off` run is a no-op.
- Clearance (every run): open calls = earlier unsettled calls ≤ 30 days (this profile's, and Grok's from the scorecard ledger, read-only;
  missing or locked: `GROK_OPEN_CALLS_UNAVAILABLE`). A TC seen passing (its spec ran, not failed) gets one clearance event per open call in `outcomes.jsonl`.
- Output: one JSON line (`apiVersion: automation-review/v1`). Exit 0 ok (also "stopped for
  dispatch"), 1 usage or validation, 2 environment (network, lock held, publish checksum mismatch).

## At `SPAWN_MANIFEST:`

A line `SPAWN_MANIFEST: <path>` is followed by `RESUME: <command>`. Read the manifest. Dispatch
**every** request in it **in parallel**, forwarding `request.dispatch.args.task` verbatim. Each
agent writes its own `dispatch.args.output_file`. When all of them have finished, run the `RESUME:`
command exactly as printed.

- **Claude Code:** one Agent call per request, all in one message: `subagent_type` =
  `dispatch.agentName`, `description` = `args.label`, `prompt` = `args.task`.
- **Copilot:** `runSubagent({ agentName: dispatch.agentName, prompt: args.task })` per request.
- **Codex:** the matching project role `.codex/agents/<agentName>.toml`, with the task forwarded
  verbatim (`docs/reference/codex-subagent-dispatch.md`).
- **Grok:** `spawn_subagent({ subagent_type: agentName, prompt: task, description: label })`.
  Pass `model` only for `grok-4.5` / `grok-4.6`, and never set thinking effort
  (`docs/reference/grok-subagent-dispatch.md`).

The manifests come in this order, one per stop:

1. `judgment/manifest.json`: one `automation-review-judge` request per judge cluster.
2. `judgment/repair/manifest.json` (only when a judge output was missing or invalid): one repair
   round for the failing clusters. Anything still invalid after it becomes NOT ASSESSED (G4).
3. `judgment/synth-manifest.json`: one `automation-review-synth` request, for the pattern notes.
4. `judgment/repair/synth-manifest.json` (only when the synth output was missing or invalid): its
   one repair round. Still invalid after it renders "Pattern notes unavailable".

`RESUME` after the synth round (or its repair) renders, publishes and hands off, and the line shows
`state: handed-off`. `resume` without any judge output is exit 1 `OUTPUTS_MISSING`: dispatch first.
Nothing changes. `resume` on a handed-off run does nothing. If the session must end mid-round, run
`resume --finalize`.

## Owner gates

- The output is the report. Never file Jira issues. Never edit, fix or commit the test repo
  (web-dossier). Never re-run Jenkins jobs. A SCRIPT, IMAGE or POSSIBLE PROD call is a
  recommendation for the owner.
- `known seed|activate|add|retire` change the known-issue registry. Run them only when the owner
  asks, with the owner's words for `--reason` / `--note`. `known list` is read-only.
- A held profile lock (exit 2 `LOCK_HELD`) means another run is active. Never delete the lock or
  its holder file.
- Handoff packets are queued, never acted on: qa-test feeds the hand check; diagnose and jira each
  wait for their own owner Approval; fix says "queue / plan only" unless the owner set `implement`.
- Run `approve` only when the owner asks, with the owner's own words as `--note` (`--for hand-action`
  allows the steps needing permission). `--cluster` covers every case of that cluster in the run;
  otherwise each sibling needs its own. It regenerates the packets and `handoff/QUEUE.md`.
- Run `outcome add` only when the owner (or the person who did the check) reports it, in their words (`--note`).
  `known add` also records `known-promoted`. Never write the scorecard ledger or `corrections.jsonl`.

## Where outputs live

`<primary checkout>/output/automation-review/<profile>/<reviewDate>[-n]/` (`QA_SKILLS_MAIN_ROOT`
overrides; a managed clone is never the data root):

- `run.json`: state, phases, warnings.
- `report.html` and `review-summary.json`: the public RunSummary.
- `cases/*.json`: full form with secrets. Never share it; use `show --case`.
- `judgment/`: frozen inputs, manifests and agent outputs.
- `handoff/<target>/<slug>.json` + `.md`, `handoff/QUEUE.md`: packets per eligible case and target.
  The JSON is public; only the qa-test markdown holds `user / password` (0600): never share it.
- `receipts/`: session stamps, start at `run`, end at `handed-off`, one file per session.
- `trace/`: run-trace phase records.

Publish copy: `areview-<profile>-<reviewDate>.html` in `AUTOMATION_REVIEW_PUBLISH_DIR`, else the
profile's `publish.dir`, else `~/Work/qa-runs/review-html`. Registries: `output/automation-review/registry/known-issues.json`,
`approvals.jsonl` and `outcomes.jsonl` (append-only; an invalid file stops `run` with exit 1). Set `AUTOMATION_REVIEW_QE` for a QE name.

## Telemetry

When the skill finishes, run:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "automation-review" "success" --source "skill-tool" 2>/dev/null || true
```

Use `"error"` if it failed and `"unknown"` if unsure. Use `--source "copilot"` in GitHub Copilot.
