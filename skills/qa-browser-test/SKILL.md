---
name: qa-browser-test
description: >
  Browser-based test execution for QA plans — 10-stage pipeline with LLM-driven dependency
  classification and learning capture, powered by playwright-cli.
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

Stage 2 (Knowledge Retrieval) consults the `strategy-knowledge` wiki knowledge base via
`lib/wiki-retrieval.mjs`, bootstrapping the catalog if missing, and writes
`context/wiki_knowledge.md` for use by later stages. Stage 3 (Dependency Classification) uses
an LLM subagent (`qa-dep-classifier`) to identify every file and platform object needed,
producing `objects_to_create.json`. Stage 4 writes `test_progress.md` using exact names from
Stage 3. Stage 6 is orchestrator-driven (the main Claude session handles approval, env info
collection, and browser creation directly). Stage 9 (Knowledge Injection) compiles lessons
and outputs back into the wiki knowledge base via `strategy-knowledge`.

## Pipeline

| Stage | Name | Description | Output |
|-------|------|-------------|--------|
| 1 | Init | Validate inputs, create output directory, initialize state | `task.json`, `run.json`, `context/` |
| 2 | Knowledge Retrieval | Bootstrap wiki catalog if missing; build a focused query via `wikiQueryBuilder` (scenario titles + `knowledge_required`; generic plan category names dropped); retrieve operational knowledge with `minScore: 4`; write `context/wiki_knowledge.md` and `context/knowledge_gaps.json`. Non-fatal — marked `completed` even if no articles found. | `context/wiki_knowledge.md` (if articles found), `context/knowledge_gaps.json` |
| 3 | Dependency Classification | LLM subagent reads QA plan, writes `objects_to_create.json` with meaningful names and `created: false` defaults. Does not halt — pipeline advances immediately. | `objects_to_create.json`, `spawn_manifest_dep_classifier.json` |
| 3.5 | Profile Collection | Loads registry + `objects_to_create.json`, builds `spawn_manifest_profiles.json`. Orchestrator prompts for missing/conflicting fields, writes `profiles_snapshot.json`. Auto-completes when registry has everything; errors under `--skip-confirm` if incomplete. | `spawn_manifest_profiles.json`, `profiles_snapshot.json` |
| 4 | Test Plan Creation | `qa-test-planner` subagent reads `objects_to_create.json` and writes `test_progress.md` with exact object names in every step | `test_progress.md`, `spawn_manifest_test_plan.json` |
| 5 | Review | `qa-test-reviewer` reviews `test_progress.md` against 6 rubrics (always on) | `review_result.md`, `spawn_manifest_review.json` |
| 5.5 | User Plan Approval | Orchestrator-driven: pauses for human review of `test_progress.md`; loops back through Stage 4+5 if feedback provided; skipped when `--skip-confirm` is set | `spawn_manifest_user_approval.json`, `user_approval_result.json` (consumed), `user_feedback_iteration_N.md` (if revised) |
| 6 | Object Creation | Orchestrator-driven: main session asks user for approval, collects env_info per strategy object, spawns file-creator subagents, drives browser via playwright-cli for strategy objects | `objects_to_create.json` (updated), `test_progress.md` (updated), `spawn_manifest_objects.json`, files in `test-data/` |
| 7 | Test Execution | Per-scenario subagents execute tests via playwright-cli skill; lessons propagate forward | `test_progress.md` (updated per scenario), per-scenario screenshots, `scenario_meta_<scenarioId>.json` (wiki/lesson/agent telemetry per scenario), `context/wiki_knowledge_<scenarioId>.md` (per-scenario fresh wiki snapshot), `lessons_learned.md` (mid-run appends via `capture-lesson.sh`) |
| 8 | Learning Capture | Finalize `lessons_learned.md` | `lessons_learned.md` |
| 9 | Knowledge Injection | Collects raw outputs; reads `context/knowledge_gaps.json` (written by Stage 2) to build a gap-aware compile prompt; emits `spawn_manifest_compile.json`. The `qa-wiki-compiler` subagent writes the article, instructed to focus on uncovered seeds and skip if everything is already covered. On `--resume` the stage validates the LLM output and writes a `status: draft` article to `knowledge/operational/`. Non-fatal — marks `completed` or `skipped` (prints advisory on failure). | wiki article in `knowledge/operational/` (status: draft) |
| 10 | Final Report | `qa-run-summarizer` subagent aggregates `scenario_result_*.json` + `lessons_learned.md` into `final_report.md` (Summary, Pass/Fail Matrix, Failures grouped by root cause, Aggregated Findings, Per-Scenario Detail). | `final_report.md`, `spawn_manifest_final_report.json` |
| 10.5 | Suggestion Generation | `improvement-suggester` subagent reads `cost_report.json`, `final_report.md`, and `lessons_learned.md` to produce ranked, actionable findings. Best-effort — not in `defaultTask()`; pipeline continues if the manifest isn't picked up. | `improvement_suggestions.md`, `spawn_manifest_suggestions.json` |
| 11 | GitHub Issues | Parses `improvement_suggestions.md`, prompts the user (interactive) for a bulk selection (`1,3,5` / `all` / `none`), then files issues via `gh issue create`. Auto-skipped under `QA_BROWSER_SKIP_CONFIRM=true` unless `QA_BROWSER_AUTO_FILE_ISSUES=true` opts in explicitly. Non-fatal — `skipped` field records the reason when nothing was filed. | `github_issues_filed.json` |

