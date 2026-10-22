#!/usr/bin/env bash
set -Eeuo pipefail

# `dirname` is an EXEC, and on a saturated host it is process CREATION that
# amplifies, not the work done: measured under two concurrent full-suite vitest
# runs, every external exec costs ~0.25s while a `$(cd X && pwd)` FORK is free.
# This prologue exec'd three of them to do string surgery bash does natively, so
# a usage error that costs 50ms idle cost ~1.5s loaded. Guarded by
# tests/bash/run-sh-usage-exec-budget.bats, whose third case pins the
# invocation spellings where `${x%/*}` and `dirname` actually differ.
#
# `if`, never `x && y`: a false `&&` list is the whole statement's status, which
# `set -e` (already on above) would propagate — the same trap load_node_runtime
# documents below.
_qbt_src="${BASH_SOURCE[0]}"
_qbt_dir="${_qbt_src%/*}"
if [[ "${_qbt_dir}" == "${_qbt_src}" ]]; then
  _qbt_dir='.' # no '/' at all ('run.sh') — dirname answers '.'
elif [[ -z "${_qbt_dir}" ]]; then
  _qbt_dir='/' # a root child ('/run.sh') — dirname answers '/'
fi
SCRIPT_DIR="$(cd "${_qbt_dir}" && pwd)"
unset _qbt_src _qbt_dir

