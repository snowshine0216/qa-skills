---
name: qa-browser-test
description: >
  Browser-based test execution for QA plans — 6-stage pipeline with learning capture,
  powered by gstack's headless browser.
command: bash skills/qa-browser-test/scripts/run.sh
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

# qa-browser-test

Executes QA test scenarios against a running test environment using gstack's headless browser.
Takes a `qa_plan_final.md` (from qa-plan-orchestrator) and produces structured test results
with learning capture.

## Pipeline

| Stage | Name | Description |
|-------|------|-------------|
| 1 | Init | Validate inputs, create output directory, initialize state |
| 2 | Test Plan Creation | Subagent converts QA plan into browser-executable test plan |
| 3 | Review | Subagent evaluates test plan against 6 rubrics (always on) |
| 4 | Object Creation | Subagents create test objects via browser (opt-in: `--create-objects`) |
| 5 | Test Execution | Per-scenario subagents execute tests, lessons propagate forward |
| 6 | Learning Capture | Finalize test_progress.md and lessons_learned.md |

## Usage

```bash
# Basic: execute test scenarios against a QA plan
export QA_BROWSER_TEST_USER=mstr1
export QA_BROWSER_TEST_PASS=123456
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md \
  --env-url https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/

# With object creation (Stage 4)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> --create-objects

# Show browser (disable headless)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> --no-headless

# Resume interrupted run
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681

# Custom run ID and timeout
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> \
  --run-id BCIN-2681-round2 --scenario-timeout 15
```

### Arguments

| Flag | Description | Required |
|------|-------------|----------|
| `--qa-plan <path>` | Path to qa_plan_final.md | Yes (unless --resume) |
| `--env-url <url>` | Test environment URL | Yes (unless --resume) |
| `--run-id <id>` | Run identifier (default: parent dir of qa-plan) | No |
| `--create-objects` | Enable test object creation (Stage 4) | No |
| `--no-headless` | Show browser window | No |
| `--credentials <user:pass>` | Login credentials (less secure than env vars) | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--resume <KEY>` | Resume an interrupted run | No |

### Credentials

Preferred: `QA_BROWSER_TEST_USER` and `QA_BROWSER_TEST_PASS` environment variables.
Fallback: `--credentials user:pass` flag (visible in process list).
Password is never written to output files.

## Output

```
output/qa-browser-test/<RUN_ID>/
├── task.json              ← workflow state (stage/scenario statuses)
├── run.json               ← run metadata (timestamps, spawn history)
├── test_plan.md           ← browser-executable test plan
├── test_plan.json         ← machine-readable test plan
├── review_result.md       ← review subagent output
├── object_manifest.json   ← objects to create (if --create-objects)
├── test_progress.md       ← execution progress table + detail sections
├── lessons_learned.md     ← runtime discoveries and domain knowledge
├── screenshots/           ← per-scenario screenshot evidence
│   ├── scenario-01/
│   └── scenario-02/
└── context/
    ├── qa_plan_input.md   ← copy of input QA plan
    └── environment.json   ← environment configuration
```

## Orchestrator Loop

Always invoke with `SPAWN_BRIDGE=orchestrator`:

```bash
SPAWN_BRIDGE=orchestrator bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url>
```

Each stage that needs a subagent emits `SPAWN_MANIFEST: <path>` and exits 0.

For each spawn point:
1. Run `bash skills/qa-browser-test/scripts/run.sh --resume <RUN_ID>` (or initial args on first run).
2. When `SPAWN_MANIFEST: <path>` appears: read the manifest, spawn one Agent per request.
   - If `entry.openclaw.agentName` is present: use `runSubagent({ agentName: entry.openclaw.agentName, prompt: entry.openclaw.args.task })`
   - Otherwise: spawn a general-purpose Agent with the task text.
   - **Write the agent's response to `entry.openclaw.args.output_file`.** The subagent may not have write permissions — the orchestrator is always responsible for writing output files.
   - **If a subagent fails or returns without producing output:** do **not** create `output_file`. The resume path detects failures by checking for missing output files, and the pipeline's retry guard (max 3 attempts per stage) will continue retrying while the file is absent. If debug logging is enabled via `DEBUG_MODE` or `--debug`, a debug entry is appended to `<RUN_DIR>/debug.md` describing the failure. After 3 failed attempts the pipeline throws a clear error.
3. Wait for all subagents to complete.
4. Re-run with `--resume <RUN_ID>` to continue to the next stage.
5. Repeat until no more `SPAWN_MANIFEST:` signals.

### Stage 5 Execution Loop

Stage 5 emits one `SPAWN_MANIFEST` per scenario (sequential execution for learning propagation).
After each scenario subagent completes, re-run `--resume` to pick up the next scenario.
The loop continues until all testable scenarios are done.

## Required Environment Variables

| Variable | Description |
|----------|-------------|
| `QA_BROWSER_TEST_USER` | Test environment username |
| `QA_BROWSER_TEST_PASS` | Test environment password |
| `SPAWN_BRIDGE` | Agent bridge (use `orchestrator` for production) |

### Optional

| Variable | Description |
|----------|-------------|
| `B` | Path to gstack browser binary (auto-detected if not set) |
| `GSTACK_BROWSE_HEADLESS` | `false` to show browser (default: headless) |
| `SUBAGENT_RUNTIME` | `copilot` or `claude` (controls agent dispatch) |
