# qa-browser-test — CLI Flags Reference

For hand-edited canonical coverage-v2 plans, use preparation-only
`sync-plan <runDir> [--dry-run] [--adopt <packet.json>] [--require-library-pool]`.
Read [plan synchronization](plan-synchronization.md) before adoption, policy upgrade,
or recovery. It validates/archives/snapshots and invalidates stale review/approval;
it performs no authentication, object creation or scenario dispatch.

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

# Test object manifest only (Stage 2.7 then exit; no browser preflight)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan <path> --library-url <url> --library-user mstr1:123456 \
  --objects-manifest-only
# or resume a prepared run:
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681 --objects-manifest-only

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
| `--qa-plan <path>` | Path to `qa_plan_final.md` | Yes (unless `--resume` or `--continue`) |
| `--legacy-plan` | Permit absence of adjacent `qa_clarification_closure.json` (old plans). Present-invalid never falls back. Env: `QA_CLARIFICATION_LEGACY=1`. | No |
| `--objects-to-create <path>` | Pre-existing `objects_to_create.json` to seed Stage 2 (accepts the rich qa-plan-orchestrator schema). Env-var equivalent: `QA_BROWSER_OBJECTS_TO_CREATE`. Flag wins on conflict. | No |
| `--reuse-plan-from <runDir>` | Copy frozen Stage 3/4 artifacts (`coverage_execution_manifest.json`, canonical `test_progress/`, `reviews/test-plan/`) from a named prior run dir iff a complete fingerprint matches. Refuses `source_invalidated` (marker / `task.status` invalidated / `INVALIDATED.md` / `MOVED.md` / `invalidated-*` names / hand-renamed minted runs under `runs/`) and copies nothing. Omit for today's generate path. | No |
| `--request-file <path>` | A file holding the operator's **verbatim** request. Captured at Stage 1 into `run.json`'s `operator_request` beside its `sha256`, where `run_report.json` and the run-trace dashboard read it. A file, not an inline argument, because a real request is multi-line and full of quotes and URLs. Captured once — a resume skips Stage 1, and a later differing request is recorded as an amendment rather than replacing the original. Env-var equivalent: `QA_BROWSER_REQUEST_FILE`. | No, but pass it — without it the run records no reason for existing |
| `--run-id <id>` | Run identifier (default: Jira key in filename, or parent dir name) | No |
| `--no-headless` | Show browser window | No |
| `--scenario-timeout <min>` | Per-scenario timeout in minutes (default: 10) | No |
| `--batch-size <n>` | Scenarios per execution batch (default: 8) | No |
| `--browser-proxy <url>` | Configurable browser fallback proxy; overrides `QA_BROWSER_PROXY_SERVER`. The run first probes Library directly with proxy inheritance disabled and uses this proxy only after direct failure. The measured choice is persisted in `context/browser_preflight.json`. | No |
| `--scenario <selector>` | Freeze Stage 6 to comma-separated scenario IDs or a priority selector such as `priority:P0`. Resumes inherit `execution_scope.json`; a conflicting selector fails closed. After a continuation the frozen expression is the union id list, so `--scenario` on `--resume` must repeat that union or be omitted. | No |
| `--resume <KEY>` | Resume an interrupted run. After a continuation, `--resume KEY` without `--scenario` re-enters the live run; `--resume KEY --scenario <expr>` compares against the frozen union id list. An invalidated run (marker / `task.status` invalidated / `INVALIDATED.md` / `MOVED.md` / `invalidated-*` names / hand-renamed minted runs under `runs/`) is refused with `RUN_REFUSED (source_invalidated)`, exit 3, before anything is written or deleted. | No |
| `--continue <KEY>` | Append a scope segment to a completed run. Requires `--scenario`. Mutually exclusive with `--resume` and `--qa-plan`. See [continuation.md](continuation.md). Refuses `source_invalidated` for marker / `task.status` invalidated / `INVALIDATED.md` / `MOVED.md` / `invalidated-*` names / hand-renamed minted runs under `runs/`. | No |
| `--invalidate <KEY>` | Mark the feature's latest finalized run invalidated in place (nothing is moved). Requires `--reason-file`. `--resume-run-id` is required to target an unfinalized run. `NO_RUN_FOUND` / `RUN_ID_NOT_FOUND` pass through as exit 3 (not mapped to 1 like `--status`). Mutually exclusive with `--qa-plan`, `--resume` and `--continue`. | No |
| `--reason-file <path>` | UTF-8 reason for `--invalidate`. The marker's `sha256` is of the file's exact bytes. | With `--invalidate` |
| `--campaign-report <KEY>` | Regenerate `output/qa-browser-test/<KEY>/campaign_report.md` (+ `.json`) across every `runs/<id>/` under the key — one row per source-scenario family with the latest status and its `<run-id> · segment <k>` provenance; invalidated runs listed apart. Takes the FEATURE ROOT (`feature_dir`), so no run is resolved, minted or refused — an invalidated latest run cannot block it. Also regenerated best-effort when a run's final_report completes and after `--invalidate`. Mutually exclusive with `--qa-plan`, `--resume`, `--continue` and `--invalidate`. See [campaign-report.md](campaign-report.md). | No |
| `--debug` | Enable debug logging (`debug.md` in run dir) | No |
| `--dry-run` | Run Stages 1–4 only; skip Stage 4.5 and execution | No |
| `--objects-manifest-only` | Write Stage 2.7 `test_objects_manifest.{json,md}` and exit; works with a fresh run or `--resume`; implies no browser preflight (same as `--dry-run`) | No |
| `--skip-confirm` | Skip Stage 4.5 user plan approval gate (for CI/automation) | No |
| `--reconcile-progress` | Replay step-ticks against existing `scenario_result_*.json`; lifts `skipped` stages to `pending` | No |
| `--status <RUN_ID>` | Print run status and exit. Lists invalidated runs separately. | No |
| `--repro-report <ISSUE_KEY>` | Rebuild `reverification_report.md` for a completed run (backfill, no tests re-run). An invalidated run is refused with `RUN_REFUSED (source_invalidated)`, exit 3, before anything is written or deleted. | No |