# #374: --help must not pay for the environment it never uses. Sourcing nvm costs
# ~0.38s (≈100% of a --help invocation) and the helpers below can abort under
# `set -e` when config is unresolvable, so a pure-bash usage heredoc is answered
# here, before any of it. Guarded by tests/bash/run-sh-help-no-nvm.bats.
usage() {
  cat <<'USAGE_EOF'
Usage: bash skills/qa-browser-test/scripts/run.sh [options]

Preparation only:
  sync-plan <runDir> [--dry-run] [--adopt <packet.json>] [--require-library-pool]

Required:
  --qa-plan <path>                 Path to qa_plan_final.md

Environment (at least one --library-url and one --library-user required):
  --library-url <[slot=]url>       Library URL. Repeatable. Shorthand (no `slot=`) uses `default`.
  --library-user <[slot=]u:p>      Library user. Repeatable. Shorthand uses `default`.
  --webstation-url <[slot=]url>    Webstation admin-modeling URL. Repeatable.
  --webstation-user <[slot=]u:p>   Webstation user. Repeatable.
  --bi-url <[slot=]url>            Legacy BI Web URL. Repeatable.
  --bi-user <[slot=]u:p>           BI Web user. Repeatable.
  --shared-user <slot=u:p>         User that fans out to every role that doesn't already define that slot.
                                   Slot name is required (no shorthand).

Slot names must match `[a-z][a-z0-9_]*`. `default` is reserved — auto-synthesized only
by shorthand flags. Mixing shorthand and named flags within the same role is an error.

Env-var equivalents (flag always wins):
  QA_<ROLE>_<SLOT>_URL       e.g. QA_LIBRARY_DEFAULT_URL
  QA_<ROLE>_<SLOT>_USER      e.g. QA_LIBRARY_ADMIN_USER
  QA_<ROLE>_<SLOT>_PASS      e.g. QA_LIBRARY_ADMIN_PASS
  where <ROLE> is LIBRARY, WEBSTATION, or BI.

Optional:
  edited-plan <runDir> --shard <name.md> [--scenario <exact-id>] [--session <name>]
                     [--credentials-file <gitignored-env>] [--session-owner-dir <checkout>]
                                   Execute hand-edited H3 units in the same run with a
                                   separate result ledger.
  edited-plan-commit <runDir> --shard <name.md>
                                   Validate and commit the active edited-plan result.
  --objects-to-create <path>       Pre-existing objects_to_create.json (rich or flat schema).
                                   Stage 2 audits and enriches it against the QA plan
                                   instead of regenerating from scratch.
  --reuse-plan-from <runDir>       Copy frozen Stage 3/4 plan artifacts from a named prior
                                   run dir when a complete fingerprint matches. Invalidated
                                   runs are ineligible. Default is today's generate path.
  --run-id <id>                    Run identifier (defaults to Jira key in filename, or parent dir name)
  --no-headless                    Show browser (disable headless mode)
  --scenario-timeout <min>         Per-scenario timeout in minutes (default: 10)
  --batch-size <n>                 Scenarios per execution batch (default: 8)
  --browser-proxy <url>            Fallback browser proxy. Used only when a direct Library probe fails.
                                   Overrides QA_BROWSER_PROXY_SERVER.
  --profile-role <name=value>      Named profile role override (repeatable).
  --profile-project <name=value>   Named profile project override (repeatable).
  --profile-path <name=value>      Named profile target-path override (repeatable).
  --profile-url-slot <name=slot>   Resolve a named profile URL from an environment slot.
  --profile-user-slot <name=slot>  Resolve a named profile user/password from an environment slot.
  --profile-supporting <spec>      Supporting object as name=obj_name:type:location (repeatable).
  --resume <ISSUE_KEY>             Resume an interrupted run
  --resume-run-id <RUN_ID>         Name one run when --resume finds two unfinalized
                                   (--run-id above names the FEATURE, not the run)
  --continue <ISSUE_KEY>           Continue a completed run with a new --scenario.
                                   Mutually exclusive with --resume and --qa-plan.
  --invalidate <ISSUE_KEY>         Mark the latest finalized run invalidated in place.
                                   Mutually exclusive with --qa-plan, --resume and --continue.
  --reason-file <path>             Required with --invalidate. SHA-256 is of the file's exact bytes.
  --campaign-report <KEY>   Regenerate <KEY>/campaign_report.md across all runs (no run is resolved or minted)
  --scenario <selector>            Freeze execution to comma-separated IDs or priority:P0.
                                   Resumes inherit the scope and reject conflicting selectors.
  --status <RUN_ID>                Print run status and exit
  --repro-report <ISSUE_KEY>       Rebuild reverification_report.md for a completed run (backfill, no tests re-run)
  --legacy-plan                    Permit absence of qa_clarification_closure.json (old plans only)

Migration:
  migrate-run-artifacts <runDir>   Idempotently migrate a run's legacy monolithic
                                   artifacts into the canonical sharded layout (no options;
                                   re-running is already safe, so there is no --force)

coverage-contract v3 operator verbs (each writes ONE artifact; none spends an attempt):
  waive-gate <runDir> --gate <id> --reason <text> --approved-by <who>
                                   Excuse a run-accounting gate the run cannot satisfy.
                                   Gate ids: p0p1_fixture_block | total_fixture_block.
  record-manual-gate <runDir> --unit-id <id> --verdict <pass|fail|blocked|unsupported>
                     --reason <text> --approved-by <who>
                                   Close a manual_required unit with attributed off-browser
                                   evidence. The unit must be gated in the frozen manifest.
  reingest-unit <runDir> --unit-id <id>
                                   Re-read one unit's result.json into the journal, even
                                   when the unit is already terminal.
  reset-dependency-classification <runDir>
                                   Reset Stage 2 to pending (leaves objects_to_create/ in
                                   place — remove it first or Stage 2 refuses).

  Example:
    bash run.sh record-manual-gate output/qa-browser-test/BCIN-8194/runs/<id> \
      --unit-id campaign_61391b8a:master --verdict blocked \
      --reason "no Android client on tec-l-1183620" --approved-by "Yin, Xue"

Lane auth:
  ensure-lanes-authed <runDir>     Authenticate every Stage-6 lane session as its own
                                   account, serialized, and write <runDir>/lane_auth.json.
                                   Standalone diagnostic verb; exits 0 only when every
                                   attempted lane is authed.

Batch orchestration:
  record-runtime-binding <runDir> --kind <kind> --unit-id <id> --attempt <n>
                         --dispatch-id <id> --dispatch-digest <sha> --request-digest <sha>
                         --manifest-path <json> --request-index <n>
                         --runtime <name> --task-handle <id>
                         --spawned-at <ISO> --bound-at <ISO>
  request-runtime-termination <runDir> --kind <kind> --unit-id <id> --attempt <n>
                              --dispatch-id <id> --dispatch-digest <sha> --request-digest <sha>
                              --requested-at <ISO>
  record-runtime-termination <runDir> --kind <kind> --unit-id <id> --attempt <n>
                             --dispatch-id <id> --dispatch-digest <sha> --request-digest <sha>
                             --runtime <name> --task-handle <id>
                             --outcome terminated --terminated-at <ISO>
  advance-dispatch-pool <runDir>  Poll output paths, commit valid results, close stalled
                                   sessions, and fill newly free slots (no child wait).
  prep-batch <runDir>              Deterministically prepare the next dispatch batch's
                                   prompts/scratch dirs/lane plan and write
                                   <runDir>/batches/prepared_batch.json (no options; never
                                   spends an attempt or appends an event). Safe to re-run
                                   while nothing is in flight; refuses with BATCH_IN_FLIGHT
                                   when the record on disk still has dispatched-but-
                                   uncommitted requests (run commit-batch first, or set
                                   QA_BROWSER_PREP_BATCH_FORCE=1 to re-prep over abandoned
                                   attempts).
  dispatch-batch <runDir>          Revalidate a prepared batch (manifest hash, prompt
                                   hashes, paths, eligibility, lane auth) and, only if
                                   everything passes, book scenario_start/spawn events and
                                   write the launch manifest (no options; idempotent — a
                                   repeated call on an already-dispatched batch books zero
                                   new events). Refuses SERIAL_FALLBACK_FANOUT for a
                                   non-parallel batch holding more than one request.
  commit-batch <runDir>            Best-effort commit every request in a DISPATCHED
                                   prepared batch, independently (no options; retry-safe —
                                   a unit's failure never stops or rolls back any other,
                                   and a repeated call never re-commits an already-committed
                                   unit). Prints `{ batch_hash, outcomes }`; exits 0 only if
                                   every outcome is committed/already_committed.

Debug:
  --debug                          Enable debug logging (writes debug.md to run dir)
  --dry-run                        Run Stages 1-5 only; skip execution
  --objects-manifest-only          Write Stage 2.7 test object manifest and exit
  --skip-confirm                   Skip user review gate (for CI/automation)

Breaking changes since v1:
  - `--env-url`, `QA_BROWSER_TEST_USER`, `QA_BROWSER_TEST_PASS`, and `--credentials` are gone.
  - Use `--library-url`, `--library-user`, and the env-var equivalents above.

Examples:
  # Basic run (single library URL + user)
  bash run.sh --qa-plan plan.md \
    --library-url https://tec.labs/MicroStrategyLibrary \
    --library-user "${QA_LIBRARY_DEFAULT_USER}:${QA_LIBRARY_DEFAULT_PASS}"

  # Multiple library users + a webstation surface (BCIN-2681 shape)
  bash run.sh --qa-plan plan.md \
    --library-url    https://tec.labs/MicroStrategyLibrary \
    --library-user   admin="${QA_LIBRARY_DEFAULT_USER}:${QA_LIBRARY_DEFAULT_PASS}" \
    --library-user   user2=user2:userpass \
    --webstation-url https://tec.labs/MicroStrategyLibrary/apps/admin-modeling \
    --webstation-user admin="${QA_LIBRARY_DEFAULT_USER}:${QA_LIBRARY_DEFAULT_PASS}" \
    --no-headless

  # Resume failed run, single scenario, non-headless browser
  bash run.sh --resume BCIN-2681 --scenario scenario-05 --no-headless --debug

  # Continue a completed run with an additional scenario
  bash run.sh --continue BCIN-9446 --scenario scenario-36--Library-Report--consumption
USAGE_EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

# #374, extended to the direct verbs. Sourcing nvm was measured at 10.5s on this
# host, not the ~0.38s that note assumed, and it sat above every verb below — so a
# `prep-batch` with no runDir spent ten seconds before printing one line of bash.
# Test suites spawn those usage errors under a 15s `spawnSync` timeout; a timed-out
# spawnSync yields `status: null` and an EMPTY stderr, which reads as "the error
# message vanished" and moves with machine load. So the runtime is loaded only
# where a node process is actually about to start — every `load_node_runtime` call
# site below sits BELOW its own argument validation. Guarded by
# tests/bash/run-sh-verb-usage-no-nvm.bats, whose third case pins the complement —
# every invocation that DOES reach node still gets the runtime.
#
# `load_node_runtime` itself moved to lib/bash/nodeRuntime.sh once the same defect
# surfaced a third time, in qa-plan-gap-miner: that file carries the measurements
# and the PATH-probe rationale, and tests/bash/run-sh-node-runtime.bats now holds
# every skill's run.sh to it rather than this one alone.
# shellcheck source=../../../lib/bash/nodeRuntime.sh
source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"

# Explicit operator path for hand-edited progress shards. This early dispatch never loads
# the legacy pipeline, so obsolete frozen projection validation cannot block the authored
# Setup/Checks. It writes only the run-local edited-plan ledger and attempt containers.
if [[ "${1:-}" == "edited-plan" || "${1:-}" == "edited-plan-commit" ]]; then
  EDITED_PLAN_VERB="${1}"
  shift
  if [[ $# -lt 3 ]]; then
    printf 'Error: %s requires <runDir> --shard <name.md>\n\n' "${EDITED_PLAN_VERB}" >&2
    usage >&2
    exit 1
  fi
  load_node_runtime
  if [[ "${EDITED_PLAN_VERB}" == "edited-plan-commit" ]]; then
    node "${SCRIPT_DIR}/runEditedPlan.mjs" commit "$@"
  else
    node "${SCRIPT_DIR}/runEditedPlan.mjs" prepare "$@"
  fi
  exit $?
fi

if [[ "${1:-}" == "sync-plan" ]]; then
  load_node_runtime
  shift
  exec node "${SCRIPT_DIR}/lib/progress-tracking/planSyncCli.mjs" "$@"
fi

# Quick --status check (before full arg parse)
if [[ "${1:-}" == "--status" ]]; then
  STATUS_RUN_ID="${2:-}"
  if [[ -z "${STATUS_RUN_ID}" ]]; then
    printf 'Error: --status requires a RUN_ID\n\n' >&2
    usage >&2
    exit 1
  fi
  # `latest_run_dir` itself shells out to the run-trace CLI, so the runtime is
  # needed from here on — but not for the missing-RUN_ID branch above.
  load_node_runtime
  # READ path: never mints. Resolves the feature's latest run.
  STATUS_DIR="$(latest_run_dir "${STATUS_RUN_ID}")" || {
    log_error "No run found for ${STATUS_RUN_ID}"
    exit 1
  }
  if [[ ! -d "${STATUS_DIR}" ]]; then
    log_error "No run found at ${STATUS_DIR}"
    exit 1
  fi
  node "${SCRIPT_DIR}/lib/run-context/showStatus.mjs" "${STATUS_DIR}"
  exit 0
fi

# Standalone re-verification report backfill: rebuild reverification_report.md for an
# existing/completed run without re-executing tests. Deletes the stale report so the
# orchestrator handshake re-dispatches the agent.
if [[ "${1:-}" == "--repro-report" ]]; then
  REPRO_RUN_ID="${2:-}"
  if [[ -z "${REPRO_RUN_ID}" ]]; then
    printf 'Error: --repro-report requires an ISSUE_KEY\n\n' >&2
    usage >&2
    exit 1
  fi
  load_node_runtime
  # READ path: backfills a report for an existing run, never starts one.
  REPRO_DIR="$(latest_run_dir "${REPRO_RUN_ID}")" || {
    log_error "No run found for ${REPRO_RUN_ID}"
    exit 1
  }
  if [[ ! -d "${REPRO_DIR}" ]]; then
    log_error "No run found at ${REPRO_DIR}"
    exit 1
  fi
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" invalidate "${REPRO_DIR}" --check || exit $?
  rm -f "${REPRO_DIR}/reverification_report.md"
  log_info "=== Re-verification report backfill: ${REPRO_RUN_ID} ==="
  export RUN_ID="${REPRO_RUN_ID}"
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" repro_report "${REPRO_DIR}"
  exit $?
fi

# Migrate an existing run's legacy monolithic artifacts into the canonical
# sharded layout (see docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md).
# Takes a literal run directory path, not an ISSUE_KEY/RUN_ID (unlike --status/
# --repro-report above) — matches migrateRunArtifacts.mjs's own CLI contract.
# Deliberately takes no options: migration is already idempotent, and a
# conflicting pre-existing archive is a fail-closed refusal that must never be
# bypassable, so there is no --force here.
if [[ "${1:-}" == "migrate-run-artifacts" ]]; then
  MIGRATE_RUN_DIR="${2:-}"
  if [[ -z "${MIGRATE_RUN_DIR}" ]]; then
    printf 'Error: migrate-run-artifacts requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: migrate-run-artifacts takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${MIGRATE_RUN_DIR}" ]]; then
    log_error "No run found at ${MIGRATE_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/run-artifacts/migrateRunArtifacts.mjs" "${MIGRATE_RUN_DIR}"
  exit $?
fi

# Authenticate every Stage-6 lane session as its own account, SERIALIZED (never
# concurrent — protects the ~5-failed-login MSTR lockout budget), and write the
# structured (redacted) result to <runDir>/lane_auth.json. Standalone diagnostic verb
# (mirrors migrate-run-artifacts above); Task 7's dispatch also auto-invokes it before
# Stage-6 fan-out. Exits 0 only when every attempted lane is authed; nonzero otherwise.
if [[ "${1:-}" == "ensure-lanes-authed" ]]; then
  LANE_AUTH_RUN_DIR="${2:-}"
  if [[ -z "${LANE_AUTH_RUN_DIR}" ]]; then
    printf 'Error: ensure-lanes-authed requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: ensure-lanes-authed takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${LANE_AUTH_RUN_DIR}" ]]; then
    log_error "No run found at ${LANE_AUTH_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" ensure-lanes-authed "${LANE_AUTH_RUN_DIR}"
  exit $?
fi

# Deterministically prepare the next dispatch batch's prompts/scratch dirs/lane plan and
# write <runDir>/batches/prepared_batch.json (Task 6, checklist 3, A5/A8). Standalone verb
# (mirrors migrate-run-artifacts/ensure-lanes-authed above) — never spends an attempt or
# appends an event, and an unchanged run state re-prepares a byte-identical record.
#
# NOTE (review CRITICAL 2): "safe to re-run" holds only while nothing is in flight. A re-prep
# over a dispatched-but-uncommitted batch would retarget generation N+1 and strand the spent
# attempts, so the node CLI refuses it with BATCH_IN_FLIGHT unless
# QA_BROWSER_PREP_BATCH_FORCE=1 is set. This branch (like dispatch-batch/commit-batch) exits
# before the parsed env exports are sourced further down, so both that override and the lane
# count are read from lib/env.mjs's merged env (process env + .env) inside the node CLI —
# never from the exports this branch never reaches.
if [[ "${1:-}" == "advance-dispatch-pool" ]]; then
  ADVANCE_POOL_RUN_DIR="${2:-}"
  if [[ -z "${ADVANCE_POOL_RUN_DIR}" ]]; then
    printf 'Error: advance-dispatch-pool requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: advance-dispatch-pool takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${ADVANCE_POOL_RUN_DIR}" ]]; then
    log_error "No run found at ${ADVANCE_POOL_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" advance-dispatch-pool "${ADVANCE_POOL_RUN_DIR}"
  exit $?
fi

if [[ "${1:-}" == "prep-batch" ]]; then
  PREP_BATCH_RUN_DIR="${2:-}"
  if [[ -z "${PREP_BATCH_RUN_DIR}" ]]; then
    printf 'Error: prep-batch requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: prep-batch takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${PREP_BATCH_RUN_DIR}" ]]; then
    log_error "No run found at ${PREP_BATCH_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" prep-batch "${PREP_BATCH_RUN_DIR}"
  exit $?
fi

# The attempt-spending boundary (Task 7, checklist 3, A5/A6): revalidates a prepared batch
# (manifest hash, prompt hashes, paths, eligibility, lane auth) and, only if EVERY request
# passes EVERY check, books scenario_start/spawn events and writes the launch manifest.
# Standalone verb (mirrors prep-batch/ensure-lanes-authed above) — idempotent: a repeated
# call on an already-dispatched batch books zero new events and reports each request as
# already_dispatched.
if [[ "${1:-}" == "dispatch-batch" ]]; then
  DISPATCH_BATCH_RUN_DIR="${2:-}"
  if [[ -z "${DISPATCH_BATCH_RUN_DIR}" ]]; then
    printf 'Error: dispatch-batch requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: dispatch-batch takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${DISPATCH_BATCH_RUN_DIR}" ]]; then
    log_error "No run found at ${DISPATCH_BATCH_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" dispatch-batch "${DISPATCH_BATCH_RUN_DIR}"
  exit $?
fi

# Best-effort typed-commit verb (Task 8, checklist 3, A7) — the THIRD and final step in the
# prep-batch -> dispatch-batch -> commit-batch lifecycle. Standalone verb (mirrors
# dispatch-batch/prep-batch above) — every request in the dispatched batch is committed
# independently; one unit's failure never stops or rolls back any other, and a repeated
# call never re-commits an already-committed unit.
if [[ "${1:-}" == "commit-batch" ]]; then
  COMMIT_BATCH_RUN_DIR="${2:-}"
  if [[ -z "${COMMIT_BATCH_RUN_DIR}" ]]; then
    printf 'Error: commit-batch requires a runDir\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ $# -gt 2 ]]; then
    printf 'Error: commit-batch takes no options (unrecognized: %s)\n\n' "${3}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${COMMIT_BATCH_RUN_DIR}" ]]; then
    log_error "No run found at ${COMMIT_BATCH_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" commit-batch "${COMMIT_BATCH_RUN_DIR}"
  exit $?
fi

# Past every direct verb: the full pipeline always reaches node, so load the runtime
# once here rather than at each of its own call sites.
load_node_runtime

# Unit-commit verbs documented by SKILL.md. These take a runDir plus verb-specific flags,
# so runStage.mjs remains the single parser and validation authority. Keeping this table in
# sync with pipeline/directVerbs.mjs lets operators use the documented run.sh entrypoint
# instead of reaching past the skill wrapper mid-pilot.
case "${1:-}" in
  update-meta|reconcile|mark-object-dispatched|mark-scenario-dispatched|write-object-meta|write-meta|write-standalone-usage|record-runtime-binding|request-runtime-termination|record-runtime-termination)
    node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" "$@"
    exit $?
    ;;
