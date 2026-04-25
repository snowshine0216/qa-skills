---
name: qa-browser-test
description: >
  Browser-based test execution for QA plans — 10-stage pipeline. Knowledge retrieval
  and capture are delegated to skills/strategy-test; subagents invoke
  Skill({skill:"strategy-test"}) lazily and capture findings via bin/strategy-test-run.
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

Executes QA test scenarios against a running test environment using the `playwright-cli` skill.
Takes a `qa_plan_final.md` (from qa-plan-orchestrator) and produces structured test results
with learning capture.

Stage 1 (`init`) calls `bin/strategy-test-run begin <run-id>` and persists the resulting
strategy-test run-dir on `run.json.strategy_test_run_dir`. Every subagent prompt embeds the
strategy-test Preflight block, so the subagent invokes `Skill({skill:"strategy-test"})` and
reads only the topic files it needs (lazy retrieval). Stage 6 executors call
`bin/strategy-test-run capture-finding` inline whenever they discover a durable insight.
The terminal `knowledge_save` stage calls `bin/strategy-test-run finalize`, which writes
`cost_report.{json,md}` and stages consolidated edits to `skills/strategy-test/**`.
Stages 8 (`final_report`) and 8.5 (`suggestion_generation`) read the strategy-test run dir's
`cost_report.json` for cost / finding data.

## Pipeline

| Stage | Name | Description | Output |
|-------|------|-------------|--------|
| 1 | Init | Validate inputs, create output dir, run `strategy-test-run begin`, persist `run.json.strategy_test_run_dir` | `task.json`, `run.json`, `context/`, strategy-test run dir |
| 2 | Dependency Classification | LLM subagent (`qa-dep-classifier`) reads QA plan, writes `objects_to_create.json` | `objects_to_create.json`, `spawn_manifest_dep_classifier.json` |
| 2.5 | Profile Collection | Loads registry + `objects_to_create.json`, builds `spawn_manifest_profiles.json` | `spawn_manifest_profiles.json`, `profiles_snapshot.json` |
| 3 | Test Plan Creation | `qa-test-planner` subagent writes `test_progress.md` | `test_progress.md`, `spawn_manifest_test_plan.json` |
| 4 | Review | `qa-test-reviewer` reviews `test_progress.md` against rubrics | `review_result.md`, `spawn_manifest_review.json` |
| 4.5 | User Plan Approval | Pauses for human review (skipped under `--skip-confirm`) | `spawn_manifest_user_approval.json`, `user_approval_result.json` |
| 5 | Object Creation | Orchestrator-driven; subagents create files, orchestrator drives browser for strategy objects (both invoke `Skill(strategy-test)`) | `objects_to_create.json` (updated), `test_progress.md` (updated), `spawn_manifest_objects.json`, `test-data/*` |
| 6 | Test Execution | Per-scenario subagents drive browser via playwright-cli; capture findings via `bin/strategy-test-run capture-finding` | `scenario_result_*.json`, screenshots, `scenario_meta_*.json` |
| 7 | Knowledge Save | Calls `bin/strategy-test-run finalize` — writes `cost_report.{json,md}` and stages consolidated edits to `skills/strategy-test/**` | `<strategy-test-run-dir>/cost_report.{json,md}`, staged git changes |
| 8 | Final Report | `qa-run-summarizer` aggregates results into `final_report.md`, citing the strategy-test cost report | `final_report.md` |
| 8.5 | Suggestion Generation | `improvement-suggester` reads `<strategy-test-run-dir>/cost_report.json` and `final_report.md` | `improvement_suggestions.md` |
| 9 | GitHub Issues | Parses `improvement_suggestions.md`, files issues via `gh issue create` | `github_issues_filed.json` |

## objects_to_create.json Schema (Stage 2 output)

Stage 2 writes one JSON file listing every dependency. Names are meaningful identifiers — not generic placeholders.