## Migration Verb

| Invocation | Description |
|------------|-------------|
| `migrate-run-artifacts <runDir>` | Idempotently migrate a run's legacy monolithic artifacts (`objects_to_create.json`, v2 `test_progress.md`) into the canonical sharded directories (`objects_to_create/`, `test_progress/`). Takes a literal run-dir path (not a RUN_ID). Exact source bytes are archived under `archive/` only after full verification; evidence lands in `archive/run-artifact-migration.json`. Deliberately takes **no options** — re-running is already safe, and a conflicting pre-existing archive is a fail-closed refusal that must never be bypassable, so there is no `--force`. A v1 progress monolith is reported `absent` and left untouched (v1 stays monolithic). |

## Lane Auth Verb (`ensure-lanes-authed`)

| Invocation | Description |
|------------|-------------|
| `ensure-lanes-authed <runDir>` | DIRECT, serialized I/O verb (`ensureLanesAuthed.mjs`) that authenticates every Stage-6 lane — replaces the retired prompt-text bash builders an Agent-tool subagent could not reliably execute. Calls `resolveLaneAccounts` (`laneAuth.mjs`): parallel mode requires every lane's `QA_LANE_<k>_USER`/`QA_LANE_<k>_PASS` complete AND pairwise-distinct; any lane missing/blank or any duplicate username is a LOUD `serial-fallback` to 1 lane on `QA_LIBRARY_DEFAULT_USER`/`PASS` (never a silent same-account parallel run). Authenticates each lane SERIALIZED — one login attempt per lane, protecting the ~5-failed-login MSTR lockout budget — and writes the redacted `<runDir>/lane_auth.json` (password values are never returned, logged, or persisted). `dispatch-batch` (below) re-invokes this automatically, scoped to only the lanes it is about to redispatch. Exit `0` iff every lane authenticated; `1` otherwise. |

## Batch Orchestration Verbs