esac

# coverage-contract v3 operator verbs. Unlike the batch verbs above these take FLAGS after
# the runDir, so the tail is forwarded verbatim and the node CLI owns its validation (each
# one refuses a missing/blank flag loudly and writes nothing).
#
# These exist here because SKILL.md has always documented `run.sh waive-gate <runDir> ...`
# while run.sh implemented no such verb — BCIN-8194's operator found out mid-run and had to
# reach past it to `node lib/pipeline/runStage.mjs waive-gate`. Documented-but-absent is
# worse than absent.
if [[ "${1:-}" == "waive-gate" || "${1:-}" == "reingest-unit" \
   || "${1:-}" == "record-manual-gate" || "${1:-}" == "reset-dependency-classification" ]]; then
  V3_VERB="${1}"
  V3_RUN_DIR="${2:-}"
  if [[ -z "${V3_RUN_DIR}" ]]; then
    printf 'Error: %s requires a runDir\n\n' "${V3_VERB}" >&2
    usage >&2
    exit 1
  fi
  if [[ ! -d "${V3_RUN_DIR}" ]]; then
    log_error "No run found at ${V3_RUN_DIR}"
    exit 1
  fi
  load_node_runtime
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" "${V3_VERB}" "${V3_RUN_DIR}" "${@:3}"
  exit $?
