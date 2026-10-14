#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# #374: --help must not pay for the environment it never uses. Sourcing nvm costs
# ~0.38s (≈100% of a --help invocation) and the helpers below can abort under
# `set -e` when config is unresolvable, so a pure-bash usage heredoc is answered
# here, before any of it. Guarded by tests/bash/run-sh-help-no-nvm.bats.
usage() {
  cat <<'EOF'
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> [--dry-run] [--resume] [--run-id <id>] [--no-xf-audit] [--with-sibling-plans] [--confluence-url <url>] [--no-design] [--figma-url <url>] [--figma-frames-dir <path>] [--feature-type <type>] [--execution-gate-assignments-file <path>] [--reuse-evidence-from <run-id|latest>] [--frozen-evidence-manifest <absolute-path>] [--allow-stale-evidence] [--force-wiki-compile] [--as-of <ISO date>] [--exclude-defects] [--generator <simplified|comprehensive>] [--extra-key <JIRA-KEY>]... [--confirm-collapse <dimension:class>=<accept|reject>]... [--reask-clarification <question_id>[,id...]] [--clarification-workbook <path>]

  ISSUE_KEY              Jira issue key (e.g. BCIN-1234)   required
  --dry-run              Skip the Phase 7 notification (Feishu + Teams)
  --resume               Continue the unique UNFINALIZED run of this feature. Without it a fresh
                         run is minted at output/qa-plan-orchestrator/<KEY>/runs/<run-id>/, so a
                         re-run never overwrites a previous plan. If an unfinalized run already
                         exists, a fresh start is REFUSED and the exact resume command is printed.
  --run-id <id>          Resume a NAMED run. Required only when two runs are unfinalized at once,
                         which makes a bare --resume ambiguous.
  --no-xf-audit          One-shot opt-out of Phase 4.5 (overrides FQPO_XF_AUDIT_ENABLED for this run).
  --with-sibling-plans   Opt in to Confluence sibling-plan discovery. Default is disabled and writes
                         a schema-v3 _fetch.json with outcome "disabled" without resolving network clients.
  --confluence-url <url> The design page for this feature. Sets seed_confluence_url in task.json,
                         which triggers the confluence source-family agent in Phase 1.
                         Phase 0 HALTS (exit 7) when a feature has neither this nor --no-design:
                         without a design doc the plan loses every testable contract it would
                         have cited, and the wiki retrieval degrades to the Jira key alone.
                         The answer is persisted to references/design-map/<KEY>.json and asked
                         ONCE EVER; supplying this later overwrites an earlier --no-design.
  --no-design            Proceed WITHOUT design ingestion. Recorded against your name and date
                         (FQPO_DESIGN_DECIDED_BY, else JIRA_EMAIL/USER). Use it when you know
                         there is no design doc — not merely when you lack the link.
  --figma-url <url>      Seed Figma design URL. Sets seed_figma_url in task.json.
  --figma-frames-dir <path>
                         Use already-captured PNG frames from this directory. The files are
                         copied and hash-bound into the new run; Phase 0.5 skips live Figma.
  --request-file <path>  A file holding the operator's VERBATIM request. Captured into
                         task.raw_user_request_text — the field requestModel.mjs has always mined
                         for the seed Confluence URL, supporting issue keys and research topics,
                         and which nothing previously wrote — and into run.json's operator_request
                         beside its sha256, where the run-trace dashboard reads it. A file rather
                         than an inline argument because a real request is multi-line and full of
                         quotes and URLs. First capture wins: a later, DIFFERENT request is
                         recorded as an amendment and does not re-route a run already in flight.
                         OP-<n> checks in it (lines or bullets under "Operator checks:") are
                         written to context/operator_checks_<KEY>.json; Phase 0 HALTS (exit 15,
                         OPERATOR_CHECKS_WRITE_FAILED) when that file cannot be written.
                         Omitting it is not an error; the run simply records that the prompt was
                         not captured.
  --execution-gate-assignments-file <path>
                         Validate and immutably ingest operator-confirmed owners and typed
                         evidence schemas for api, manual, mobile, or native Workstation gates.
                         The source is read only; phases receive only the run-local canonical copy.
  --reuse-evidence-from <run-id|latest>
                         Carry this feature's jira, confluence and figma evidence forward from a
                         previous run instead of re-fetching it. For the stratified backtest,
                         where re-fetching measures the fetchers rather than the pipeline.
                         GitHub change impact, sibling-plan retrieval and wiki retrieval are
                         ALWAYS re-run: the first moves between runs and feeds the phase-3 risk
                         gate; the other two are what the backtest measures. A family whose
                         source artifacts are incomplete is re-fetched whole. The reuse is
                         stamped into run.json/run_report.json so a cohort can tell a
                         carried-forward run from a full one.
  --frozen-evidence-manifest <absolute-path>
                         Bind this run to a hash-verified frozen evidence manifest. Requires an
                         exact --as-of match and refuses all live/ambient evidence discovery.
  --allow-stale-evidence Accept carried-forward evidence that the live source has changed since.
                         By default each reused family's recorded fetch date is compared against
                         its source's own updated timestamp (Jira fields.updated, Confluence
                         version.when) and any drift is recorded as a failed step naming both
                         dates. It NEVER blocks either way; this flag only silences the alarm,
                         for a backtest cohort that wants the old evidence on purpose.
  --as-of <ISO date>     BACKTEST MODE. Plan the feature as it stood on this date: every member of
                         its Jira tree created after the date is excluded from the key set, from
                         the jira artifact's prose, and from the GitHub change search, and wiki
                         articles mined from those keys are withheld from phase 0 and phase 4.5.
                         Defects filed against a shipped feature are the things the plan was
                         supposed to predict; feeding them to a replay hands it the answer key.
                         Operator-supplied and never inferred — guessing a ship date from
                         fixVersion or a last-merge date silently changes what the backtest
                         measures. Excluded keys are still RECORDED, in
                         context/backtest_cutoff_<KEY>.{json,md}. OFF by default: a normal run
                         must keep seeing defects, which are legitimate evidence about a live
                         feature. Verify a cutoff before spending a run on it:
                           node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs <KEY> --as-of <date>
  --exclude-defects      BACKTEST FALLBACK, for a replay with no known cutoff date: exclude
                         defect-typed tree members instead of post-cutoff ones. Blunter — it
                         misses post-release STORIES and misfires on a feature whose
                         implementation genuinely is keyed to a defect. Prefer --as-of. Also OFF
                         by default.
  --generator <simplified|comprehensive>
                         Plan generator for this run. simplified (default) is Dynamic-template-v5;
                         comprehensive is the Current QPO pipeline. A fresh run stamps CLI if present,
                         else FQPO_GENERATOR, else simplified — except first-entry comprehensive,
                         which needs CLI --generator comprehensive and a non-empty
                         PLAN_QUALITY_ORCHESTRATOR_RECEIPT. Env-only FQPO_GENERATOR=comprehensive
                         is refused. --resume / --refine continue a present stamp; omit is fine;
                         a disagreeing CLI or env is refused. Unstamped --resume in the shared
                         prefix (phase_0 … phase_clarification) infers simplified. Unstamped --resume after
                         the shared prefix refuses; start a new run. Unstamped finalized --refine infers simplified.
  --extra-key <JIRA-KEY> Operator-only. Repeatable and comma-separated. Unions well-formed Jira keys
                         onto task.operator_extra_keys (add-only) so they join the live Phase 1
                         inventory with provenance operator_extra. Membership bypasses --as-of,
                         --exclude-defects, tree membership, and Jira 404. A frozen-bound generate
                         or --refine with a new extra key is refused. No agent may pass this flag.
                         --request-file does not feed this list.
  --allow-provisional-ux Finalize a PROVISIONAL plan when Figma access fails at phase 0.5 (escape hatch).
  --force-wiki-compile   Recompile this feature's wiki article at phase 7 even when the existing
                         one already covers the collected raw content unchanged. Phase 7 skips
                         that compile by default — recompiling identical inputs churns the
                         article and feeds the next run's retrieval its own prior output.
  --feature-type <decl>  The feature DECISION for Phase 2.5 (ADR 0025). Sets FQPO_FEATURE_TYPE.
                         There is no inference: a feature with no answer on disk halts (exit 5;
                         phase 0's other halts: exit 7 design, exit 15 operator checks)
                         and asks once; the answer is persisted to
                         references/parity-map/<KEY>.json and never asked again.
                         Friendly forms:  "parity of <surface>" | "parity-port[: <surface>]"
                                          | "enhancement" | "net-new" | "new feature"
                         Canonical form:  "feature_type=<parity-port|enhancement|net-new>
                                           [legacy_reference=<surface>]
                                           [capability_applicability=required|not-applicable]"
                         capability_applicability decides whether the legacy capability lane
                         runs (required needs a legacy_reference to research). Defaults:
                         parity-port/enhancement -> required; net-new -> not-applicable.
                         Declare capability_applicability=not-applicable to explicitly disprove
                         the need for legacy research on an enhancement.
  --confirm-collapse <dimension:class>=<accept|reject>
                         Answer a spine collapse Phase 2.5 halted on (HALT_COLLAPSE_UNCONFIRMED,
                         exit 8) — a proposal to stop testing one value on the grounds that it
                         behaves identically to another. `accept` means "genuinely equivalent,
                         test only the representative"; `reject` means "keep testing each value
                         separately". Repeatable — one flag per key, so several unconfirmed
                         proposals can be answered in one invocation. The answer is persisted to
                         references/collapse-map/<KEY>.json with your identity and the time
                         (FQPO_COLLAPSE_DECIDED_BY, else JIRA_EMAIL/USER) and is replayed on every
                         later run of this feature — you are asked ONCE per collapse. A
                         cross-surface (Workstation/Webstation/Library/...) claim always halts on
                         first sight, whatever confidence the resolver stated for it.
  --reask-clarification <question_id>[,id...]
                         Re-open named clarification question identities (comma-separated) on
                         --resume. Applied at the next clarification gate after recapture and ingest.
                         Unknown ids are refused.
  --clarification-workbook <path>
                         Optional moved copy of the current outstanding clarification workbook.
                         _Machine!packet_sha256 must match the outstanding round.

Usage: bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> --defer-risk <RISK_ID>
                                                       --reason <text> --approved-by <name>
                                                       --approval-role <role> [--estimated-cost <text>]

  --defer-risk <RISK_ID> Record an approved accepted-risk disposition for a P2/P3 risk that no
                         scenario can cover, writing a deferred_coverage[] entry into the run's
                         coverage ledger. This is an OPERATOR SIGNATURE: --reason, --approved-by
                         and --approval-role are all required, and no agent may supply them.
                         P0/P1 are refused — their direct coverage is mandatory. Touches no phase
                         and consumes no attempt; re-run with --resume afterwards.
                         See context/unsatisfiable_risk_coordinates_<KEY>.json for the per-risk
                         remedy phase 3 emits when it detects an undeclarable coordinate.

Usage: bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY> [--allow-provisional-ux]
                                                       [--feature-type <decl>]
                                                       [--generator <simplified|comprehensive>]
                                                       [--extra-key <JIRA-KEY>]
                                                       [--reask-clarification <question_id>[,id...]]
                                                       [--clarification-workbook <path>]

  --refine <ISSUE_KEY>   Re-enter a published plan: merge new evidence into qa_plan_final.md through the gates (idempotent).
                         A qa_plan_final.md edited outside --refine is refused (PUBLISHED_PLAN_MODIFIED, exit 13).
                         A refined plan whose layer tree fails the gates is refused (PLAN_TREE_INVALID, exit 14).
                         Live simplified re-dispatches Jira then GitHub every invocation (including
                         available / legitimately_empty). A failed look restores previous context/
                         artifacts and halts with no new qa_plan_final.md. Frozen-bound recaptures
                         neither; mixing live GitHub or a new extra key is refused.
  --allow-provisional-ux Proceed past the refine UX-evidence gate when Figma is still unreachable (marker retained).
  --feature-type <decl>  Correct/supply this feature's decision before the refine resolves its spine
                         (same declaration grammar as the phase pipeline — see above).
  --generator <simplified|comprehensive>
                         Same stamp contract as the phase pipeline (see above). --refine continues
                         the run's generator stamp and does not change a present one. An unstamped
                         finalized plan infers simplified.
  --extra-key <JIRA-KEY> Same Operator extra key stamp as the phase pipeline (see above). Add-only
                         union onto the existing stamp; omit keeps every already-stamped key.
  --reask-clarification <question_id>[,id...]
                         Same clarification re-open flag as the phase pipeline. Applied at the
                         Refine clarification gate after recapture and ingest.
  --clarification-workbook <path>
                         Same moved-copy workbook flag as the phase pipeline.

Required env vars: JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN
                   FEISHU_APP_ID, FEISHU_APP_SECRET, FEISHU_CHAT_ID (Phase 7 notification)
Optional env vars: NOTIFY_TEAMS=true + TEAMS_WEBHOOK_URL (opt-in Teams notification)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

# This path is a short-lived CLI input, never a supported inherited channel.
# Clear any parent-shell value before any downstream subprocess; the validated
# CLI branch exports its explicit value only for the snapshot subprocess.
unset FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE
# Short-lived CLI marker, never a supported inherited channel. A leftover
# export from an earlier invocation in the same shell would otherwise look
# like --generator and one-shot-stamp an unstamped in-flight key. Do not
# unset FQPO_GENERATOR — inherited env is a supported default channel.
unset FQPO_GENERATOR_CLI
# Operator extra keys are CLI-only. A leftover export must not stamp; inherited
# FQPO_EXTRA_KEYS is not a default channel.
unset FQPO_EXTRA_KEYS_CLI
unset FQPO_EXTRA_KEYS

is_truthy() {
  case "$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]')" in
    1|true|yes) return 0 ;;
    *) return 1 ;;
  esac
}
# shellcheck source=./lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

