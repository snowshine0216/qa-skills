Purpose: Leave a session stamp when you verify an RTT defect (Jira defect fix confirmation) with
`strategy-test`, so the harness scorecard can price the session and read its model.
**Related:** [../workflows/issue-confirmation.md](../workflows/issue-confirmation.md), [./cost-recording.md](./cost-recording.md)

# RTT verify receipt

Applies whenever the run verifies an RTT / fix-confirmation defect. Other strategy-test runs skip it.
The scorecard reads only `output/rtt-verify/<KEY>/<run>/receipts/`; `cost-recording.md` reports
are not read.

## Start: create the run folder and stamp

```bash
# bash, from the repo checkout (mainRoot.sh needs bash, not zsh)
source lib/run-trace/mainRoot.sh
DATA_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "$PWD")}"
RUNTIME="$(node -e 'import("./lib/run-receipt/session.mjs").then((m) => console.log(m.runtimeOf(process.env).runtime))')"
RUN_DIR="${DATA_ROOT}/output/rtt-verify/BCIN-1234/$(date -u +%Y%m%dT%H%MZ)-${RUNTIME}"
mkdir -p "$RUN_DIR"
node lib/run-receipt/stamp.mjs --skill rtt-verify --run-dir "$RUN_DIR" --phase start || true
echo "RUN_DIR=$RUN_DIR"
```

Folder: `output/rtt-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/`, e.g.
`output/rtt-verify/BCIN-1234/20261117T0900Z-claude/`.

Why the primary checkout: run data always goes to the primary checkout's `output/`, never a
managed clone (`.claude/` / `.codex/` / `.grok/worktrees/`), which may be deleted.
`QA_SKILLS_MAIN_ROOT` overrides the root.

## End: stamp again

```bash
node lib/run-receipt/stamp.mjs --skill rtt-verify --run-dir "<RUN_DIR printed at start>" --phase end || true
```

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

None set → `session-unknown-unknown.json`, which the scorecard cannot tie to a session.

## Best effort

A failed stamp (exit 2, one JSON line on stderr) never blocks or fails the verification. Note it
in the run evidence and carry on.