fi

# Parse args — env flag arrays are populated in parse order for envParserCli.
QA_PLAN=""
OBJECTS_TO_CREATE=""
REUSE_PLAN_FROM=""
RUN_ID=""
NO_HEADLESS=""
SCENARIO_TIMEOUT="10"
BATCH_SIZE="8"
RESUME_KEY=""
CONTINUE_KEY=""
INVALIDATE_KEY=""
REASON_FILE=""
CAMPAIGN_REPORT_KEY=""
# Names one specific run directory. Only needed when a feature has TWO
# unfinalized runs, where --resume alone cannot say which and refuses.
RUN_ID_OVERRIDE=""
DEBUG_FLAG=""
DRY_RUN=""
OBJECTS_MANIFEST_ONLY=""
SKIP_CONFIRM=""
SCENARIO_FILTER=""
RUN_FLAG_NAMES=()
RECONCILE_PROGRESS=""
ENV_ARGS=()
PROFILE_ARGS=()
PROFILE_REGISTRY=""
PROFILE_NAME=""
PROFILES_LIST=""
PROFILES_DELETE=""
BROWSER_PROXY=""

reject_legacy_flag() {
  local flag="$1"
  local suggestion="$2"
  printf 'Error: %s was removed in the multi-env refactor. Use %s instead.\n\n' "${flag}" "${suggestion}" >&2
  usage >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  if [[ "${1}" == --* ]]; then
    RUN_FLAG_NAMES+=("${1}")
  fi
  case "${1}" in
    --qa-plan)
      shift
      QA_PLAN="${1:-}"
      if [[ -z "${QA_PLAN}" ]]; then
        printf 'Error: --qa-plan requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    # Checked for readability HERE rather than in the init stage. A typo in the
    # path is an operator mistake worth a message now; once the run has started,
    # a missing capture degrades to "the prompt was not recorded" and must never
    # halt a pipeline whose actual job is unrelated.
    --request-file)
      shift
      REQUEST_FILE="${1:-}"
      if [[ -z "${REQUEST_FILE}" ]]; then
        printf 'Error: --request-file requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      if [[ ! -r "${REQUEST_FILE}" ]]; then
        printf 'Error: --request-file %s is not readable\n\n' "${REQUEST_FILE}" >&2
        exit 1
      fi
      export QA_BROWSER_REQUEST_FILE="${REQUEST_FILE}"
      ;;
    --objects-to-create)
      shift
      OBJECTS_TO_CREATE="${1:-}"
      if [[ -z "${OBJECTS_TO_CREATE}" ]]; then
        printf 'Error: --objects-to-create requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --reuse-plan-from)
      shift
      REUSE_PLAN_FROM="${1:-}"
      if [[ -z "${REUSE_PLAN_FROM}" ]]; then
        printf 'Error: --reuse-plan-from requires a runDir\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --env-url)
      reject_legacy_flag "--env-url" "--library-url"
      ;;
    --credentials)
      reject_legacy_flag "--credentials" "--library-user (or QA_LIBRARY_<SLOT>_USER/PASS env vars)"
      ;;
    --library-url|--library-user|--webstation-url|--webstation-user|--bi-url|--bi-user|--shared-user)
      flag="${1}"
      shift
      val="${1:-}"
      if [[ -z "${val}" ]]; then
        printf 'Error: %s requires a value\n\n' "${flag}" >&2
        usage >&2
        exit 1
      fi
      ENV_ARGS+=("${flag}" "${val}")
      ;;
    --run-id)
      shift
      RUN_ID="${1:-}"
      if [[ -z "${RUN_ID}" ]]; then
        printf 'Error: --run-id requires a value\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --no-headless) NO_HEADLESS="true" ;;
    --scenario-timeout)
      shift
      SCENARIO_TIMEOUT="${1:-10}"
      ;;
    --batch-size)
      shift
      BATCH_SIZE="${1:-8}"
      ;;
    --browser-proxy)
      shift
      BROWSER_PROXY="${1:-}"
      if [[ -z "${BROWSER_PROXY}" ]]; then
        printf 'Error: --browser-proxy requires a URL\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --resume)
      shift
      RESUME_KEY="${1:-}"
      if [[ -z "${RESUME_KEY}" ]]; then
        printf 'Error: --resume requires an ISSUE_KEY\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --continue)
      shift
      CONTINUE_KEY="${1:-}"
      if [[ -z "${CONTINUE_KEY}" ]]; then
        printf 'Error: --continue requires an ISSUE_KEY\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --invalidate)
      shift
      INVALIDATE_KEY="${1:-}"
      if [[ -z "${INVALIDATE_KEY}" ]]; then
        printf 'Error: --invalidate requires an ISSUE_KEY\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --reason-file)
      shift
      REASON_FILE="${1:-}"
      if [[ -z "${REASON_FILE}" ]]; then
        printf 'Error: --reason-file requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --campaign-report)
      shift
      CAMPAIGN_REPORT_KEY="${1:-}"
      if [[ -z "${CAMPAIGN_REPORT_KEY}" ]]; then
        printf 'Error: --campaign-report requires an ISSUE_KEY\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --resume-run-id)
      shift
      RUN_ID_OVERRIDE="${1:-}"
      if [[ -z "${RUN_ID_OVERRIDE}" ]]; then
        printf 'Error: --resume-run-id requires a run directory name\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --debug) DEBUG_FLAG="true" ;;
    --dry-run) DRY_RUN="true" ;;
    --objects-manifest-only) OBJECTS_MANIFEST_ONLY=1 ;;
    --skip-confirm) SKIP_CONFIRM="true" ;;
    --reconcile-progress) RECONCILE_PROGRESS="1" ;;
    --scenario)
      shift
      SCENARIO_FILTER="${1:-}"
      if [[ -z "${SCENARIO_FILTER}" ]]; then
        printf 'Error: --scenario requires comma-separated IDs or priority:P0\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --profile-registry)
      shift
      PROFILE_REGISTRY="${1:-}"
      if [[ -z "${PROFILE_REGISTRY}" ]]; then
        printf 'Error: --profile-registry requires a path\n\n' >&2; usage >&2; exit 1
      fi
      ;;
    --profile)
      shift
      PROFILE_NAME="${1:-}"
      if [[ -z "${PROFILE_NAME}" ]]; then
        printf 'Error: --profile requires a name\n\n' >&2; usage >&2; exit 1
      fi
      ;;
    --profile-role|--profile-project|--profile-path|--profile-url-slot|--profile-user-slot|--profile-supporting)
      flag="${1}"
      shift
      val="${1:-}"
      if [[ -z "${val}" ]]; then
        printf 'Error: %s requires name=value\n\n' "${flag}" >&2; usage >&2; exit 1
      fi
      PROFILE_ARGS+=("${flag}" "${val}")
      ;;
    --legacy-plan) export QA_CLARIFICATION_LEGACY=1 ;;
    --profiles-list) PROFILES_LIST="true" ;;
    --profiles-delete)
      shift
      PROFILES_DELETE="${1:-}"
      if [[ -z "${PROFILES_DELETE}" ]]; then
        printf 'Error: --profiles-delete requires a profile name\n\n' >&2; usage >&2; exit 1
      fi
      ;;
    --*)
      printf 'Unknown option: %s\n\n' "${1}" >&2
      usage >&2
      exit 1
      ;;
    *)
      printf 'Unexpected argument: %s\n\n' "${1}" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if [[ -n "${CONTINUE_KEY}" && -n "${RESUME_KEY}" ]]; then
  printf 'Error: --continue cannot be combined with --resume\n\n' >&2
  usage >&2
  exit 1
