---
name: harness-scorecard
disable-model-invocation: true
description: Read-only scorecard of how well the QA harness performs — per-skill success, precision and recall from Grok pipeline runs, skill runs, Jira and GitHub evidence.
version: 0.1.0
command: bash skills/harness-scorecard/scripts/run.sh
---

# Harness scorecard

Measures the QA harness (Grok automation pipeline and individual skill calls) from
evidence that already exists. Every metric is defined in
[`docs/2026-11-14-claim-ledger/METRICS-CATALOG.md`](../../docs/2026-11-14-claim-ledger/METRICS-CATALOG.md);
the code must match it.

## Commands

```bash
bash skills/harness-scorecard/scripts/run.sh --self-test
bash skills/harness-scorecard/scripts/run.sh collect [--root ~/Work/qa-runs] [--sources grok,fixjobs,skills,jira,github,usage]  # all sources → settle → ledger (single-flight; Jira/GitHub read-only; usage = session stamps + ~/.claude/projects usage, read-only)
bash skills/harness-scorecard/scripts/run.sh serve [--port 8126]                       # loopback dashboard; Refresh runs collect
bash skills/harness-scorecard/scripts/run.sh schedule install|status|uninstall         # LaunchAgent: collect at 09:00 and 15:00 (local time)
bash skills/harness-scorecard/scripts/run.sh status [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--project K] [--view V] [--job J] [--model M]
bash skills/harness-scorecard/scripts/run.sh status --metric <id> [--trace] [--breakdown project|view|job|model|week]
bash skills/harness-scorecard/scripts/run.sh corrections add --row <rowId> --set verdict=not-real --reason "<text>"
bash skills/harness-scorecard/scripts/run.sh corrections list|export --out <file>|import --in <file>
bash skills/harness-scorecard/scripts/run.sh read grok|skills|jira|github --dry-run [--root ~/Work/qa-runs]  # one reader, summary only, writes nothing
```

Milestone 1 reads the Grok pipeline only (`~/Work/qa-runs`). Metrics whose source is Jira,
GitHub or a skill's own runs show `error: SOURCE_NOT_COLLECTED` until Milestone 2.

Output is one JSON object (`apiVersion: harness-scorecard/v1`). Exit codes: 0 ok,
1 usage or validation, 2 environment.

## Data

Stored at the primary checkout under `output/harness-scorecard/` (`QA_SKILLS_MAIN_ROOT`
overrides): `ledger.sqlite` (rebuildable) and `corrections.jsonl` (your answers; back it up).
The `usage` source saves each session's usage reading to `cache/usage/<runtime>-<session-id>.json`
(numbers and model ids only), so a session row survives its runtime deleting the log.
Read-only everywhere: no Jira, GitHub, Jenkins or `~/Work` writes.

Specs: `docs/2026-11-14-claim-ledger/` (capability map, ledger-core, grok-pipeline-reader).