## objects_to_create.json Schema (Stage 3 output)

Stage 3 writes one JSON file listing every dependency. Names are meaningful identifiers — not generic placeholders.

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
- `env_info: {}` is always empty from Stage 3 — the orchestrator collects values in Stage 6 via `AskUserQuestion`
- `created: false` everywhere — Stage 6 flips to `true` on success

## Stage 3.5 — Profile Collection (Orchestrator-Driven)

Stage 3.5 emits `spawn_manifest_profiles.json` when any creation profile is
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

## Stage 5.5 — User Plan Approval (Orchestrator-Driven)

Stage 5.5 emits `spawn_manifest_user_approval.json` and exits. Read `type` from the manifest before acting:

**`type: "user_plan_approval"`** — Prompt the user to review `test_progress.md`:
1. Read `test_progress.md` at `manifest.test_plan_path`. Summarise: total scenarios, P1/P2 breakdown, object count.
2. Use `AskUserQuestion`:
   - **A) Approve** — proceed to object creation.
   - **B) Revise** — provide free-text feedback (what to add, fix, or change).
3. **If approved**: write `{ "approved": true }` to `<runDir>/user_approval_result.json`. Call `--resume`.
4. **If feedback**: write `{ "approved": false, "feedback": "<user text>" }` to `<runDir>/user_approval_result.json`. Call `--resume`. The stage will reset Stages 4–5 and re-dispatch the planner with the feedback. After the planner + review re-run, the approval gate will re-appear automatically.

**`type: "user_plan_revision"`** — Stages were reset; a plan rewrite is queued. Call `--resume` immediately (no user prompt needed). The pipeline will run through Stage 4 (test plan) and Stage 5 (review) automatically before presenting the gate again.

**`--skip-confirm` flag**: If the run was started with `--skip-confirm` (or `QA_BROWSER_SKIP_CONFIRM=true`), Stage 5.5 auto-completes with no user prompt. Use for CI/automation runs.

**Loop cap**: There is no iteration cap on the human-driven loop — the user decides when to approve. Each feedback cycle is recorded in `run.json.spawn_history` and `task.user_plan_approval_iteration`.

## Stage 6 — Orchestrator-Driven

Stage 6 emits `spawn_manifest_objects.json` and exits. The main Claude session takes over:

1. **Approval prompt** via `AskUserQuestion`: proceed with creating N standalone files and M strategy objects?
2. `env_info` is pre-filled from `profiles_snapshot.json` (Stage 3.5). The orchestrator no longer prompts per-object for env info.
3. **Standalone files**: spawn `qa-standalone-file-creator` subagents (one per file).
4. **Strategy objects**: orchestrator drives browser creation via playwright-cli skill (no subagent).
5. **Per-item bookkeeping**: after each success, flip `created: true` in `objects_to_create.json`, update the corresponding row in `test_progress.md`, and update `task.json`/`run.json`.
6. **Stage completion**: call `--resume` when all items are `created: true`.