```json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": {
        "columns": ["year", "month", "day"],
        "rows": [["2024", "01", "01"], ["2024", "01", "02"]]
      },
      "when_to_use": "Scenarios 12 and 14 import this to test 3-column prompt values.",
      "scenarios": ["scenario-12", "scenario-14"],
      "created": false
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/BCED-4945/",
      "when_to_use": "Prompted dossier used by scenarios 08, 10 for category attribute import.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08", "scenario-10"],
      "env_info": {},
      "created": false
    }
  ]
}
```

**Naming rules:**
- Standalone files: descriptive kebab-case or snake_case with correct extension (e.g., `test_prompt_3col.csv`)
- Strategy objects: clear prefix + PascalCase (e.g., `QA-AttrQual-Category-Dashboard`)
- `env_info: {}` is always empty from Stage 2 — the orchestrator collects values in Stage 5 via `AskUserQuestion`
- `created: false` everywhere — Stage 6 flips to `true` on success

## Stage 2.5 — Profile Collection (Orchestrator-Driven)

Stage 2.5 emits `spawn_manifest_profiles.json` when any creation profile is
missing fields or conflicts with runtime values. Read `type` from the manifest:

**`type: "profile_collection"`** — for each entry in `manifest.profiles[]`:

1. Show `used_by[]` so the user sees which objects/scenarios depend on this
   profile.
2. For each `conflicts[]` entry, `AskUserQuestion` with three choices:
   - Use runtime value `<X>` and update registry
   - Use runtime value `<X>` for this run only
   - Keep registry value `<Y>` (ignore runtime)
3. For each field in `missing[]`, prompt once. Password fields are prompted
   through the same path (plaintext storage is explicit — see Registry Secrecy
   Contract below).
4. If `supporting_objects_prompt: true`, ask once per profile whether any
   existing datasets / attributes / filters should be recorded; repeat until
   the user enters blank.
5. Merge answers into `known`; write `profiles_snapshot.json` with just the
   profiles this run touched. Update the global registry at
   `manifest.registry_path` for every field the user did not mark "this run
   only".
6. Call `--resume <RUN_ID>`.

If there is nothing to prompt (no `missing`, no `conflicts`), Stage 3.5 writes
the snapshot itself and marks `completed` without emitting a manifest.

## Registry Secrecy Contract

`~/.qa-skills/qa-browser-test/profiles.json` stores test-environment
credentials (including passwords) in plaintext JSON. The file is written with
mode `0600`; its parent directory with mode `0700`. Passwords travel
user-scoped only — never commit the registry, never copy it to shared
locations, and never reuse production credentials in it. The per-run
`environment.json` continues to carry only a `pass_env` reference and is safe
to preserve alongside runs.

## Stage 4.5 — User Plan Approval (Orchestrator-Driven)

Stage 4.5 emits `spawn_manifest_user_approval.json` and exits. Read `type` from the manifest before acting:

**`type: "user_plan_approval"`** — Prompt the user to review `test_progress.md`:
1. Read `test_progress.md` at `manifest.test_plan_path`. Summarise: total scenarios, P1/P2 breakdown, object count.
2. Use `AskUserQuestion`:
   - **A) Approve** — proceed to object creation.
   - **B) Revise** — provide free-text feedback (what to add, fix, or change).
3. **If approved**: write `{ "approved": true }` to `<runDir>/user_approval_result.json`. Call `--resume`.
4. **If feedback**: write `{ "approved": false, "feedback": "<user text>" }` to `<runDir>/user_approval_result.json`. Call `--resume`. The stage will reset Stages 3–4 and re-dispatch the planner with the feedback. After the planner + review re-run, the approval gate will re-appear automatically.

**`type: "user_plan_revision"`** — Stages were reset; a plan rewrite is queued. Call `--resume` immediately (no user prompt needed). The pipeline will run through Stage 3 (test plan) and Stage 4 (review) automatically before presenting the gate again.

**`--skip-confirm` flag**: If the run was started with `--skip-confirm` (or `QA_BROWSER_SKIP_CONFIRM=true`), Stage 4.5 auto-completes with no user prompt. Use for CI/automation runs.

**Loop cap**: There is no iteration cap on the human-driven loop — the user decides when to approve. Each feedback cycle is recorded in `run.json.spawn_history` and `task.user_plan_approval_iteration`.