fi
if [[ -n "${CONTINUE_KEY}" && -n "${QA_PLAN}" ]]; then
  printf 'Error: --continue cannot be combined with --qa-plan\n\n' >&2
  usage >&2
  exit 1
fi
if [[ -n "${CONTINUE_KEY}" && -z "${SCENARIO_FILTER}" ]]; then
  printf 'Error: --continue requires --scenario\n\n' >&2
  usage >&2
  exit 1
fi

# --campaign-report: the feature-level rollup over EVERY run under the key (S5.3). Takes
# the feature root via feature_dir — never latest_run_dir, which for BCIN-9446 resolves to
# the hand-renamed invalidated runs/strategy-test — so no run is resolved, minted or refused
# on the way. Placed ahead of --invalidate so the combination is refused here rather than
# silently stamping a run.
if [[ -n "${CAMPAIGN_REPORT_KEY}" ]]; then
  if [[ -n "${QA_PLAN}" || -n "${RESUME_KEY}" || -n "${CONTINUE_KEY}" || -n "${INVALIDATE_KEY}" ]]; then
    printf 'Error: --campaign-report cannot be combined with --qa-plan, --resume, --continue or --invalidate\n\n' >&2
    usage >&2
    exit 1
  fi
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" campaign-report "$(feature_dir "${CAMPAIGN_REPORT_KEY}")"
  exit $?