**Resume semantics**: already-`created: true` items are skipped. Kill mid-stage and resume — only uncreated items re-run.

**No `needs_user_input.json`, no `needs_approval.json`, no `--platform-config`.** All user prompts are inline via `AskUserQuestion`.

## Knowledge Integration (Stages 2 & 9)

Stage 2 (Knowledge Retrieval) and Stage 9 (Knowledge Injection) make this skill a first-class citizen of the `strategy-knowledge` knowledge base.

**Stage 2 — Retrieve:**
- Bootstraps `knowledge/_catalog.json` by running `strategy-knowledge reindex` if the catalog does not yet exist.
- Calls `lib/wiki-retrieval.mjs` → `loadRelevantKnowledge()` with query keywords derived from the parsed QA plan structure: categories, subcategories, and any `knowledge_required` hints. Retrieval intentionally does **not** use the issue key / run ID as a search term, so results are driven by the plan's domain metadata rather than ticket identifiers.
- If articles are found: writes `context/wiki_knowledge.md` (marked UNTRUSTED). Stages 4 and 7 inject this into their LLM prompts.
- Query is built by `scripts/lib/wikiQueryBuilder.mjs` from scenario titles and `knowledge_required` hints. Category/subcategory strings are dropped to prevent over-match via the tag-scoring rule (e.g., generic headings like `Core Functional Flows`, `i18n`, `Compatibility` routinely over-match otherwise).
- Articles scoring below `minScore: 4` are rejected. `context/knowledge_gaps.json` is always written, listing `covered_seeds`, `uncovered_seeds`, `query_terms`, and `rejected_articles` for Stage 9 and telemetry.
- If no articles found or retrieval errors: logs `[wiki] No relevant operational knowledge found` or `[wiki] Retrieval skipped: ...` and continues. Always marks stage `completed`.

**Stage 9 — Inject:**
- Calls `strategy-knowledge collect` then `compile` for this run via `injectKnowledge('qa-browser-test', runKey)`.
- On success: logs `[wiki:inject] Knowledge compiled for <key>` and marks stage `completed`.
- On `no-files-collected` or compilation error: marks stage `skipped` (with reason) and prints the advisory `collect + compile` commands for manual follow-up.
- The orchestrator-emit prompt includes a `## Coverage Context` section listing `covered_seeds` and `uncovered_seeds` from `context/knowledge_gaps.json`. The compiler is instructed to focus new content on uncovered seeds and to emit `SKIP: already covered` when nothing new was learned, preventing near-duplicate article creation.
- Always non-fatal — never fails the run.

Both stages are tracked in `task.json` `.stages` and appear in `--status` output. They are resumable and idempotent.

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

# Debug + dry run (validate plan without executing, Stages 1-5 only)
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
| `--run-id <id>` | Run identifier (default: parent dir of qa-plan) | No |
| `--no-headless` | Show browser window | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--batch-size <n>` | Scenarios per execution batch (default: 8) | No |
| `--scenario <ids>` | Run only specified scenario IDs (comma-separated) | No |
| `--resume <KEY>` | Resume an interrupted run | No |
| `--debug` | Enable debug logging (writes debug.md to run dir) | No |
| `--dry-run` | Run Stages 1-5 only (init, knowledge retrieval, dep classification, test plan, review); skip Stage 5.5 and execution | No |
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
├── run.json                      ← run metadata (timestamps, spawn history, last_active_stage)
├── debug.md                      ← debug log (when --debug)
├── objects_to_create.json        ← Stage 3 output; updated by Stage 6 (created: true per item)
├── test_progress.md              ← Stage 4 output; updated by Stages 6 & 7
├── review_result.md              ← Stage 5 output
├── lessons_learned.md            ← Stage 8 output
├── context/wiki_knowledge.md     ← Stage 2 output (present only when articles found)
├── context/knowledge_gaps.json   ← Stage 2 output (always written; used by Stage 9)
├── spawn_manifest_*.json         ← one per spawn point
├── context/
│   ├── qa_plan_input.md
│   └── environment.json
├── test-data/                    ← standalone files created in Stage 6
└── screenshots/<scenario-id>/   ← Stage 7
```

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