## Stage 5 — Orchestrator-Driven (Object Creation)

Stage 5 emits `spawn_manifest_objects.json` and exits. The main Claude session takes over:

1. **Approval prompt** via `AskUserQuestion`: proceed with creating N standalone files and M strategy objects?
2. `env_info` is pre-filled from `profiles_snapshot.json` (Stage 2.5). The orchestrator no longer prompts per-object for env info.
3. **Standalone files**: spawn `qa-standalone-file-creator` subagents (one per file); each invokes `Skill({skill:"strategy-test"})` for relevant topic context.
4. **Strategy objects**: orchestrator drives browser creation via playwright-cli skill; invokes `Skill({skill:"strategy-test"})` for relevant topic context.
5. **Per-item bookkeeping**: after each success, flip `created: true` in `objects_to_create.json`, update the corresponding row in `test_progress.md`, and update `task.json`/`run.json`.
6. **Stage completion**: call `--resume` when all items are `created: true`.

**Resume semantics**: already-`created: true` items are skipped. Kill mid-stage and resume — only uncreated items re-run.

**No `needs_user_input.json`, no `needs_approval.json`, no `--platform-config`.** All user prompts are inline via `AskUserQuestion`.


## Usage

```bash
# Basic: one library URL + one user (shorthand shape — slot auto-synthesizes to `default`)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md \
  --library-url https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary \
  --library-user mstr1:123456

# Two library users + a webstation surface (BCIN-2681 shape)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> \
  --library-url    https://tec.labs/MicroStrategyLibrary \
  --library-user   admin=mstr1:123456 \
  --library-user   user2=user2:userpass \
  --webstation-url https://tec.labs/MicroStrategyLibrary/apps/admin-modeling \
  --webstation-user admin=mstr1:123456

# Same admin across library + webstation + bi_web (--shared-user fan-out)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> \
  --library-url    https://tec.labs/MicroStrategyLibrary \
  --webstation-url https://tec.labs/MicroStrategyLibrary/apps/admin-modeling \
  --bi-url         https://tec.labs/MicroStrategy \
  --shared-user    admin=mstr1:123456

# Show browser (disable headless)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --library-url <url> --library-user mstr1:123456 --no-headless

# Resume interrupted run (env-var form; flags still work too)
QA_LIBRARY_DEFAULT_URL=https://tec.labs/MicroStrategyLibrary \
QA_LIBRARY_DEFAULT_USER=mstr1 \
QA_LIBRARY_DEFAULT_PASS=123456 \
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681

# Debug + dry run (validate plan without executing, Stages 1-4 only)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> \
  --library-url <url> --library-user mstr1:123456 \
  --debug --dry-run
```

### Arguments

**Environment (at least one library URL + user required):**

| Flag | Description | Repeatable |
|------|-------------|-----|
| `--library-url <[slot=]url>` | Library end-user URL (ends with `MicroStrategyLibrary`) | Yes |
| `--library-user <[slot=]user:pass>` | Library login credentials | Yes |
| `--webstation-url <[slot=]url>` | Admin-modeling SPA URL (ends with `admin-modeling`) | Yes |
| `--webstation-user <[slot=]user:pass>` | Webstation login credentials | Yes |
| `--bi-url <[slot=]url>` | Legacy BI Web URL (ends with `MicroStrategy`) | Yes |
| `--bi-user <[slot=]user:pass>` | BI Web login credentials | Yes |
| `--shared-user <slot=user:pass>` | User that fans out to every role without that slot. Slot name is required. | Yes |

**Other flags:**