source "${SCRIPT_DIR}/../../../lib/bash/nodeRuntime.sh"
load_node_runtime


# --refine is a VERB, mutually exclusive with the phase pipeline below (spec §5).
if [[ "${1:-}" == "--refine" ]]; then
  shift  # drop --refine; scan the rest for the issue key + optional flags (any order)
  REFINE_KEY=""
  EXTRA_KEYS=()
  while [[ $# -gt 0 ]]; do
    case "${1}" in
      --allow-provisional-ux) export FQPO_ALLOW_PROVISIONAL_UX="true" ;;
      # Direct refine takes the SAME declaration channel as the phase pipeline
      # (ADR 0025 / Item 2.3) — a stale or absent decision is correctable here
      # without re-running the whole pipeline.
      --feature-type)
        shift; export FQPO_FEATURE_TYPE="${1:-}"
        if [[ -z "${FQPO_FEATURE_TYPE}" ]]; then printf 'Error: --feature-type requires a value\n\n' >&2; usage >&2; exit 1; fi
        ;;
      --generator)
        shift
        if [[ -z "${1:-}" || "${1}" == --* ]]; then
          printf 'Error: --generator requires a value (simplified or comprehensive)\n\n' >&2
          usage >&2
          exit 1
        fi
        export FQPO_GENERATOR="${1}"
        export FQPO_GENERATOR_CLI=1
        ;;
      --extra-key)
        shift
        if [[ -z "${1:-}" || "${1}" == --* ]]; then
          printf 'Error: --extra-key requires a value (Jira key, repeatable or comma-separated)\n\n' >&2
          usage >&2
          exit 1
        fi
        EXTRA_KEYS+=("${1}")
        ;;
      --reask-clarification)
        shift
        if [[ -z "${1:-}" || "${1}" == --* ]]; then
          printf 'Error: --reask-clarification requires a value (comma-separated question ids)\n\n' >&2
          usage >&2
          exit 1
        fi
        export FQPO_REASK_CLARIFICATION="${1}"
        ;;
      --clarification-workbook)
        shift
        if [[ -z "${1:-}" || "${1}" == --* ]]; then
          printf 'Error: --clarification-workbook requires a path\n\n' >&2
          usage >&2
          exit 1
        fi
        export FQPO_CLARIFICATION_WORKBOOK="${1}"
        ;;
      --*) printf 'Unknown option: %s\n\n' "${1}" >&2; usage >&2; exit 1 ;;
      *) if [[ -z "${REFINE_KEY}" ]]; then REFINE_KEY="${1}"; fi ;;
    esac
    shift
  done
  if [[ -z "${REFINE_KEY}" ]]; then printf 'Error: --refine requires an ISSUE_KEY\n\n' >&2; usage >&2; exit 1; fi
  if [[ ${#EXTRA_KEYS[@]} -gt 0 ]]; then
    export FQPO_EXTRA_KEYS="$(printf '%s\n' "${EXTRA_KEYS[@]}")"
    export FQPO_EXTRA_KEYS_CLI=1
    node "${SCRIPT_DIR}/lib/evidence/operatorExtraKeys.mjs" --validate
  fi
  # --refine operates on a plan that already finalized, so it takes the READ
  # path: the `latest` pointer, never a freshly minted run.
  if [[ -n "${FQPO_RUN_DIR:-}" ]]; then
    REFINE_DIR="${FQPO_RUN_DIR}"
  else
    set +e
    REFINE_DIR="$(latest_run_dir "${REFINE_KEY}")"
    refine_rc=$?
    set -e
    if [[ ${refine_rc} -ne 0 || -z "${REFINE_DIR}" ]]; then
      printf 'Error: no run found for %s to refine.\n' "${REFINE_KEY}" >&2
      exit 1
    fi
  fi
  # Bracket the capture with set +e/-e (mirrors run_phase()'s own convention below):
  # under `set -Eeuo pipefail`, `out=$(cmd); rc=$?` trips errexit on the ASSIGNMENT
  # itself when cmd exits non-zero, so bash never reaches `rc=$?` or the `printf` —
  # HALT_REFINE_PARSE / HALT_UX_PREFLIGHT / REFINE_DISPOSITIONS_INVALID / REFINE_APPLY_*
  # would all exit non-zero with zero output. Always print the captured output first.
  set +e
  out=$(node "${SCRIPT_DIR}/lib/refine.mjs" "${REFINE_KEY}" "${REFINE_DIR}" 2>&1)
  rc=$?
  set -e
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
  exit ${rc}
fi

# --defer-risk is a VERB, like --refine: it edits the parked run's ledger and
# exits, running no phase and consuming no attempt.
if [[ " $* " == *" --defer-risk "* ]]; then
  DEFER_KEY=""
  for arg in "$@"; do
    if [[ "${arg}" != --* && -z "${DEFER_KEY}" ]]; then DEFER_KEY="${arg}"; fi
  done
  if [[ -z "${DEFER_KEY}" ]]; then printf 'Error: --defer-risk requires an ISSUE_KEY\n\n' >&2; usage >&2; exit 1; fi
  if [[ -n "${FQPO_RUN_DIR:-}" ]]; then
    DEFER_DIR="${FQPO_RUN_DIR}"
  else
    set +e
    DEFER_DIR="$(resolve_run_dir "${DEFER_KEY}" --resume)"
    defer_rc=$?
    set -e
    if [[ ${defer_rc} -ne 0 || -z "${DEFER_DIR}" ]]; then
      printf 'Error: no unfinalized run found for %s to defer a risk in.\n' "${DEFER_KEY}" >&2
      exit 1
    fi
  fi
  node "${SCRIPT_DIR}/lib/deferRiskCli.mjs" "${DEFER_KEY}" "${DEFER_DIR}" "$@"
  exit $?
fi

# Parse args
ISSUE_KEY=""
DRY_RUN=""
NO_XF_AUDIT=""
NO_DESIGN=""
REUSE_EVIDENCE_FROM=""
FROZEN_EVIDENCE_MANIFEST=""
AS_OF=""
EXCLUDE_DEFECTS=""
CONFLUENCE_URL=""
FIGMA_URL=""
FIGMA_FRAMES_DIR=""
EXECUTION_GATE_ASSIGNMENTS_FILE=""
EXECUTION_GATE_SNAPSHOT_DIR=""
EXECUTION_GATE_SNAPSHOT_FILE=""
RESUME=""
RUN_ID=""
WITH_SIBLING_PLANS=""
# Repeatable, unlike every other flag above — one call per `<dimension>:<class>`
# answer, accumulated here and newline-joined into FQPO_CONFIRM_COLLAPSE below
# (collapseConfirmations.mjs's env-channel contract). Guard every expansion of
# this array on its length first (`${#CONFIRM_COLLAPSE[@]}` before
# `${CONFIRM_COLLAPSE[@]}`) — an empty array expanded directly under
# `set -Eeuo pipefail` on bash 3.2 (this repo's default macOS bash) raises
# "unbound variable" even though the array was explicitly declared.
CONFIRM_COLLAPSE=()
EXTRA_KEYS=()
ORIGINAL_ARGS=("$@")

while [[ $# -gt 0 ]]; do
  case "${1}" in
    --dry-run) DRY_RUN="true" ;;
    # --resume is LOAD-BEARING since S0. It used to be `--resume) ;;` — parsed
    # and discarded — which is why a re-run was byte-indistinguishable from a
    # resume and silently continued the previous run's record. It now selects
    # the unique unfinalized run; a fresh start over one is refused outright.
    --resume) RESUME="--resume" ;;
    --run-id)
      shift
      RUN_ID="${1:-}"
      if [[ -z "${RUN_ID}" ]]; then printf 'Error: --run-id requires a value\n\n' >&2; usage >&2; exit 1; fi
      ;;
    --no-xf-audit) NO_XF_AUDIT="true" ;;
    --with-sibling-plans) WITH_SIBLING_PLANS="true" ;;
    --no-design) NO_DESIGN="true" ;;
    --reuse-evidence-from)
      shift
      REUSE_EVIDENCE_FROM="${1:-}"
      if [[ -z "${REUSE_EVIDENCE_FROM}" ]]; then
        printf 'Error: --reuse-evidence-from requires a run id (or "latest")\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --frozen-evidence-manifest)
      shift
      FROZEN_EVIDENCE_MANIFEST="${1:-}"
      if [[ -z "${FROZEN_EVIDENCE_MANIFEST}" || "${FROZEN_EVIDENCE_MANIFEST}" == --* ]]; then
        printf 'Error: --frozen-evidence-manifest requires an absolute path\n\n' >&2
        usage >&2
        exit 1
      fi
      if [[ "${FROZEN_EVIDENCE_MANIFEST}" != /* ]]; then
        printf 'Error: --frozen-evidence-manifest requires an absolute path\n\n' >&2
        exit 1
      fi
      if [[ ! -f "${FROZEN_EVIDENCE_MANIFEST}" || ! -r "${FROZEN_EVIDENCE_MANIFEST}" ]]; then
        printf 'Error: --frozen-evidence-manifest %s is not a readable file\n\n' "${FROZEN_EVIDENCE_MANIFEST}" >&2
        exit 1
      fi
      ;;
    # Validated HERE, at the front door. A malformed cutoff must not reach the
    # pipeline: it would either halt mid-run or, far worse, be read as "no
    # cutoff" and produce a contaminated baseline that looks like a clean one.
    --as-of)
      shift
      AS_OF="${1:-}"
      if [[ ! "${AS_OF}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}([T ].*)?$ ]]; then
        printf 'Error: --as-of requires an ISO date (YYYY-MM-DD or a full ISO timestamp), got %s\n\n' "${AS_OF:-<empty>}" >&2
        usage >&2
        exit 1
      fi
      ;;
    --exclude-defects) EXCLUDE_DEFECTS="1" ;;
    --confluence-url)
      shift
      CONFLUENCE_URL="${1:-}"
      if [[ -z "${CONFLUENCE_URL}" ]]; then
        printf 'Error: --confluence-url requires a value\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --figma-url)
      shift
      FIGMA_URL="${1:-}"
      if [[ -z "${FIGMA_URL}" ]]; then
        printf 'Error: --figma-url requires a value\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --figma-frames-dir)
      shift
      FIGMA_FRAMES_DIR="${1:-}"
      if [[ -z "${FIGMA_FRAMES_DIR}" ]]; then
        printf 'Error: --figma-frames-dir requires a directory\n\n' >&2
        usage >&2
        exit 1
      fi
      if [[ ! -d "${FIGMA_FRAMES_DIR}" || ! -r "${FIGMA_FRAMES_DIR}" ]]; then
        printf 'Error: --figma-frames-dir %s is not a readable directory\n\n' "${FIGMA_FRAMES_DIR}" >&2
        exit 1
      fi
      ;;
    # Checked for readability HERE rather than in phase 0. A typo in the path is
    # an operator mistake worth a message now; once the run has started, a
    # missing capture degrades to "the prompt was not recorded" and must never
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
      export FQPO_REQUEST_FILE="${REQUEST_FILE}"
      ;;
    --execution-gate-assignments-file)
      shift
      EXECUTION_GATE_ASSIGNMENTS_FILE="${1:-}"
      if [[ -z "${EXECUTION_GATE_ASSIGNMENTS_FILE}" || "${EXECUTION_GATE_ASSIGNMENTS_FILE}" == --* ]]; then
        printf 'Error: --execution-gate-assignments-file requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      ;;
    --allow-provisional-ux) export FQPO_ALLOW_PROVISIONAL_UX="true" ;;
    --allow-stale-evidence) export FQPO_ALLOW_STALE_EVIDENCE="true" ;;
    --force-wiki-compile) export FQPO_FORCE_WIKI_COMPILE="true" ;;
    --feature-type)
      shift; export FQPO_FEATURE_TYPE="${1:-}"
      if [[ -z "${FQPO_FEATURE_TYPE}" ]]; then printf 'Error: --feature-type requires a value\n\n' >&2; usage >&2; exit 1; fi
      ;;
    --generator)
      shift
      if [[ -z "${1:-}" || "${1}" == --* ]]; then
        printf 'Error: --generator requires a value (simplified or comprehensive)\n\n' >&2
        usage >&2
        exit 1
      fi
      export FQPO_GENERATOR="${1}"
      export FQPO_GENERATOR_CLI=1
      ;;
    --extra-key)
      shift
      if [[ -z "${1:-}" || "${1}" == --* ]]; then
        printf 'Error: --extra-key requires a value (Jira key, repeatable or comma-separated)\n\n' >&2
        usage >&2
        exit 1
      fi
      EXTRA_KEYS+=("${1}")
      ;;
    --confirm-collapse)
      shift
      if [[ -z "${1:-}" ]]; then
        printf 'Error: --confirm-collapse requires a value (<dimension>:<class>=<accept|reject>)\n\n' >&2
        usage >&2
        exit 1
      fi
      CONFIRM_COLLAPSE+=("${1}")
      ;;
    --reask-clarification)
      shift
      if [[ -z "${1:-}" || "${1}" == --* ]]; then
        printf 'Error: --reask-clarification requires a value (comma-separated question ids)\n\n' >&2
        usage >&2
        exit 1
      fi
      export FQPO_REASK_CLARIFICATION="${1}"
      ;;
    --clarification-workbook)
      shift
      if [[ -z "${1:-}" || "${1}" == --* ]]; then
        printf 'Error: --clarification-workbook requires a path\n\n' >&2
        usage >&2
        exit 1
      fi
      export FQPO_CLARIFICATION_WORKBOOK="${1}"
      ;;
    --*)
      printf 'Unknown option: %s\n\n' "${1}" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -z "${ISSUE_KEY}" ]]; then
        ISSUE_KEY="${1}"
      fi
      ;;
  esac
  shift
done

if [[ -z "${ISSUE_KEY}" ]]; then
  printf 'Error: ISSUE_KEY is required\n\n' >&2
  usage >&2
  exit 1
fi

if [[ ${#EXTRA_KEYS[@]} -gt 0 ]]; then
  export FQPO_EXTRA_KEYS="$(printf '%s\n' "${EXTRA_KEYS[@]}")"
  export FQPO_EXTRA_KEYS_CLI=1
  node "${SCRIPT_DIR}/lib/evidence/operatorExtraKeys.mjs" --validate
fi

if [[ -n "${FROZEN_EVIDENCE_MANIFEST}" ]]; then
  if [[ -n "${REUSE_EVIDENCE_FROM}" ]]; then
    printf 'Error: --frozen-evidence-manifest conflicts with --reuse-evidence-from\n' >&2
    exit 1
  fi
  if [[ -n "${CONFLUENCE_URL}" ]]; then
    printf 'Error: --frozen-evidence-manifest conflicts with --confluence-url\n' >&2
    exit 1
  fi
  if [[ -n "${FIGMA_URL}" ]]; then
    printf 'Error: --frozen-evidence-manifest conflicts with --figma-url\n' >&2
    exit 1
  fi
  if [[ -n "${FIGMA_FRAMES_DIR}" ]]; then
    printf 'Error: --frozen-evidence-manifest conflicts with --figma-frames-dir\n' >&2
    exit 1
  fi
  if [[ -n "${WITH_SIBLING_PLANS}" ]]; then
    printf 'Error: --frozen-evidence-manifest conflicts with --with-sibling-plans\n' >&2
    exit 1
  fi
  if is_truthy "${FQPO_ENABLE_SIBLING_PLANS:-}"; then
    printf 'Error: --frozen-evidence-manifest conflicts with inherited FQPO_ENABLE_SIBLING_PLANS\n' >&2
    exit 1
  fi
  if [[ -z "${AS_OF}" ]]; then
    printf 'Error: --frozen-evidence-manifest requires --as-of matching manifest as_of\n' >&2
    exit 1
  fi
fi

if [[ -n "${WITH_SIBLING_PLANS}" ]]; then
  export FQPO_ENABLE_SIBLING_PLANS=1
  export FQPO_SIBLING_PLANS_MODE_SOURCE=cli
elif is_truthy "${FQPO_ENABLE_SIBLING_PLANS:-}"; then
  export FQPO_SIBLING_PLANS_MODE_SOURCE=env
fi
if is_truthy "${FQPO_ENABLE_SIBLING_PLANS:-}" && is_truthy "${FQPO_NO_SIBLING_PLANS:-}"; then
  printf 'Error: --with-sibling-plans/FQPO_ENABLE_SIBLING_PLANS conflicts with deprecated FQPO_NO_SIBLING_PLANS\n' >&2
  exit 1
fi
if is_truthy "${FQPO_NO_SIBLING_PLANS:-}"; then
  printf 'Warning: FQPO_NO_SIBLING_PLANS is deprecated and redundant because sibling retrieval defaults off; remove it and opt in positively when needed.\n' >&2
fi

# Export control flags for child scripts
export RUN_MODE="${DRY_RUN:+dry_run}"
export DRY_RUN_FLAG="${DRY_RUN:+--dry-run}"
export ISSUE_KEY
export FQPO_SEED_CONFLUENCE_URL="${CONFLUENCE_URL:-}"
# Only ever "skipped" or empty — the phase-0 design gate reads it as a declaration,
# never as a dispatch switch.
export FQPO_DESIGN_INGESTION="${NO_DESIGN:+skipped}"
export FQPO_REUSE_EVIDENCE_FROM="${REUSE_EVIDENCE_FROM:-}"
export FQPO_SEED_FIGMA_URL="${FIGMA_URL:-}"
export FQPO_FIGMA_FRAMES_DIR="${FIGMA_FRAMES_DIR:-}"
# The backtest switches. Read ONCE, at the first phase-1 entry, and stamped into
# task.backtest — every later site reads the stamp, so a resume whose shell lost
# these cannot finish a backtest as a normal run.
export FQPO_AS_OF="${AS_OF:-}"
export FQPO_EXCLUDE_DEFECTS="${EXCLUDE_DEFECTS:-}"
if [[ -n "${AS_OF}" || -n "${EXCLUDE_DEFECTS}" ]]; then
  printf 'BACKTEST MODE: as-of=%s exclude-defects=%s — post-cutoff tree members are excluded from evidence. This run is NOT comparable to a normal run.\n' \
    "${AS_OF:-none}" "${EXCLUDE_DEFECTS:-no}"
fi

# Guarded on length BEFORE expanding the array (see the CONFIRM_COLLAPSE
# declaration above) — an unanswered run never exports this at all, which is
# exactly how collapseConfirmations.mjs's readConfirmDeclarations expects an
# absent answer to read (empty, not a single blank line).
if [[ ${#CONFIRM_COLLAPSE[@]} -gt 0 ]]; then
  export FQPO_CONFIRM_COLLAPSE="$(printf '%s\n' "${CONFIRM_COLLAPSE[@]}")"
fi

if [[ -n "${NO_XF_AUDIT:-}" ]]; then
  export FQPO_XF_AUDIT_DISABLED_BY_CLI=true
fi

# Remove only the explicit mktemp-owned snapshot path. The trap covers parse,
# resolver, ingestion, and phase exits; the success path cleans before Phase 0.
cleanup_execution_gate_snapshot() {
  if [[ -n "${EXECUTION_GATE_SNAPSHOT_FILE}" ]]; then
    rm -f -- "${EXECUTION_GATE_SNAPSHOT_FILE}" 2>/dev/null || true
    EXECUTION_GATE_SNAPSHOT_FILE=""
  fi
  if [[ -n "${EXECUTION_GATE_SNAPSHOT_DIR}" ]]; then
    rmdir -- "${EXECUTION_GATE_SNAPSHOT_DIR}" 2>/dev/null || true
    EXECUTION_GATE_SNAPSHOT_DIR=""
  fi
}
trap cleanup_execution_gate_snapshot EXIT

# Freeze validated canonical bytes before a fresh run can be minted. Only this
# short-lived snapshot crosses resolution; the operator source is never read
# again and its absolute path never reaches the run or any phase.
if [[ -n "${EXECUTION_GATE_ASSIGNMENTS_FILE}" ]]; then
  EXECUTION_GATE_SNAPSHOT_DIR="$(mktemp -d "${TMPDIR:-/tmp}/fqpo-execution-gates.XXXXXX")"
  EXECUTION_GATE_SNAPSHOT_FILE="${EXECUTION_GATE_SNAPSHOT_DIR}/validated.snapshot.json"
  export FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE="${EXECUTION_GATE_ASSIGNMENTS_FILE}"
  node "${SCRIPT_DIR}/lib/execution/executionGateAssignmentsInput.mjs" \
    --prepare-snapshot "${EXECUTION_GATE_SNAPSHOT_FILE}"
  unset FQPO_EXECUTION_GATE_ASSIGNMENTS_FILE
fi

# Resolve the run directory ONCE, here, and hand the same path to every phase.
#
# This is the run boundary. Without --resume a fresh run identity is minted
# (new directory, new run_key, new started_at); with --resume the unique
# unfinalized run is reused. Exit 3 from the resolver is a REFUSAL — an
# ambiguous resume, or a fresh start that would fork a half-finished run — and
# its stderr already carries the exact command to use instead, so it is
# propagated verbatim rather than re-worded here.
set +e
RUN_DIR="$(resolve_run_dir "${ISSUE_KEY}" ${RESUME:+--resume} ${RUN_ID:+--run-id "${RUN_ID}"})"
resolve_rc=$?
set -e
if [[ ${resolve_rc} -ne 0 ]]; then
  exit ${resolve_rc}
fi
mkdir -p "${RUN_DIR}"
export FQPO_RUN_DIR="${RUN_DIR}"
if [[ -n "${RESUME}" ]]; then
  node "${SCRIPT_DIR}/lib/frozenEvidence/phaseAdapters.mjs" \
    --resume-bind "${ISSUE_KEY}" "${RUN_DIR}" "${FROZEN_EVIDENCE_MANIFEST}" "${AS_OF:-}"
elif [[ -n "${FROZEN_EVIDENCE_MANIFEST}" ]]; then
  node "${SCRIPT_DIR}/lib/frozenEvidence/phaseAdapters.mjs" \
    --bind "${ISSUE_KEY}" "${RUN_DIR}" "${FROZEN_EVIDENCE_MANIFEST}" "${AS_OF}"
fi
# Front-door stamp: Phase 0 is skipped on --resume, so this must run after
# resolve + frozen bind. Do not export-wipe FQPO_GENERATOR when CLI is omitted.
if [[ -n "${RESUME}" ]]; then
  STAMP_VERB=resume
else
  STAMP_VERB=generate
fi
node "${SCRIPT_DIR}/lib/generator/applyGeneratorStamp.mjs" "${ISSUE_KEY}" "${RUN_DIR}" "${STAMP_VERB}"
node "${SCRIPT_DIR}/lib/evidence/applyOperatorExtraKeys.mjs" "${ISSUE_KEY}" "${RUN_DIR}"
# Phase 0 needs flag names for provenance, but the external assignment source
# path must not cross the ingestion boundary. Keep the flag name and remove its
# following value from the downstream argv snapshot.
RUN_FLAGS_FOR_PHASES=()
SKIP_ASSIGNMENT_SOURCE_VALUE=""
for arg in "${ORIGINAL_ARGS[@]}"; do
  if [[ -n "${SKIP_ASSIGNMENT_SOURCE_VALUE}" ]]; then
    # Preserve argv shape for provenance parsing: without a value placeholder,
    # the next switch becomes this value-bearing flag's apparent value and is
    # swallowed by collectFlags (for example --resume or --dry-run).
    RUN_FLAGS_FOR_PHASES+=("[redacted]")
    SKIP_ASSIGNMENT_SOURCE_VALUE=""
    continue
  fi
  RUN_FLAGS_FOR_PHASES+=("${arg}")
  if [[ "${arg}" == "--execution-gate-assignments-file" ]]; then
    SKIP_ASSIGNMENT_SOURCE_VALUE="true"
  fi
done
export FQPO_RUN_FLAGS="${RUN_FLAGS_FOR_PHASES[*]}"
printf 'RUN_DIR: %s\n' "${RUN_DIR}"

# Publish from the already-validated snapshot, never the operator source. With
# no source flag, the direct path revalidates/reuses an existing canonical pair.
if [[ -n "${EXECUTION_GATE_SNAPSHOT_FILE}" ]]; then
  node "${SCRIPT_DIR}/lib/execution/executionGateAssignmentsInput.mjs" \
    --ingest-snapshot "${ISSUE_KEY}" "${RUN_DIR}" "${EXECUTION_GATE_SNAPSHOT_FILE}"
else
  node "${SCRIPT_DIR}/lib/execution/executionGateAssignmentsInput.mjs" "${ISSUE_KEY}" "${RUN_DIR}"
fi
cleanup_execution_gate_snapshot

if [[ -n "${FIGMA_FRAMES_DIR}" ]]; then
  node "${SCRIPT_DIR}/lib/uxEvidence/ingestLocalFramesCli.mjs" \
    "${ISSUE_KEY}" "${FIGMA_FRAMES_DIR}" "${RUN_DIR}"
  export FQPO_FIGMA_FRAMES_MANIFEST="context/figma_frames_manifest_${ISSUE_KEY}.json"
fi

HOOK="${SCRIPT_DIR}/lib/cost/costTrackerHook.mjs"
LIFECYCLE="${SCRIPT_DIR}/lib/workflowState/phaseLifecycle.mjs"
PHASE_BIN="${FQPO_RUN_PHASE_BIN:-${SCRIPT_DIR}/lib/runPhase.mjs}"

log_info "=== QA Plan Orchestrator: ${ISSUE_KEY} [dry_run=${RUN_MODE:-no}] ==="

run_phase() {
  local phase_name="$1"; shift
  local decision_json action round out phase_status

  decision_json="$(node "${LIFECYCLE}" "${RUN_DIR}" "${phase_name}")"
  action="$(node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(d.action || "open")' "${decision_json}")"
  round="$(node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(String(d.attempt || 1))' "${decision_json}")"

  if [[ "${action}" == "skip" ]]; then
    log_info "Skipping ${phase_name} (already complete)"
    return 0
  fi

  node "${HOOK}" open "${RUN_DIR}" "${phase_name}" "${round}" || true

  set +e
  out="$(node "${PHASE_BIN}" "${phase_name}" "${ISSUE_KEY}" "${RUN_DIR}" "$@" 2>&1)"
  phase_status=$?
  set -e

  printf '%s\n' "${out}"

  # S3: persist the captured phase output to logs/<phase>-r<round>.log. Without
  # this the WARN line the trace writer emits when a trace write is lost, and a
  # halt block from a phase that already exited, are printed once and dropped.
  #
  # Deliberately NOT `node ... | tee`, and the reason is measured, not assumed.
  # `set -Eeuo pipefail` is on and this capture is a command SUBSTITUTION, so the
  # pipeline runs in a SUBSHELL and the assignment itself is a simple command.
  # PIPESTATUS therefore ends up a ONE-element array equal to $?, i.e. the
  # pipefail-selected rightmost non-zero — ${PIPESTATUS[0]} buys nothing over $?.
  # Measured on bash 3.2.57 with `out="$(cmd | tee f)"`:
  #     node=7, tee ok  -> PIPESTATUS=(7)   correct only by luck
  #     node=0, tee err -> PIPESTATUS=(1)   a PASSING phase reported as failed
  #     node=7, tee err -> PIPESTATUS=(1)   tee's code, not the phase's
  # Appending afterwards cannot touch phase_status at all, which is the
  # requirement: trace must never change how a run fails. Append, not truncate,
  # so both halves of a phase split across a spawn land in one round's log.
  if mkdir -p "${RUN_DIR}/logs" 2>/dev/null; then
    printf '%s\n' "${out}" >> "${RUN_DIR}/logs/${phase_name}-r${round}.log" 2>/dev/null || true
  fi

  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi

  if [[ "${phase_status}" -ne 0 ]]; then
    node "${HOOK}" fail "${RUN_DIR}" "${phase_name}" "${round}" "$(printf '%s' "${out}" | head -c 2048)" || true
    return "${phase_status}"
  fi

  if printf '%s\n' "${out}" | grep -q '^PHASE_ALREADY_COMPLETE'; then
    node "${HOOK}" close "${RUN_DIR}" "${phase_name}" "${round}" || true
    return 0
  fi

  node "${HOOK}" close "${RUN_DIR}" "${phase_name}" "${round}" || true
}

log_info "--- Phase 0: Runtime Setup ---"
run_phase phase0

log_info "--- Phase 0.5: UX Evidence Preflight Gate ---"
run_phase phase0_5

log_info "--- Phase 1: Evidence Gathering ---"
run_phase phase1

log_info "--- Phase 2: Artifact Index ---"
run_phase phase2

log_info "--- Phase 2.5: Coverage Spine Resolver ---"
run_phase phase2_5

log_info "--- Phase clarification: Requirements clarification ---"
run_phase phase_clarification

# Sequence branch: read the generator STAMP only — never live env. Same shape as
# the 4c drafting_mode gate below. Unknown/missing stamp → comprehensive (the
# front door already refused unstamped in-flight; do not infer simplified here).
# A failed read must fail the run; do not swallow into the comprehensive arm.
GENERATOR="$(node "${SCRIPT_DIR}/lib/generator/printTaskGeneratorStamp.mjs" "${RUN_DIR}/task.json")"
if [[ "${GENERATOR}" == "simplified" ]]; then
  log_info "--- Phase v5 analyze: Dynamic-template-v5 ---"
  run_phase phase_v5_analyze

  log_info "--- Phase v5 outline: plan outline + outline gate (ADR 0037) ---"
  run_phase phase_v5_outline

  log_info "--- Phase v5 draft: Dynamic-template-v5 ---"
  run_phase phase_v5_draft

  log_info "--- Phase v5 review: Dynamic-template-v5 ---"
  V5_NEXT="$(node "${SCRIPT_DIR}/lib/generator/nextV5Action.mjs" "${RUN_DIR}")"
  if [[ "${V5_NEXT}" == "review" || "${V5_NEXT}" == "refactor" ]]; then
    run_phase phase_v5_review
  fi

  log_info "--- Phase v5 refactor: Dynamic-template-v5 ---"
  V5_NEXT="$(node "${SCRIPT_DIR}/lib/generator/nextV5Action.mjs" "${RUN_DIR}")"
  if [[ "${V5_NEXT}" == "refactor" ]]; then
    run_phase phase_v5_refactor
  fi

  log_info "--- Phase 4.5: XF Audit ---"
  run_phase phase4_5

  log_info "--- Phase 5b: Checkpoint Refactor ---"
  run_phase phase5b

  log_info "--- Phase 7: Finalization ---"
  run_phase phase7 ${DRY_RUN_FLAG:-}
else
  log_info "--- Phase 3: Coverage Mapping ---"
  run_phase phase3

  log_info "--- Phase 4a: Subcategory Draft ---"
  run_phase phase4a

  log_info "--- Phase 4c: Compress (exhaustive draft only) ---"
  # Item 003 fix round 1 (finding 1) + fix round 2 (finding 2): key off the task's STAMPED
  # drafting_mode (set once at phase-4a start, in postValidatePhase3) ONLY — never the live env
  # var. The stamp is written before this gate is ever reached on a post-003 run, so an
  # UNSTAMPED task.json can only be a pre-003 in-flight run resumed mid-pipeline — legacy by
  # definition: dispatching 4c against its legacy 4a draft (with every validator still in
  # legacy mode and no contradiction warning) was the old env-fallback's only reachable live
  # path. Unstamped -> LEGACY (skip 4c), with a loud warning when the env var disagrees,
  # matching the node sites' stamp-wins semantics.
  PHASE4C_DRAFTING_MODE="$(node -e '
    try {
      const task = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      process.stdout.write(task.drafting_mode === "exhaustive" || task.drafting_mode === "legacy" ? task.drafting_mode : "");
    } catch { process.stdout.write(""); }
  ' "${RUN_DIR}/task.json" 2>/dev/null || true)"
  if [[ "${PHASE4C_DRAFTING_MODE}" == "exhaustive" ]]; then
    run_phase phase4c
  elif [[ -z "${PHASE4C_DRAFTING_MODE}" && "${FQPO_EXHAUSTIVE_DRAFT:-}" == "1" ]]; then
    log_info "WARNING: FQPO_EXHAUSTIVE_DRAFT=1 but ${RUN_DIR}/task.json has no drafting_mode stamp (pre-003 in-flight run) — treating this run as LEGACY and skipping phase 4c. Start a fresh run to use the exhaustive pipeline."
  fi

  log_info "--- Phase 4b: Top-Category Draft ---"
  run_phase phase4b

  log_info "--- Phase 4.5: XF Audit ---"
  run_phase phase4_5

  log_info "--- Phase 5a: Review & Refactor ---"
  run_phase phase5a

  log_info "--- Phase 5b: Checkpoint Refactor ---"
  run_phase phase5b

  log_info "--- Phase 6: Quality Refactor ---"
  run_phase phase6

  log_info "--- Phase 7: Finalization ---"
  run_phase phase7 ${DRY_RUN_FLAG:-}
fi

log_info "=== QA Plan Orchestrator Complete: ${ISSUE_KEY} ==="

log_info "--- Cost report & improvement suggestions ---"
node "${HOOK}" aggregate "${RUN_DIR}" --run-id "${ISSUE_KEY}" || true

# suggest emits SPAWN_MANIFEST when the suggester hasn't run yet; relay it so
# the outer orchestrator dispatches the agent and re-invokes run.sh. On the
# second pass suggest finds improvement_suggestions.md and emits
# SUGGESTIONS_READY, letting us proceed to file-issues.
suggest_out=$(node "${HOOK}" suggest "${RUN_DIR}" --run-id "${ISSUE_KEY}" || true)
printf '%s\n' "${suggest_out}"
if printf '%s\n' "${suggest_out}" | grep -q '^SPAWN_MANIFEST:'; then
  exit 0
fi

node "${HOOK}" file-issues "${RUN_DIR}" --run-id "${ISSUE_KEY}" ${DRY_RUN_FLAG:-} || true
