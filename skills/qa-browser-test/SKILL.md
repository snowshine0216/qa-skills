---
name: qa-browser-test
description: >
  Browser-based test execution for QA plans — 7-stage pipeline with prerequisite analysis
  and learning capture, powered by gstack's headless browser.
command: bash skills/qa-browser-test/scripts/run.sh
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# qa-browser-test

Executes QA test scenarios against a running test environment using gstack's headless browser.
Takes a `qa_plan_final.md` (from qa-plan-orchestrator) and produces structured test results
with learning capture.

Prerequisite analysis (Stage 2) discovers test data files and platform objects referenced
by the QA plan, copies pre-existing files from qa-plan-orchestrator output, generates
missing .txt/.csv files, and builds a structured inventory so test plans reference concrete
file names instead of vague "Prepare file" steps.

## Pipeline

| Stage | Name | Description |
|-------|------|-------------|
| 1 | Init | Validate inputs, create output directory, initialize state |
| 2 | Prerequisite Analysis | Discover, copy, and generate test prerequisites; write `prerequisites.json` |
| 3 | Dependency Classification | Detect platform objects via phrase patterns, classify into 4 types, prompt user if config missing |
| 4 | Test Plan Creation | Subagent converts QA plan into browser-executable test plan (JSON only; test_plan.md deprecated) |
| 5 | Review | Subagent evaluates test plan against 6 rubrics (always on) |
| 6 | Object Creation | Subagents create platform test objects via browser; auto-triggered when objects detected |
| 7 | Test Execution | Per-scenario subagents execute tests, lessons propagate forward |
| 8 | Learning Capture | Finalize test_progress.md and lessons_learned.md |

### Dependency Classification (Stage 3)

Classifies test dependencies into 4 types:

| Type | Files | Objects | Stage 6 | User Action |
|------|-------|---------|---------|-------------|
| `none` | - | - | skipped | None, direct to execution |
| `files_only` | Created in Stage 2 | - | skipped | None, files auto-generated |
| `objects_only` | - | Detected | runs | Provide `--platform-config` or answer prompt |
| `files_and_objects` | Created in Stage 2 | Detected | runs | Provide `--platform-config` or answer prompt |

**Platform object detection** uses phrase-based regex patterns (not bare keywords):
- "prompted dossier", "open a dossier", "create a dashboard" → `dashboard`
- "prompted report", "run the report" → `report`
- "create a document", "prompted document" → `document`
- "attribute qualification prompt", "import-enabled prompt" → `prompt`

**When objects detected but no `--platform-config`:**
1. Pipeline writes `needs_user_input.json` with detected objects and a prompt
2. Pipeline exits normally
3. SKILL.md orchestrator prompts user for platform config
4. User provides `--platform-config platform_config.json`
5. Pipeline resumes

**`--create-objects` flag:** Kept for backward compatibility. When classification says
`none` or `files_only`, Stage 6 is skipped regardless of the flag. Flag only forces
Stage 6 when classification detects objects.

**`platform_config.json` schema:**
```json
[
  {
    "object_type": "dashboard",
    "object_name": "QA-AttrQual-Category-Import-Dashboard",
    "prereq_kind": "platform",
    "creation_steps": "Create dashboard using prompted report",
    "save_location": "Shared Reports/BCED-4945",
    "platform_info": { "env_url": "https://...", "account": "mstr1", "path": "..." }
  }
]
```

## Usage