fi

if [[ -n "${INVALIDATE_KEY}" ]]; then
  if [[ -n "${QA_PLAN}" || -n "${RESUME_KEY}" || -n "${CONTINUE_KEY}" ]]; then
    printf 'Error: --invalidate cannot be combined with --qa-plan, --resume or --continue\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ -z "${REASON_FILE}" ]]; then
    printf 'Error: --invalidate requires --reason-file\n' >&2
    exit 1
  fi
  if [[ ! -f "${REASON_FILE}" ]]; then
    printf 'Error: --reason-file not found: %s\n' "${REASON_FILE}" >&2
    exit 1
  fi
  if [[ -n "${RUN_ID_OVERRIDE}" ]]; then
    RUN_DIR="$(resolve_run_dir "${INVALIDATE_KEY}" --run-id "${RUN_ID_OVERRIDE}")" || exit $?
  else
    RUN_DIR="$(latest_run_dir "${INVALIDATE_KEY}")" || exit $?
  fi
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" invalidate "${RUN_DIR}" --reason-file "${REASON_FILE}"
  exit $?
fi

# Handle resume mode — env args are still required so we can re-export passwords for subagents.
if [[ -n "${RESUME_KEY}" ]]; then
  RUN_ID="${RESUME_KEY}"
  # Resolves the unique UNFINALIZED run by state, not by directory name. Refuses
  # (exit 3) when there is none, or when two are open and only --resume-run-id
  # can say which — its stderr carries the exact command.
  RUN_DIR="$(resolve_run_dir "${RUN_ID}" --resume ${RUN_ID_OVERRIDE:+--run-id "${RUN_ID_OVERRIDE}"})" || exit $?
  log_info "=== Resuming qa-browser-test: ${RUN_ID} (${RUN_DIR##*/}) ==="
