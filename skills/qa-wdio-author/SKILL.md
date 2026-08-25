---
name: qa-wdio-author
disable-model-invocation: true
description: Author Library WDIO from a QA plan into web-dossier/tests/wdio, with halt/resume and Tracer local+CI green gates.
command: bash skills/qa-wdio-author/scripts/run.sh
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, stop and read
`${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` before anything else.

# qa-wdio-author

Authors Library WDIO from a QPO `qa_plan_final.md` into a **skill-managed** web-dossier
worktree (never the Documents `m2021` checkout). Halt/resume is CLI. Tracer local-green
and CI-green are the gates; the operator merges PRs.

Halt taxonomy: [references/halt.md](references/halt.md). Stage legend:
[references/stage-legend.md](references/stage-legend.md). Local-green:
[references/local-green.md](references/local-green.md). CI-green:
[references/ci-green.md](references/ci-green.md). Proving-run blockers (Jenkins
Binding, ConfigFile reset, folder More-menu, folder-tree scroll):
[references/proving-run-blockers.md](references/proving-run-blockers.md). Author
spawn (Stage 4) uses orchestrator dispatch; see
[Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md).

## Usage

```bash
bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env u6btx|pq2sm] \
  --qa-plan <path> --automation-user <name> [--ineligible-user <name>] \
  [--bind-map <path>] [--ci-job <name>] [--request-file <path>] \
  [--resume] [--run-id <id>] [--approve-plan]
```

- `FEATURE` is required (usage exit **1** if missing).
- `--env` defaults to `u6btx`. Unknown tokens are usage exit **1**. No free-form URL.
- Operator-ask halt: exit **5**. Re-enter with `--resume` (and `--run-id` if needed).
- `--approve-plan` before the plan halt is usage exit **1**.
- Resolve-run refusal (fresh start over an unfinalized run, ambiguous resume): exit **3**.
- Always pass `--request-file` with the operator's verbatim request; omit it and `run.json`
  records `operator_request_capture`.

## Stages (A1–A10)

| Label | Stage | What it does |
|---|---|---|
| A1 | `init` | Mint the managed run; write `run.json` + `task.json`. |
| A2 | `inputs` | Resolve env (default `u6btx`), `--qa-plan`, `--automation-user`, and `--ineligible-user` when privilege-hide is in the plan. First-wins after validation. Halt if unconfirmed. |
| A3 | `bind` | Validate `--bind-map` then persist `bind_map.json`. Invalid maps are not stamped. Never create objects. |
| A4 | `plan` | Write `automation_plan.md` in the standing schema; halt `plan-unconfirmed` until `--approve-plan` matches `PLAN_DIGEST` of those bytes. |
| A5 | `author` | Write WDIO files into the managed worktree; may emit `SPAWN_MANIFEST:`. |
| A6 | `local_run` | Local WDIO green gate. Local-red is exit **3** (not a halt); `pr`…`finalize` stay pending. |
| A7 | `pr` | Open the web-dossier PR titled `BCED-5250; add library item-info description tracer` against `--base m2021` on branch `BCED-5250-item-info-description`. No `bohu_mstr` assignee. |
| A8 | `ci_job` | Halt until `--ci-job` names a matching leaf. Writes `halt_ci_job.md`. |
| A9 | `ci_run` | One `web_dossier_ci` trigger; CI-green is this POST's SUCCESS + ParametersAction identity. CI-red is exit **3** (no halt). |
| A10 | `finalize` | After CI-green only: `run_report.json` + durable twin + `finalized_at`. |

## Halt / resume

Every operator-ask prints `HALT_REASON:` and `NEXT_ACTION:` and writes `halt_<stage>.md`.
Resume with the printed command. Details: [references/halt.md](references/halt.md).

## Orchestrator loop

`author` may print `SPAWN_MANIFEST: <path>` and exit 0 with cost left open.

1. Read the manifest. `dispatch.agentName` is `implementer`. Forward `args.task` **verbatim**.
2. On Grok: `spawn_subagent({ subagent_type: agentName, prompt: task })`. Pass `model` only when the parent slug is `grok-4.5` or `grok-4.6`. Never pass haiku/sonnet/opus. Do not set thinking effort. See [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md).
3. Write the parent-attested receipt at `dispatch_receipt_path` when present (same Grok dispatch doc).
4. After the required WDIO files exist, re-run with `--resume`. Close is the WDIO files (eligible + privilege specs, `api/objectDescription.js`, and InfoWindow/ListView containing `library-item-info-edit-description`). The `output_file` receipt is the live implementer handshake artifact, not the skill gate. Do not re-spawn.
5. `TEST_SPAWN_OUTPUT_MODE=materialize` copies fixture specs/PO/API into the worktree, then `--resume` closes without re-spawn.
6. After `author` closes, `local_run` then `pr` run in-process. Local-red / git-gh fail is exit **3** (no `HALT_REASON:`). After green `pr` the next halt is `ci_job` (`halt_ci_job.md`). There is no skip-CI path.
7. CI-red (`ci_run`) is exit **3** with no `HALT_REASON:` and does not finalize. Finalize runs only after CI-green and writes `run_report.json`.

## Output

```
<primary-checkout>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/
├── run.json
├── task.json               ← first-wins fields after validation
├── cost_events.jsonl
├── trace.jsonl
├── halt_inputs.md          ← inputs-unconfirmed (missing / bad basename / unreadable plan)
├── halt_bind.md            ← bind-unconfirmed (missing or invalid map + empty skeleton)
├── bind_map.json           ← copy of a valid map (canonical uppercase ids)
├── automation_plan.md      ← standing schema; `--approve-plan` attests these bytes
├── halt_plan.md            ← plan-unconfirmed + PLAN_DIGEST + inlined plan
├── spawn_manifest_author.json  ← implementer dispatch (`author`)
├── author_spawn_receipt.json   ← implementer lists WDIO paths written
├── author-diff.txt             ← name-only worktree diff vs origin/m2021 (+ untracked)
├── local-run-command.txt       ← operator-visible local-green command (password empty)
├── pr.json                     ← opened web-dossier PR (url, title, base, branch, head)
├── halt_ci_job.md              ← ci-job-unconfirmed (missing name or must-match fail)
├── ci_trigger.json             ← this POST's queueUrl + job + buildNumber (no Password)
└── run_report.json             ← written at finalize after CI-green
```

WDIO files go in the skill-managed worktree (`QA_WDIO_WORKTREE`, default
`~/.grok/worktrees/web-dossier/BCED-5250-item-info-description`), never the
Documents `m2021` checkout.

`--qa-plan` / `--automation-user` / `--ineligible-user` / `--bind-map` / `--ci-job`
first-wins persist into `task.json` only after validation. An invalid bind map is
not stamped and `bind_map.json` is not written. A must-match-fail `--ci-job` is not
stamped. Env defaults to `u6btx` and does not halt.

The run root is the **primary checkout** (`QA_SKILLS_MAIN_ROOT` override). A Grok/Codex/Claude
managed clone is not the data root. `QA_WDIO_RUN_DIR` is an unmanaged override.

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-wdio-author" "success" --source "skill-tool" 2>/dev/null || true
```

Replace `success` with `error` or `unknown` as appropriate.