| Flag | Description | Required |
|------|-------------|----------|
| `--qa-plan <path>` | Path to qa_plan_final.md | Yes (unless --resume) |
| `--run-id <id>` | Run identifier (default: Jira key in filename, or parent dir name) | No |
| `--no-headless` | Show browser window | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--batch-size <n>` | Scenarios per execution batch (default: 8) | No |
| `--scenario <ids>` | Run only specified scenario IDs (comma-separated) | No |
| `--resume <KEY>` | Resume an interrupted run | No |
| `--debug` | Enable debug logging (writes debug.md to run dir) | No |
| `--dry-run` | Run Stages 1-4 only (init, dep classification, test plan, review); skip Stage 4.5 and execution | No |
| `--skip-confirm` | Skip the Stage 5.5 user plan approval gate (for CI/automation) | No |
| `--reconcile-progress` | Replay step-tick + Status Summary writes against existing `scenario_result_*.json` files; also lifts any `skipped` stages back to `pending` so they can re-run on `--resume` (used to bring older runs onto the new schema). | No |
| `--status <RUN_ID>` | Print run status and exit | No |

**Profile flags (all optional; see Stage 3.5):**

| Flag | Description | Repeatable |
|------|-------------|-----|
| `--profile <name>` | Override the run's default profile (else registry default). | No |
| `--profile-registry <path>` | Override registry location. Default `~/.qa-skills/qa-browser-test/profiles.json`. | No |
| `--profile-project <name>=<value>` | Non-interactive profile project. | Yes |
| `--profile-path <name>=<value>` | Non-interactive profile target path. | Yes |
| `--profile-role <name>=<role>` | `library` / `webstation` / `bi_web`. | Yes |
| `--profile-url-slot <name>=<slot>` | Link profile URL to an existing URL slot. | Yes |
| `--profile-user-slot <name>=<slot>` | Link profile user to an existing user slot. | Yes |
| `--profile-supporting <name>=<obj_name>:<type>:<location>` | Append a supporting platform object. | Yes |
| `--profiles-list` | Print the registry JSON and exit. | No |
| `--profiles-delete <name>` | Delete a named profile and exit. | No |

## Environment URL Conventions (MicroStrategy)

The skill accepts three distinct URL roles plus an arbitrary number of named slots per role.

| Role | URL shape | Required |
| --- | --- | --- |
| `library` | `https://<domain>/MicroStrategyLibrary` (ends with `MicroStrategyLibrary`) | **Yes** |
| `webstation` | `https://<domain>/MicroStrategyLibrary/apps/admin-modeling` (runtime appends `#/<configuration>`, e.g. `#/application`) | If plan references admin config |
| `bi_web` | `https://<domain>/MicroStrategy` (ends with `MicroStrategy`) | If plan references legacy BI Web |

### Slots

Each role holds two independent named collections:
- `urls` — multiple deployment targets (tenants, regions, environments)
- `users` — multiple login identities (admin, regular user, restricted user)

Every scenario step references a URL by `{role.url_slot.url}` and a user by `{role.user_slot.user}`. Slot names are caller-defined. `default` is the conventional name for the single-slot case and is auto-synthesised from the shorthand `--<role>-url <url>` / `--<role>-user <user:pass>` flags — typing `default=...` explicitly is rejected.

### CLI rules

- **Slot naming:** `[a-z][a-z0-9_]*` (lowercase letter start, then lowercase letters / digits / underscore).
- **Repeatable flags:** pass the same flag multiple times to declare multiple slots (e.g. two `--library-user admin=... user2=...`).
- **Mixing shorthand + named:** not allowed within the same role — pick one style per role.
- **Env vars override nothing:** `QA_<ROLE>_<SLOT>_URL`, `QA_<ROLE>_<SLOT>_USER`, and `QA_<ROLE>_<SLOT>_PASS` can supply values when the flag is absent. Flags always win when both are present.

### Credentials

- Passwords travel only through `QA_<ROLE>_<SLOT>_PASS` env vars (set automatically from the flag value by `envParserCli.mjs`, or exported directly by the caller).
- The persisted `environment.json` carries only the `pass_env` reference — the actual password is never written to disk.

### Breaking changes since v1

- `--env-url`, `QA_BROWSER_TEST_USER`, `QA_BROWSER_TEST_PASS`, and `--credentials` are **removed**. The script prints a clear error pointing callers at `--library-url` / `--library-user`.
- `environment.json` schema changed from `{ url, user, project, headless }` to `{ envs, project, headless }` where `envs` is `{ library: { urls, users }, webstation: {...}, bi_web: {...} }`. Old runs cannot be resumed with the new release.