```bash
# Basic: execute test scenarios against a QA plan
export QA_BROWSER_TEST_USER=mstr1
export QA_BROWSER_TEST_PASS=123456
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md \
  --env-url https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/

# With object creation (Stage 5)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> --create-objects

# With pre-supplied platform config (skips interactive prompts for platform objects)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> \
  --platform-config output/qa-plan-orchestrator/BCIN-2681/platform_config.json

# Show browser (disable headless)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> --no-headless

# Resume interrupted run
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681

# Run specific scenarios only
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681 --scenario scenario-05,scenario-07

# Debug + dry run (validate plan without executing, Stages 1-5 only)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --env-url <url> --debug --dry-run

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
| `--create-objects` | Enable test object creation (Stage 5) | No |
| `--platform-config <path>` | Pre-supplied platform object config JSON (skips interactive prompts) | No |
| `--no-headless` | Show browser window | No |
| `--credentials <user:pass>` | Login credentials (less secure than env vars) | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--batch-size <n>` | Scenarios per execution batch (default: 8) | No |
| `--scenario <ids>` | Run only specified scenario IDs (comma-separated) | No |
| `--resume <KEY>` | Resume an interrupted run | No |
| `--debug` | Enable debug logging (writes debug.md to run dir) | No |
| `--dry-run` | Run Stages 1-5 only (init, prereqs, dep classification, test plan, review); skip execution | No |
| `--status <RUN_ID>` | Print run status and exit | No |

### Credentials

Preferred: `QA_BROWSER_TEST_USER` and `QA_BROWSER_TEST_PASS` environment variables.
Fallback: `--credentials user:pass` flag (visible in process list).
Password is never written to output files.

## Output

```
output/qa-browser-test/<RUN_ID>/
├── task.json              ← workflow state (stage/scenario statuses)
├── run.json               ← run metadata (timestamps, spawn history)
├── prerequisites.json     ← structured prerequisite inventory (Stage 2 output)
├── test_plan.md           ← browser-executable test plan
├── test_plan.json         ← machine-readable test plan
├── review_result.md       ← review subagent output
├── object_manifest.json   ← objects to create (if --create-objects; excludes standalone files)
├── test_progress.md       ← execution progress table + prerequisite status + detail sections
├── lessons_learned.md     ← runtime discoveries and domain knowledge
├── test-data/             ← test data files (copied from qa-plan-orchestrator or generated)
│   ├── test_5values.txt
│   ├── test_10000values.xlsx
│   └── ...
├── screenshots/           ← per-scenario screenshot evidence
│   ├── scenario-01/
│   └── scenario-02/
└── context/
    ├── qa_plan_input.md   ← copy of input QA plan
    ├── environment.json   ← environment configuration
    └── platform_config.json  ← platform object config (if --platform-config provided)
```

### prerequisites.json Schema

Written by Stage 2 (Prerequisite Analysis). Consumed by Stages 3, 4, and 6.

```json
{
  "prerequisites": [
    {
      "object_type": "test_data_file",
      "object_name": "test_5values.txt",
      "prereq_kind": "standalone",
      "creation_steps": "Text file with 5 newline-separated values",
      "save_location": "test-data/test_5values.txt",
      "ready": true,
      "platform_info": null
    },
    {
      "object_type": "dashboard",
      "object_name": "QA-AttrQual-Category-Import-Dashboard",
      "prereq_kind": "platform",
      "creation_steps": "Create dashboard with category attribute import grid",
      "save_location": "/Shared Reports/BCED-4945/",
      "ready": true,
      "platform_info": {
        "env_url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/",
        "account": "mstr1",
        "path": "/Shared Reports/BCED-4945/",
        "object_id": "26E1B3E4CD40158E3DAA69BC6D1A05D4"
      }
    }
  ],
  "inventory": {
    "standalone": [
      { "object_name": "test_5values.txt", "file_extension": ".txt", "ready": true }
    ],
    "platform": [
      { "object_name": "QA-AttrQual-Category-Import-Dashboard", "object_type": "dashboard", "ready": true }
    ],
    "summary": { "total": 2, "ready": 2, "pending": 0 }
  }
}
```

