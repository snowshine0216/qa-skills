Purpose: Open, trace and close the defect-verify run folder when you confirm a defect fix with
`strategy-test`, so every step's time, tokens and cost are recorded and the harness scorecard can
price the session.
**Related:** [../workflows/issue-confirmation.md](../workflows/issue-confirmation.md), [../../defect-verify/SKILL.md](../../defect-verify/SKILL.md)

# Defect-verify receipt

Applies whenever the run verifies a defect fix for `defect-verify` (Ready For Validation / fix
confirmation). A standalone issue confirmation uses `output/strategy-test/<KEY>/<run>/` instead
(see the workflow); other strategy-test runs skip this topic.

## Start: create the run folder and stamp

```bash
bash skills/defect-verify/scripts/run.sh start BCIN-1234
# RUN_DIR=/…/qa-skills/output/defect-verify/BCIN-1234/20261121T0900Z-claude
```

`start` always resolves the **primary checkout** (`QA_SKILLS_MAIN_ROOT` overrides it), never a
managed clone (`.claude/` / `.codex/` / `.grok/worktrees/`), which may be deleted. It writes the
start stamp (`receipts/session-<runtime>-<id>.json`, skill `defect-verify`) and prints `RUN_DIR`.

Folder: `output/defect-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/`. Everything the run produces goes
in it: `screenshots/`, `results.md`, `results.json`, `notes.md`, `raw/`, `pdf/`,
`inclusion.json`, `cases.json`, `comment.json`.

## Each step: open and close it

```bash
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" browser-confirm open
# … the step's work …
bash skills/defect-verify/scripts/run.sh step "<RUN_DIR>" browser-confirm close --status ok
```

Steps: `read-ticket`, `build-inclusion`, `case-list`, `approve-cases`, `browser-confirm`,
`verdict`, `approve-verdict`, `comment`, `apply` (and `batch-dispatch` in batch mode). The
records go to `<RUN_DIR>/trace.jsonl`.

## End: stamp again and write the cost report

```bash
bash skills/defect-verify/scripts/run.sh end "<RUN_DIR>"
```

`end` writes the end stamp and `cost_report.json` / `cost_report.md` (per step: wall time, gate
wait, tokens, USD). `run.sh report "<RUN_DIR>"` rebuilds the report at any time.

Gotcha: shell state may not survive between tool calls. Pass the literal `RUN_DIR` printed at
start; the same session id rewrites the same stamp file.

## What the stamp records

`<RUN_DIR>/receipts/session-<runtime>-<id>.json` holds skill, runtime, session id, `startedAt`
and `endedAt`. Runtime and session id come from the environment (first non-empty wins):

| Runtime | Variable |
| --- | --- |
| Claude Code | `CLAUDE_CODE_SESSION_ID` |
| Codex | `CODEX_THREAD_ID`, then `CODEX_SESSION_ID` |
| Grok | `GROK_SESSION_ID` |

None set → `session-unknown-unknown.json`, which the scorecard cannot tie to a session, and the
cost report shows tokens as `not measured`.

## Best effort

A failed stamp or step record never blocks or fails the verification: the command prints a warning
and exits 0. Note it in the run evidence and carry on.