elif [[ -n "${CONTINUE_KEY}" ]]; then
  RUN_ID="${CONTINUE_KEY}"
  if [[ -n "${RUN_ID_OVERRIDE}" ]]; then
    RUN_DIR="$(resolve_run_dir "${RUN_ID}" --run-id "${RUN_ID_OVERRIDE}")" || exit $?
  else
    RUN_DIR="$(latest_run_dir "${RUN_ID}")" || exit $?
  fi
  log_info "=== Continuing qa-browser-test: ${RUN_ID} (${RUN_DIR}) ==="
else
  # Validate required args
  if [[ -z "${QA_PLAN}" ]]; then
    printf 'Error: --qa-plan is required\n\n' >&2
    usage >&2
    exit 1
  fi
  if [[ ! -f "${QA_PLAN}" ]]; then
    log_error "QA plan file not found: ${QA_PLAN}"
    exit 1
  fi

  # Default run ID: Jira key from filename, or parent directory name
  if [[ -z "${RUN_ID}" ]]; then
    _filename_key="$(basename "${QA_PLAN}" | grep -oE '[A-Z]+-[0-9]+' | head -1)" || _filename_key=""
    RUN_ID="${_filename_key:-$(basename "$(dirname "${QA_PLAN}")")}"
  fi
  # WRITE path: mints a NEW run directory. Refuses (exit 3) rather than starting
  # a second run on top of a half-finished one — that silent overwrite is what
  # left six hand-made backup directories on disk.
  RUN_DIR="$(resolve_run_dir "${RUN_ID}")" || exit $?
  log_info "=== qa-browser-test: ${RUN_ID} (${RUN_DIR##*/}) ==="
fi

if [[ -n "${RESUME_KEY}" ]]; then
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" invalidate "${RUN_DIR}" --check || exit $?
fi

# Reconcile progress: replay step-tick + status-summary writes against existing
# scenario_result_*.json files. Also exported so child runStage.mjs calls can
# lift any 'skipped' stages back to 'pending' (see Task 16: shouldRetrySkipped).
if [[ -n "${RECONCILE_PROGRESS}" ]]; then
  export RECONCILE_PROGRESS
  log_info "Reconcile progress: scanning existing scenario_result_*.json"
  if ! node "${SCRIPT_DIR}/lib/progress-tracking/reconcileCli.mjs" "${RUN_DIR}"; then
    printf '[%s] WARN  Reconcile failed (non-fatal)\n' "$(date +"%Y-%m-%dT%H:%M:%S")" >&2
  fi
fi

# Parse env args via envParserCli — writes exports to a temp file we source.
ENV_EXPORTS_FILE="$(mktemp)"
trap 'rm -f "${ENV_EXPORTS_FILE}"' EXIT

if ! node "${SCRIPT_DIR}/lib/environment/envParserCli.mjs" "${ENV_ARGS[@]+"${ENV_ARGS[@]}"}" --write-exports "${ENV_EXPORTS_FILE}"; then
  log_error "Env parse failed — fix the flags above and retry."
  exit 1
fi
# shellcheck disable=SC1090
source "${ENV_EXPORTS_FILE}"
rm -f "${ENV_EXPORTS_FILE}"
trap - EXIT

log_info "Envs parsed: $(printf '%s' "${QA_BROWSER_ENVS_JSON}" | head -c 400)"

if [[ -z "${QA_APP_URL:-}" ]]; then
  QA_APP_URL="$(node -e 'const e=JSON.parse(process.argv[1]); process.stdout.write(Object.values(e.library?.urls||{})[0]||"")' "${QA_BROWSER_ENVS_JSON}")"
  export QA_APP_URL
fi
if [[ -n "${BROWSER_PROXY}" ]]; then
  export QA_BROWSER_PROXY_SERVER="${BROWSER_PROXY}"
fi
export QA_BROWSER_PLAYWRIGHT_CONFIG="${RUN_DIR}/context/playwright.config.json"
if [[ -z "${DRY_RUN}" && -z "${OBJECTS_MANIFEST_ONLY}" ]]; then
  node "${SCRIPT_DIR}/lib/browser-session/prepareBrowserConnectivityCli.mjs" \
    "${RUN_DIR}" "${QA_APP_URL}" "${QA_BROWSER_PROXY_SERVER:-}"
fi

# Env-var fallback for the seed file (flag always wins)
if [[ -z "${OBJECTS_TO_CREATE}" && -n "${QA_BROWSER_OBJECTS_TO_CREATE:-}" ]]; then
  OBJECTS_TO_CREATE="${QA_BROWSER_OBJECTS_TO_CREATE}"
fi

# Validate seed file early so failures surface before run-dir is created
if [[ -n "${OBJECTS_TO_CREATE}" && ! -f "${OBJECTS_TO_CREATE}" ]]; then
  log_error "--objects-to-create path not found: ${OBJECTS_TO_CREATE}"
  exit 1
fi

# Set headless mode
if [[ -n "${NO_HEADLESS}" ]]; then
  export QA_BROWSER_HEADLESS=false
  log_info "Headless mode: disabled"
else
  log_info "Headless mode: enabled (default)"
fi