Alternative to the per-unit `mark-scenario-dispatched` → spawn → `write-meta` pattern (see SKILL.md's **Post-Dispatch Verification (Stage 6)**) — drives a whole batch's attempt-spend and commit decisions through one call each. All three take a literal run-dir path and **no options**.

| Invocation | Description |
|------------|-------------|
| `prep-batch <runDir>` | Deterministically select the next eligible batch and write `<runDir>/batches/prepared_batch.json` (prompts, scratch dirs, lane plan). Spends no attempt, appends no event; unchanged state re-prepares a byte-identical record. **Refuses with `BATCH_IN_FLIGHT` when the record on disk still has dispatched-but-uncommitted requests** — re-preparing would retarget generation N+1, stranding those spent attempts (`commit-batch` then rejects them as `stale_generation`) and letting `dispatch-batch` spend a second real login each. Run `commit-batch` first, or set `QA_BROWSER_PREP_BATCH_FORCE=1` to re-prep over genuinely abandoned attempts. A `serial-fallback` lane decision narrows the batch to exactly ONE laneless request. |
| `dispatch-batch <runDir>` | Revalidate the prepared batch (manifest hash, prompt hashes, paths, eligibility, lane auth via `ensure-lanes-authed` above) and, only if every request passes, book `scenario_start`/`spawn` events and write the launch manifest. Idempotent — a repeated call on an already-dispatched batch books zero new events. One failing request aborts the whole round (validate-all-then-book). |
| `commit-batch <runDir>` | Fold every DISPATCHED request's result back into canonical state, best-effort and independently — one unit's bad/missing result never blocks or rolls back another. Prints `{ batch_hash, outcomes: [{ unit_id, outcome, detail? }] }` where `outcome` is one of `committed`, `already_committed`, `missing_result`, `invalid_result`, `stale_generation`. Requires the batch to have been dispatched at least once (a prepared-but-never-dispatched batch is a typed error). Exit `0` iff every outcome is `committed`/`already_committed`; `1` if some unit is still unresolved (retry-safe — re-run once fixed); `2` on a batch-level failure. |

## Parent Runtime Termination Adapter

Use this parent-only procedure for every Stage 5/6 child attempt:

1. Capture the request's pre-spawn dispatch identity, spawn that exact manifest request, then immediately call `record-runtime-binding` with the manifest path/index, captured identity, runtime, cancellable task handle, and spawn/bind timestamps. A runtime that returns no cancellable handle must fail closed; the attempt stays active and no cleanup, retry, exhaustion, or replacement launch is allowed.
2. Run `advance-dispatch-pool <runDir>`. When it returns `termination_required`, terminate the exact native task named by its durable binding. Publish the canonical request and receipt only through the parent verbs: `request-runtime-termination`, then `record-runtime-termination` after the runtime confirms that exact handle terminated.
3. Re-run `advance-dispatch-pool`. Only after the exact receipt validates may the lifecycle close the browser session, append the stall event, clear the unit's screenshot staging directory, and return a retry/exhaustion or replacement manifest. Apply the existing mark-before-spawn contract, then launch each returned replacement under the global launch fence. An outstanding `termination_required` may coexist with sibling commits, but suppresses every new Stage 5/6 launch.

The complete flag spellings are emitted by `bash skills/qa-browser-test/scripts/run.sh --help` under **Batch orchestration**. Children are response-only for runtime control: they write their declared result, never call these parent verbs, and never author a receipt or manual JSON in `dispatch/`.

`authored_by: parent` is a behavioral parent-orchestrator contract. Canonical records validate exact identity, binding, handle, digest, and timestamp coordinates; they are not same-authority cryptographic proof. Cryptographic proof against a child with the same filesystem/runtime authority is out of scope until the runtime supplies signed attestations or parent-only storage.

## Operator Recovery Verbs

Explicit, attributed repairs for a run that would otherwise be stuck or silently wrong. Each replaces a hand-edit of a run artifact. All take a literal run-dir path.

| Invocation | Description |
|------------|-------------|
| `waive-gate <runDir> --gate <id> --reason <text> --approved-by <who>` | Record an explicit waiver for one coverage-contract v3 run-accounting gate into `<runDir>/coverage_v3_gate_waiver.json`. Valid `--gate` ids: `initial_amplification`, `realized_amplification`, `p0p1_fixture_block`, `total_fixture_block` — an unknown id is a loud refusal that writes nothing. Both `--reason` and `--approved-by` are REQUIRED: an unattributed waiver is refused. Use when a gate is irreducibly unsatisfiable (e.g. `p0p1FixtureBlockMax` is a frozen `0`, but no Android client exists on the host, so P1 units can only ever block). A waived gate does NOT fail the run, is re-stated in `coverage_v3_metrics.json`'s `gate_waivers[]`, and is rendered as **Waived Gates** in the final report — it never silently disappears, and it never rewrites the underlying metric. Waiving a gate that did not actually violate is inert and is not reported as a waiver. A waiver for one gate never suppresses a different failing gate. |
| `record-manual-gate <runDir> --unit-id <id> --verdict <pass\|fail\|blocked\|unsupported> --reason <text> --approved-by <who>` | Close ONE `manual_required` unit with attributed off-browser evidence, appending a terminal event to `coverage_v3_unit_journal.json` with `reason: "manual-gate"` and an evidence block carrying `observed`, `approved_by`, and the unit's frozen `route`/`surface`. `manual_required` is in `V3_COMPLETION_BLOCKERS`, and the planner freezes every `mobile`/`workstation_native_editor`/`manual` campaign there (route is derived from the master surface — see qa-plan-orchestrator's `executionRouteInference.mjs`), so without this verb such a run could only finalize by waiving its run-accounting gates wholesale. NOT a substitute for `reingest-unit`: that verb re-reads a unit's own `result.json`, which a browser executor writes; a manual gate has no executor and no `result.json`, only a human's account of what they did off-browser. Refuses a unit whose frozen `initial_status` is not `manual_required` (so an ordinary unit can never be hand-passed through this path), a unit absent from the frozen manifest, a non-terminal `--verdict`, and a missing `--reason`/`--approved-by`. Recorded at `attempt: 0` like a derived event, so a real result the unit later produces supersedes it; append-only, so a verdict can be revised and both are visible. Prints the status transition (`manual_required -> pass`). Example: `bash run.sh record-manual-gate output/qa-browser-test/BCIN-8194/runs/<id> --unit-id campaign_61391b8a:master --verdict blocked --reason "no Android client on tec-l-1183620" --approved-by "Yin, Xue"`. |
| `reingest-unit <runDir> --unit-id <unit_id>` | Force re-ingestion of ONE already-terminal v3 unit, appending a corrective event to `coverage_v3_unit_journal.json` from the current `scenarios/<unit_id>/result.json`. The journal is append-only last-event-wins, so a corrective event is always legal; this verb is the supported alternative to hand-appending one. Ordinary ingestion already re-ingests automatically when a unit's on-disk `meta.json` `attempt` EXCEEDS the attempt in its latest journal event — reach for this verb only when a correction was made at the same attempt number. Refuses a unit that is not in the frozen manifest, and a run with no frozen v3 manifest. Prints the status transition (`blocked -> pass`). |
| `strategy-test-run rebind <qaRunDir> --run-dir <path> [--repo-root <path>]` | (From `bin/strategy-test-run`, not runStage.) Re-point a qa-browser-test run's `run.json` at a LIVE strategy-test run directory, and record the checkout it was rebound from. Use when the binding is stranded — most often because the git worktree the run began in was deleted, taking `output/strategy-test/runs/<ID>` with it. Validates the target exactly as a stage boundary does (directory exists, readable `run_state.json`, status `active`), so a rebind can never swap one dead path for another; a finalized run is refused. Preserves every other `run.json` field. Without this, `capture-finding` degrades to a silent no-op and the run keeps executing while recording nothing. |
| `reset-dependency-classification <runDir>` | Reset Stage 2 (`dependency_classification`) to `pending` so re-running it regenerates `objects_to_create` restamped with the current plan's `source_plan_sha256`. Use when Stage 5 refuses with `OBJECTS_TO_CREATE_STALE` — the plan moved out from under Stage 2's original classification. Resets stage status only: the stale `objects_to_create/` directory is left in place, so Stage 2 will refuse to overwrite it with `OBJECTS_ALREADY_EXISTS` unless it is removed first. Without removing that directory too, the run stays wedged on the same staleness error. |
| `invalidate <runDir> --reason-file <path>` \| `--check` | Stamp `run.json.invalidated` + `INVALIDATED.md` + `task.status invalidated` in place (never moves the dir). Success: `RUN_INVALIDATED <runDir> sha256=<sha> finalized_at=stamped\|kept`. Same-sha re-run: `RUN_ALREADY_INVALIDATED` exit 0. `--check` is the read-only pre-flight used by `run.sh` before `--repro-report`'s delete and the `--resume` writes: `RUN_ACTIVE` exit 0 or `RUN_REFUSED (source_invalidated)` exit 3, no writes. Refusals: `INVALIDATE_REFUSED (<reason>): <detail>` exit 3 (`run_not_found`, `run_state_unreadable`, `reason_file_unreadable`, `reason_empty`, `already_invalidated`). Legacy hand-moved dirs stay readable; `--invalidate` may still stamp them. After the stamp the feature-level `campaign_report.{md,json}` is regenerated best-effort (a lost rollup prints one `campaign_report skipped: <reason>` warning and never changes the exit code). |
| `campaign-report <featureRoot>` | Regenerate `<featureRoot>/campaign_report.json` then `campaign_report.md` from every `runs/<id>/` under the key (`run.sh --campaign-report <KEY>` passes `feature_dir KEY`). The positional is the FEATURE ROOT, not a run dir: nothing is resolved, minted, reconciled or traced, and the verb runs before the invalidated-run refusal. Success: `CAMPAIGN_REPORT_WRITTEN <featureRoot>/campaign_report.md runs=<n> scenarios=<m> invalidated=<k>` exit 0. Refusal: `CAMPAIGN_REPORT_REFUSED (feature_root_not_found): <path>` exit 3 when `<featureRoot>/runs` is not a directory. Model and ordering rules in [campaign-report.md](campaign-report.md). |