**Stage 4 mandate:** every step that references a file or object must use the exact name from `objects_to_create.json`. The reviewer (Stage 5) fails the plan if any reference is vague.

**Step checkbox legend (filled by Stage 7 + the `--reconcile-progress` flag):**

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

- **Never paraphrase.** Never strip the `## Operational Knowledge (Wiki)` or `## Lessons from Prior Scenarios` sections. Never rewrite the `## Preflight` block.
- **If the named agent (via `agentName`) is unavailable**, fall back to a general-purpose Agent AND pass the exact `task` string verbatim. Do not write your own prompt.

> **BAD:** "The task was long, so I summarized it: run the scenario, check the wiki, report results."
> **BAD:** "The named agent failed, so I wrote a simpler prompt: execute each step using playwright-cli."
> **GOOD:** Read `entry.openclaw.args.task` from the manifest JSON. Pass that exact string as the `prompt` parameter. Do not modify it.

Subagents verify this contract via the `<!-- WIKI_INJECTED: N articles -->` marker. If a subagent refuses with `ABORT: Missing WIKI_INJECTED marker`, the orchestrator has paraphrased — re-read this section.

### Post-Dispatch Verification (Stage 7)

After each Stage 7 scenario subagent completes, the orchestrator must write `scenario_meta_<id>.json` so `--status` and post-dispatch verification work correctly.

**How to write the meta file:**

```bash
node skills/qa-browser-test/scripts/lib/runStage.mjs write-meta \
  <runDir> <scenarioId> \
  --wiki-articles <N> \
  --lessons-in <M> \
  --lessons-out <L> \
  --agent-name <agentName> \
  --agent-runtime <copilot|claude|general-purpose> \
  --fallback-used <true|false>
```

- `--agent-name` is always the **expected** named agent from the manifest (e.g. `qa-scenario-executor`). Do not set it to `general-purpose` on fallback — it records what was intended, not what ran.
- Set `--fallback-used true` if and only if you dispatched to a general-purpose Agent instead of the named agent. Set `--agent-runtime general-purpose` in that case.
- Read `wiki_articles`, `lessons_in`, `lessons_out` from the subagent's output JSON (the `wiki_articles`, `lessons_in`, `lessons_out` fields the subagent set per its Preflight block).
- Write the meta file **before** calling `--resume` so `runStage.mjs` can verify it on the next invocation.

If a scenario is marked `degraded` by `runStage.mjs` (stderr: `SCENARIO_DEGRADED`), the run continues — degraded scenarios are visible in `--status` output. Set `ALLOW_FALLBACK=1` to suppress the degraded marking.

### Stage 6 Execution Loop

Stage 6 emits `spawn_manifest_objects.json` and exits. The orchestrator handles Stage 6 directly (see above). Stage 7 emits one `SPAWN_MANIFEST` per scenario (sequential execution for learning propagation).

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
| `QA_BROWSER_SKIP_CONFIRM` | `true` to skip Stage 5.5 user plan approval gate (prefer `--skip-confirm` flag). Also skips Stage 11 (GitHub issue filing) unless `QA_BROWSER_AUTO_FILE_ISSUES=true` is set to opt in explicitly. |
| `QA_BROWSER_AUTO_FILE_ISSUES` | `true` to allow Stage 11 to run unattended under `QA_BROWSER_SKIP_CONFIRM=true` / CI. Required whenever `QA_BROWSER_SKIP_CONFIRM=true`: without it, Stage 11 short-circuits with `skipped: 'auto-mode'` regardless of `GH_ISSUE_SELECTION_OVERRIDE`. Off by default to avoid issue spam. |
| `GH_ISSUE_SELECTION_OVERRIDE` | Pre-answer the Stage 11 interactive prompt. Accepts the same syntax as the prompt — `1,3,5` (comma list), `all`, or `none`. When set (including empty string), Stage 11 never blocks on stdin. Under `QA_BROWSER_SKIP_CONFIRM=true` this variable alone is **not** enough — pair it with `QA_BROWSER_AUTO_FILE_ISSUES=true`. |
| `SUBAGENT_RUNTIME` | `copilot` or `claude` (controls agent dispatch) |