## Output

```
output/qa-browser-test/<RUN_ID>/
├── task.json                     ← workflow state (stage/scenario statuses, per-item progress)
├── run.json                      ← run metadata (timestamps, spawn history, last_active_stage, strategy_test_run_dir)
├── debug.md                      ← debug log (when --debug)
├── objects_to_create.json        ← Stage 2 output; updated by Stage 5 (created: true per item)
├── test_progress.md              ← Stage 3 output; updated by Stages 5 & 6
├── review_result.md              ← Stage 4 output
├── spawn_manifest_*.json         ← one per spawn point
├── context/
│   ├── qa_plan_input.md
│   └── environment.json
├── test-data/                    ← standalone files created in Stage 5
├── lessons_learned.md            ← optional; read by Stage 6 if present (legacy compatibility)
└── screenshots/<scenario-id>/   ← Stage 6
```

Strategy-test run dir lives at `<repo>/output/strategy-test/runs/<run-id>/` and is referenced via `run.json.strategy_test_run_dir`.

**Gone:** `prerequisites.json`, `dependency_report.json`, `test_progress.json`, `object_manifest.json`, `available_files.json`, `needs_user_input.json`, `needs_approval.json`, `approve_objects.marker`, `platform_config.json`.

## test_progress.md Format

Stage 4 writes a single markdown file with deterministic section anchors (so Stages 6 and 7 can update in place):

```markdown
# Test Progress — <ISSUE_KEY>

## Status Summary
- Total: N
- Completed: 0
- Failed: 0
- Pending: N

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ⏳ |

## Scenarios

### scenario-01 — <title> (P1)
**Status:** ⏳ Pending
**Uses:** test_prompt_3col.csv, QA-AttrQual-Category-Dashboard

**Steps:**
1. [ ] Navigate to Library at {env_url}
2. [ ] Open `QA-AttrQual-Category-Dashboard`
3. [ ] Click Import, select `test_prompt_3col.csv` from test-data/

**Expected:** …
**Notes:** (populated during execution)
```

**Stage 3 mandate:** every step that references a file or object must use the exact name from `objects_to_create.json`. The reviewer (Stage 4) fails the plan if any reference is vague.

**Step checkbox legend (filled by Stage 6 + the `--reconcile-progress` flag):**

- `[ ]` — step not yet executed
- `[x]` — step passed
- `[!]` — step failed (only the failing step is marked; later steps stay `[ ]`)
- `[~]` — blocking step that prevented the scenario from continuing (later steps stay `[ ]`)

Per-step pass/fail derives from `scenario_result_<id>.json` `steps_total` + `steps_pass` fields. Detailed per-step JSON arrays are not yet emitted by the executor — when they are, the legend can grow finer-grained.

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
   - Subagents write output files directly to the absolute paths provided in their prompts. The orchestrator verifies that `entry.openclaw.args.output_file` exists after each subagent completes. If the file is missing, the retry guard (max 3 attempts) re-spawns the subagent.
   - **If a subagent fails or returns without producing output:** do **not** create `output_file`. The retry guard re-emits the manifest on next resume. After 3 failed attempts the pipeline throws a clear error.
3. Wait for all subagents to complete.
4. Re-run with `--resume <RUN_ID>` to continue to the next stage.
5. Repeat until no more `SPAWN_MANIFEST:` signals.

### MANDATORY: Manifest forwarding contract

The orchestrator **must** forward `entry.openclaw.args.task` unchanged to the subagent.

- **Never paraphrase.** Never strip the `## strategy-test Preflight` block embedded in the task. Do not rewrite or condense it.
- **If the named agent (via `agentName`) is unavailable**, fall back to a general-purpose Agent AND pass the exact `task` string verbatim. Do not write your own prompt.

> **BAD:** "The task was long, so I summarized it: run the scenario, report results."
> **BAD:** "The named agent failed, so I wrote a simpler prompt: execute each step using playwright-cli."
> **GOOD:** Read `entry.openclaw.args.task` from the manifest JSON. Pass that exact string as the `prompt` parameter. Do not modify it.