## P0 Pilot Trace Verifier

After a live pilot finalizes, verify the latest BCIN-8194 run directly through the dashboard API:

```bash
node skills/qa-browser-test/scripts/verifyPilotTrace.mjs \
  --feature BCIN-8194 \
  --scenario priority:P0 \
  --dashboard-url http://localhost:4317
```

Pass requires a finalized run, measurable operator request and provenance, zero trace loss,
a passing completeness gate, a frozen P0-only scope containing every P0 unit, no P1/P2
execution dispatch, and prompt/input/output evidence (or an explicit not-run reason) for
every reserved phase. Use `--run-id <id>` to audit a specific run. Exit codes are 0=pass,
1=verification violations, and 2=usage/API failure.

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

## Manifest Schema Versioning & Fail-Closed v2 Contract

Applies only to coverage-contract v2 runs (a `qa_plan_final.md` declaring any `Iterates:` member;
see SKILL.md's **Coverage Contract v2**).

- **`manifest_schema_version`** classifies `coverage_execution_manifest.json`'s on-disk SHAPE —
  distinct from the pre-existing `coverage_contract_version` (the check-id/tuple fingerprint
  input). The field is **absent** on every manifest frozen before this release: absence resolves
  to **v1 (legacy)**, never the current default, so a manifest cannot be retroactively relabeled
  current just because a reader was upgraded after it was written. A resume re-derives a v1
  manifest through `buildManifestLegacy` — a frozen-in-time re-export of the pre-this-release
  builder — forever, so it never spuriously hash-mismatches once the current builder (`buildManifest`,
  which stamps `manifest_schema_version: 2` on every NEW manifest) gains a schema-2+ shape change.
- **Tagged checks (schema 2):** every check carries `check_kind: 'iteration'` (one per declared
  `(dimension, value)` member, the pre-existing shape) or `'acceptance'` — one per expected-bearing
  step, generated for every zero-iteration source scenario, per browser unit, with a
  content-addressed `check_id` and explicit, optionally surface-scoped `acceptance_fixture_bindings`
  (`objects_to_create`'s new field). Acceptance checks are excluded from failure-expansion — they
  document coverage for a scenario with no `Iterates:` member, never gate a retry.
- **Fail-closed v2 identity (`V2_MANIFEST_REQUIRED`):** any run carrying a
  `coverage_contract_version: 2` marker (in `test_progress.md`/`test_progress/header.md`) or a
  v2-shaped execution-unit id (`scenario-NN--surface--mode`) — in `task.json`'s scenarios or an
  on-disk `scenarios/<id>/result.json` — without a readable, structurally valid frozen
  `coverage_execution_manifest.json` throws typed `V2_MANIFEST_REQUIRED` **before any mutation**
  (execution dispatch, progress reconcile, or the reconcile-from-disk repair path). Recovery:
  regenerate the manifest by re-running the `test_plan` stage, or restore the frozen manifest file
  for this run before resuming.
- **Shared eligibility, machine-readable blocked persistence:** serial and parallel dispatch both
  route through the same `evaluateUnitEligibility`, so a pending unit that is not yet eligible
  persists as **blocked** with the identical structured `status_reason: { code, detail }`
  regardless of lane count. `code` is one of `DEPENDENCY_UNMET`, `SETUP_BLOCKED`, or
  `RETRY_EXHAUSTED`. **Reopen-on-resume:** a later resume re-evaluates every blocked unit whose
  reason is `DEPENDENCY_UNMET`/`SETUP_BLOCKED` against current state and returns it to pending if
  the block has cleared; `RETRY_EXHAUSTED` never reopens.
- **Quarantine file:** a scenario id the frozen manifest does not own (an extra carried over from
  a prior plan revision, or an on-disk result whose id the manifest never declared) is never
  silently dropped — it is persisted to `quarantined_scenarios.json` at the run-dir root for a
  human to inspect, keyed by id, most-recent evidence wins.

## `--continue`

`--continue <ISSUE_KEY> --scenario <expr>` re-enters a **completed** run (the source is finalized, so this is not `--resume`) and appends one execution-scope segment. Env flags are still required so identity can be compared; `--qa-plan` is not used and a new run is never minted. `--resume-run-id` names a specific run; otherwise `latest_run_dir` is used.

Refusals print `CONTINUATION_REFUSED (<reason>): <detail>` and exit 3 without writing. Named reasons: `run_not_found`, `unsupported_coverage_contract_version` (v3), `run_not_completed` (use `--resume`), `source_invalidated`, `plan_sha256_unavailable` / `plan_sha256_mismatch`, `env_build_identity_unavailable` / `env_build_identity_mismatch`, `execution_scope_missing` / `execution_scope_invalid`, `source_digest_mismatch`, `scenario_selector_invalid`, `continuation_adds_nothing`. `source_invalidated` covers a Stage 4 object marker, `task.status` invalidated, `INVALIDATED.md` / `MOVED.md`, `invalidated-*` names, and hand-renamed minted runs under `runs/`; `--resume`, `--continue` and `--reuse-plan-from` all refuse those sources. Identity compares plan bytes and the `envs` block only (`project` / `headless` excluded). An unresolved delta alias is **not** a refusal: it writes `spawn_manifest_test_objects.json` plus `continuation/pending/` and prints `SPAWN_MANIFEST:`.

Superseded `final_report.md` and `reverification_report.md` are archived under `continuation/segment-<k>/`. `suggestion_generation` and `github_issues` stay no-ops (their outputs remain, so segment-1 failures are not re-filed). Delete `improvement_suggestions.md` first if you want a fresh suggestions pass.

See [continuation.md](continuation.md) for segment records, the pending gate-block flow, and the files the verb writes.

## Breaking Changes (v1 → v2)

- `--env-url`, `QA_BROWSER_TEST_USER`, `QA_BROWSER_TEST_PASS`, `--credentials` **removed**
- `--object-result-path` **removed** (exit 2). Object result path is deterministic (`objects/<name>/result.json`).
- `environment.json` schema changed: `{ url, user, project, headless }` → `{ envs: { library, webstation, bi_web }, project, headless }`. Old runs cannot be resumed.
