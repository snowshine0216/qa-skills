# qa-browser-test — CLI Flags Reference

## Usage Examples

```bash
# Basic: single library URL + user
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md \
  --library-url https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary \
  --library-user mstr1:123456

# Two library users + webstation
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> \
  --library-url    https://tec.labs/MicroStrategyLibrary \
  --library-user   admin=mstr1:123456 \
  --library-user   user2=user2:userpass \
  --webstation-url https://tec.labs/MicroStrategyLibrary/apps/admin-modeling \
  --webstation-user admin=mstr1:123456

# Shared admin across all roles (--shared-user fan-out)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> \
  --library-url    https://tec.labs/MicroStrategyLibrary \
  --webstation-url https://tec.labs/MicroStrategyLibrary/apps/admin-modeling \
  --bi-url         https://tec.labs/MicroStrategy \
  --shared-user    admin=mstr1:123456

# Show browser window
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --library-url <url> --library-user mstr1:123456 --no-headless

# Resume via env vars
QA_LIBRARY_DEFAULT_URL=https://tec.labs/MicroStrategyLibrary \
QA_LIBRARY_DEFAULT_USER=mstr1 \
QA_LIBRARY_DEFAULT_PASS=123456 \
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681

# Dry run (Stages 1–4 only, no execution)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --library-url <url> --library-user mstr1:123456 \
  --debug --dry-run

# Migrate a legacy run's monolithic artifacts to the canonical sharded layout (ADR 0027)
bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts output/qa-browser-test/BCIN-2681
```

## Environment Flags (at least one library URL + user required)

| Flag | Description | Repeatable |
|------|-------------|-----|
| `--library-url <[slot=]url>` | Library end-user URL (ends with `MicroStrategyLibrary`) | Yes |
| `--library-user <[slot=]user:pass>` | Library login credentials | Yes |
| `--webstation-url <[slot=]url>` | Admin-modeling SPA URL (ends with `admin-modeling`) | Yes |
| `--webstation-user <[slot=]user:pass>` | Webstation login credentials | Yes |
| `--bi-url <[slot=]url>` | Legacy BI Web URL (ends with `MicroStrategy`) | Yes |
| `--bi-user <[slot=]user:pass>` | BI Web login credentials | Yes |
| `--shared-user <slot=user:pass>` | Fan out to every role without that slot; slot name required | Yes |

## General Flags

| Flag | Description | Required |
|------|-------------|----------|
| `--qa-plan <path>` | Path to `qa_plan_final.md` | Yes (unless `--resume`) |
| `--objects-to-create <path>` | Pre-existing `objects_to_create.json` to seed Stage 2 (accepts the rich qa-plan-orchestrator schema). Env-var equivalent: `QA_BROWSER_OBJECTS_TO_CREATE`. Flag wins on conflict. | No |
| `--run-id <id>` | Run identifier (default: Jira key in filename, or parent dir name) | No |
| `--no-headless` | Show browser window | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--batch-size <n>` | Scenarios per execution batch (default: 8) | No |
| `--scenario <ids>` | Run only specified scenario IDs (comma-separated) | No |
| `--resume <KEY>` | Resume an interrupted run | No |
| `--debug` | Enable debug logging (`debug.md` in run dir) | No |
| `--dry-run` | Run Stages 1–4 only; skip Stage 4.5 and execution | No |
| `--skip-confirm` | Skip Stage 4.5 user plan approval gate (for CI/automation) | No |
| `--reconcile-progress` | Replay step-ticks against existing `scenario_result_*.json`; lifts `skipped` stages to `pending` | No |
| `--status <RUN_ID>` | Print run status and exit | No |

## Migration Verb

| Invocation | Description |
|------------|-------------|
| `migrate-run-artifacts <runDir>` | Idempotently migrate a run's legacy monolithic artifacts (`objects_to_create.json`, v2 `test_progress.md`) into the canonical sharded directories (`objects_to_create/`, `test_progress/`). Takes a literal run-dir path (not a RUN_ID). Exact source bytes are archived under `archive/` only after full verification; evidence lands in `archive/run-artifact-migration.json`. Deliberately takes **no options** — re-running is already safe, and a conflicting pre-existing archive is a fail-closed refusal that must never be bypassable, so there is no `--force`. A v1 progress monolith is reported `absent` and left untouched (v1 stays monolithic). |

## Profile Flags (all optional)

| Flag | Description | Repeatable |
|------|-------------|-----|
| `--profile <name>` | Override run's default profile | No |
| `--profile-registry <path>` | Override registry location (default: `~/.qa-skills/qa-browser-test/profiles.json`) | No |
| `--profile-project <name>=<value>` | Non-interactive profile project | Yes |
| `--profile-path <name>=<value>` | Non-interactive profile target path | Yes |
| `--profile-role <name>=<role>` | `library` / `webstation` / `bi_web` | Yes |
| `--profile-url-slot <name>=<slot>` | Link profile URL to an existing URL slot | Yes |
| `--profile-user-slot <name>=<slot>` | Link profile user to an existing user slot | Yes |
| `--profile-supporting <name>=<obj_name>:<type>:<location>` | Append a supporting platform object | Yes |
| `--profiles-list` | Print the registry JSON and exit | No |
| `--profiles-delete <name>` | Delete a named profile and exit | No |

## URL Roles and Slots

| Role | URL shape | Required |
| --- | --- | --- |
| `library` | `https://<domain>/MicroStrategyLibrary` | **Yes** |
| `webstation` | `https://<domain>/MicroStrategyLibrary/apps/admin-modeling` | If plan references admin config |
| `bi_web` | `https://<domain>/MicroStrategy` | If plan references legacy BI Web |

Each role holds independent named `urls` and `users` collections. Slot names are caller-defined; `default` is auto-synthesised from shorthand flags — typing `default=...` explicitly is rejected.

**CLI rules:**
- Slot naming: `[a-z][a-z0-9_]*`
- Repeatable flags: pass the same flag multiple times for multiple slots
- Mixing shorthand + named not allowed within the same role
- Flags always win over env vars when both present

**Credentials:** Passwords travel via `QA_<ROLE>_<SLOT>_PASS` env vars only; `environment.json` stores only the `pass_env` reference — never the actual password.

## Breaking Changes (v1 → v2)

- `--env-url`, `QA_BROWSER_TEST_USER`, `QA_BROWSER_TEST_PASS`, `--credentials` **removed**
- `environment.json` schema changed: `{ url, user, project, headless }` → `{ envs: { library, webstation, bi_web }, project, headless }`. Old runs cannot be resumed.