**Prerequisites flow through the pipeline:**
- **Stage 3 (Test Plan):** Prompt includes prerequisite context telling the subagent to reference files by name (e.g., "Import test_5values.txt from test-data/") instead of writing vague "Prepare .txt file" steps.
- **Stage 4 (Review):** Reviewer checks that test plan references actual prerequisites from the inventory.
- **Stage 5 (Object Creation):** Only platform objects are included in the object manifest. Standalone test data files are excluded (they were already handled in Stage 2).
- **Stage 6 (Execution):** Progress file includes a Test Prerequisites section showing file and object readiness.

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
   - Subagents write output files directly to the absolute paths provided in their prompts. The orchestrator verifies that `entry.openclaw.args.output_file` exists after each subagent completes. If the file is missing, the retry guard (max 3 attempts) re-spawns the subagent. Exception: the review subagent (qa-test-reviewer) returns text only — the orchestrator writes its response to `output_file`.
   - **If a subagent fails or returns without producing output:** do **not** create `output_file`. The resume path detects failures by checking for missing output files, and the pipeline's retry guard (max 3 attempts per stage) will continue retrying while the file is absent. If debug logging is enabled via `DEBUG_MODE` or `--debug`, a debug entry is appended to `<RUN_DIR>/debug.md` describing the failure. After 3 failed attempts the pipeline throws a clear error.
3. Wait for all subagents to complete.
4. Re-run with `--resume <RUN_ID>` to continue to the next stage.
5. Repeat until no more `SPAWN_MANIFEST:` signals.

### Stage 6 Execution Loop

Stage 6 emits one `SPAWN_MANIFEST` per scenario (sequential execution for learning propagation).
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

## Prerequisite Analysis (Stage 2)

Stage 2 runs automatically between Init and Test Plan Creation. No subagent is needed.
It is a synchronous stage that completes within the same `run.sh` invocation.

### What it does

1. **Extracts implicit prerequisites** from the QA plan by scanning scenario step text for file patterns (e.g., "Prepare .xlsx file with 10,000 values").
2. **Reads explicit prerequisites** from `--platform-config <path>` if provided. This is a JSON array of objects with `object_type`, `object_name`, `prereq_kind`, etc.
3. **Merges and deduplicates** explicit and implicit prerequisites (explicit wins on collision).
4. **Discovers existing files** in `output/qa-plan-orchestrator/<ISSUE_KEY>/test-data/`. If the directory doesn't exist (common for first runs), it proceeds with an empty list.
5. **Copies matched files** into `output/qa-browser-test/<RUN_ID>/test-data/`.
6. **Generates missing standalone files** where possible (.txt, .csv with auto-generated content).
7. **Writes `prerequisites.json`** with the full inventory.

### Platform Config (--platform-config)

For platform objects (dashboards, reports, prompts), the orchestrator pauses and asks the
user interactively for each object group: URL, account, object path, or "already created."

If you already have this information, supply it via `--platform-config <path>` to skip
the interactive prompts. The file should be a JSON array:

```json
[
  {
    "object_type": "dashboard",
    "object_name": "QA-AttrQual-Category-Import-Dashboard",
    "prereq_kind": "platform",
    "ready": true,
    "platform_info": {
      "env_url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/",
      "account": "mstr1",
      "path": "/Shared Reports/BCED-4945/",
      "object_id": "26E1B3E4CD40158E3DAA69BC6D1A05D4"
    }
  }
]
```

### Debug logging

With `--debug` enabled, Stage 2 writes a summary to `debug.md`:
- How many implicit prerequisites were discovered from the QA plan
- How many explicit prerequisites were loaded from platform config
- How many existing files were found and copied
- How many files were auto-generated
- Total ready vs. pending counts

## Migration Path

### Existing in-progress runs

Backward compatible. The state merge pattern in `workflowState.mjs` handles missing fields:

```
{ ...defaultTask(issueKey), ...existingTask }
```

Existing runs that were started before this change will get the new `prerequisite_analysis`
stage defaulted to `pending` and an empty `prerequisites: []` array on next `--resume`.
The prerequisite_analysis stage will run, discover what it can, and continue.

### No prerequisites? No problem.

If a QA plan has no file prerequisites and no `--platform-config` is supplied, Stage 2
completes instantly with an empty inventory. Downstream stages handle empty prerequisite
context gracefully:
- Test plan prompt: no prerequisite section injected
- Review: no prerequisite references to check
- Progress file: no prerequisite table section