### Post-Dispatch Verification (Stage 6)

After each Stage 6 scenario subagent completes, the orchestrator must write `scenario_meta_<id>.json` so `--status` and post-dispatch verification work correctly.

**How to write the meta file:**

```bash
node skills/qa-browser-test/scripts/lib/runStage.mjs write-meta \
  <runDir> <scenarioId> \
  --agent-name <agentName> \
  --agent-runtime <copilot|claude|general-purpose> \
  --fallback-used <true|false>
```

- `--agent-name` is always the **expected** named agent from the manifest (e.g. `qa-scenario-executor`). Do not set it to `general-purpose` on fallback — it records what was intended, not what ran.
- Set `--fallback-used true` if and only if you dispatched to a general-purpose Agent instead of the named agent. Set `--agent-runtime general-purpose` in that case.
- Write the meta file **before** calling `--resume` so `runStage.mjs` can verify it on the next invocation.

If a scenario is marked `degraded` by `runStage.mjs` (stderr: `SCENARIO_DEGRADED`), the run continues — degraded scenarios are visible in `--status` output. Set `ALLOW_FALLBACK=1` to suppress the degraded marking.

### Stage 5 Execution Loop

Stage 5 emits `spawn_manifest_objects.json` and exits. The orchestrator handles Stage 5 directly (see above). Stage 6 emits one `SPAWN_MANIFEST` per scenario (sequential execution for finding propagation).

## Required Environment Variables

| Variable | Description |
|----------|-------------|
| `QA_<ROLE>_<SLOT>_URL` | Per-role, per-slot URL (e.g. `QA_LIBRARY_DEFAULT_URL`). Equivalent to `--library-url name=...`. |
| `QA_<ROLE>_<SLOT>_USER` | Per-slot username (e.g. `QA_LIBRARY_ADMIN_USER`). |
| `QA_<ROLE>_<SLOT>_PASS` | Per-slot password (e.g. `QA_LIBRARY_ADMIN_PASS`). Stored only in process env — never on disk. |
| `SPAWN_BRIDGE` | Agent bridge (use `orchestrator` for production) |

`<ROLE>` is `LIBRARY`, `WEBSTATION`, or `BI`. `<SLOT>` is the uppercased slot name (`DEFAULT` for the shorthand case).
At least one library URL + user combination must be present (flag-set or env-set).

### Optional

| Variable | Description |
|----------|-------------|
| `QA_BROWSER_ENVS_JSON` | Set by `envParserCli.mjs` during `run.sh` startup. Contains the parsed envs (no passwords). Consumed by `runStage.mjs`; callers normally don't set it manually. |
| `QA_BROWSER_HEADLESS` | `false` to show browser (default: headless; prefer `--no-headless` flag) |
| `QA_BROWSER_SKIP_CONFIRM` | `true` to skip Stage 4.5 user plan approval gate (prefer `--skip-confirm` flag). Also skips Stage 9 (GitHub issue filing) unless `QA_BROWSER_AUTO_FILE_ISSUES=true` is set to opt in explicitly. |
| `QA_BROWSER_AUTO_FILE_ISSUES` | `true` to allow Stage 9 to run unattended under `QA_BROWSER_SKIP_CONFIRM=true` / CI. Required whenever `QA_BROWSER_SKIP_CONFIRM=true`: without it, Stage 9 short-circuits with `skipped: 'auto-mode'` regardless of `GH_ISSUE_SELECTION_OVERRIDE`. Off by default to avoid issue spam. |
| `GH_ISSUE_SELECTION_OVERRIDE` | Pre-answer the Stage 9 interactive prompt. Accepts the same syntax as the prompt — `1,3,5` (comma list), `all`, or `none`. When set (including empty string), Stage 9 never blocks on stdin. Under `QA_BROWSER_SKIP_CONFIRM=true` this variable alone is **not** enough — pair it with `QA_BROWSER_AUTO_FILE_ISSUES=true`. |
| `SUBAGENT_RUNTIME` | `copilot` or `claude` (controls agent dispatch) |