# Export for child scripts
export RUN_ID
export QA_PLAN
export SCENARIO_TIMEOUT
export BATCH_SIZE
export QA_BROWSER_RUN_FLAGS="${RUN_FLAG_NAMES[*]}"
if [[ -n "${SCENARIO_FILTER}" && -z "${CONTINUE_KEY}" ]]; then
  export SCENARIO_FILTER
  log_info "Scenario filter: ${SCENARIO_FILTER}"
fi
if [[ -n "${DEBUG_FLAG}" ]]; then
  export DEBUG_MODE=true
  log_info "Debug mode: enabled (output: ${RUN_DIR}/debug.md)"
fi
if [[ -n "${SKIP_CONFIRM}" ]]; then
  export QA_BROWSER_SKIP_CONFIRM=true
  log_info "Skip confirm: enabled"
fi

# Stage runner
#
# B1: the captured stage output is persisted to logs/<stage>-r<round>.log.
# Without it, the WARN line the trace writer emits when a trace write is lost —
# and the failure text of a stage that already exited — are printed once and
# dropped, which is precisely the run whose record matters most.
#
# `round` comes from the SAME derivation the trace record uses
# (lib/trace/stageAttempt.mjs, reading events.jsonl), not from a bash counter: a
# log filed under a different number than the attempt it belongs to cannot be
# joined back to it.
#
# `set +e` around the capture is what makes the failing case loggable at all.
# With `set -Eeuo pipefail` on, a non-zero node exit aborts the script AT the
# assignment, so an append written afterwards would only ever run on success.
# The explicit `exit ${rc}` below restores the same exit status the shell would
# have produced. Deliberately NOT `node ... | tee`: this is a command
# SUBSTITUTION, so the pipeline runs in a subshell and pipefail would hand back
# tee's status — a passing stage reported as failed. See the same reasoning,
# measured on bash 3.2.57, in qa-plan-orchestrator's run.sh.
run_stage() {
  local stage_name="$1"; shift
  local out rc round
  round="$(node "${SCRIPT_DIR}/lib/trace/stageAttempt.mjs" "${RUN_DIR}" "${stage_name}" 2>/dev/null || printf '1')"

  set +e
  out=$(node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" "${stage_name}" "${RUN_DIR}" "$@" 2>&1)
  rc=$?
  set -e

  printf '%s\n' "${out}"

  # Append, not truncate, so both halves of a stage split across a spawn land in
  # one round's log. Never allowed to change how the run ends.
  if mkdir -p "${RUN_DIR}/logs" 2>/dev/null; then
    printf '%s\n' "${out}" >> "${RUN_DIR}/logs/${stage_name}-r${round}.log" 2>/dev/null || true
  fi

  if [[ ${rc} -ne 0 ]]; then exit ${rc}; fi
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
}

# Early-exit modes: profile registry list/delete (no run state needed)
if [[ -n "${PROFILES_LIST}" ]]; then
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" profile_collection . --profiles-list \
    ${PROFILE_REGISTRY:+--profile-registry "${PROFILE_REGISTRY}"}
  exit 0
fi
if [[ -n "${PROFILES_DELETE}" ]]; then
  node "${SCRIPT_DIR}/lib/pipeline/runStage.mjs" profile_collection . --profiles-delete "${PROFILES_DELETE}" \
    ${PROFILE_REGISTRY:+--profile-registry "${PROFILE_REGISTRY}"}
  exit 0
fi

if [[ -n "${CONTINUE_KEY}" ]]; then
  log_info "--- Continue ---"
  run_stage continue --scenario-filter "$SCENARIO_FILTER"
fi

log_info "--- Stage 1: Init ---"
run_stage init --qa-plan "${QA_PLAN:-}" ${OBJECTS_TO_CREATE:+--objects-to-create "${OBJECTS_TO_CREATE}"}

log_info "--- Stage 2: Dependency Classification ---"
run_stage dependency_classification

log_info "--- Stage 2.5: Profile Collection ---"
run_stage profile_collection \
  ${PROFILE_REGISTRY:+--profile-registry "${PROFILE_REGISTRY}"} \
  ${PROFILE_NAME:+--profile "${PROFILE_NAME}"} \
  ${PROFILE_ARGS[@]+"${PROFILE_ARGS[@]}"}

log_info "--- Stage 2.7: Test Object Manifest ---"
run_stage test_objects_manifest

if [[ -n "${OBJECTS_MANIFEST_ONLY}" ]]; then
  log_info "=== Test object manifest written: ${RUN_DIR}/test_objects_manifest.md ==="
  exit 0
fi

log_info "--- Stage 3: Test Plan Creation ---"
run_stage test_plan ${REUSE_PLAN_FROM:+--reuse-plan-from "${REUSE_PLAN_FROM}"}

log_info "--- Stage 4: Review ---"
run_stage review

if [[ -n "${DRY_RUN}" ]]; then
  log_info "=== Dry run complete. Test plan recorded under ${RUN_DIR} (see: bash scripts/run.sh --status ${RUN_ID}) ==="
  exit 0
fi

log_info "--- Stage 4.5: User Plan Approval ---"
run_stage user_plan_approval

log_info "--- Stage 5: Object Creation ---"
run_stage object_creation

log_info "--- Stage 6: Test Execution ---"
run_stage execution --scenario-timeout "${SCENARIO_TIMEOUT}"

log_info "--- Stage 7: Knowledge Save ---"
run_stage knowledge_save

log_info "--- Stage 8: Final Report ---"
run_stage final_report

log_info "--- Stage 8.6: Re-verification Report ---"
run_stage repro_report

log_info "--- Stage 8.5: Improvement Suggestions ---"
run_stage suggestion_generation

log_info "--- Stage 9: GitHub Issues ---"
run_stage github_issues

log_info "=== qa-browser-test Complete: ${RUN_ID} ==="
