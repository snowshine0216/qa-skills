#!/usr/bin/env bash
# eks-doctor.sh <namespace|alias>
#
# At-a-glance health probe for an MstrEnvironment. Surfaces the two failure
# modes that are easy to miss:
#
#   1. Operator stuck in unrecoverable in-memory cache. Signature:
#        - recurring `NoUpdate ... can not be recovered` events
#        - generation gap (metadata.generation > installed/preChecked)
#        - operator hasn't written status in many minutes
#      Fix: `eks-resume <alias>` (CR-side env-resume-monitoring recovery, no
#      cluster-admin needed); if that is rejected, fall back to a cluster-admin
#      clear-status-then-restart of the mstr-operator pod.
#      See: references/debug.md#operator-stuck-in-unrecoverable-cache
#
#   2. Pod images don't match spec.imageRegistry / spec.imageTags.
#      Signature: spec says JFrog but pods still on mstrcmcdev.azurecr.io.
#      Means a previous JFrog pivot never propagated.
#
#   3. spec.microstrategyVersion ahead of the assets the operator ships.
#      Signature: a missing tags-cmc-<ver>.json / microstrategy-<ver>.tgz, or
#      every service reported NOT_FOUND while the pods are Running.
#      See: references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags
#
#   4. integrity-service CrashLoopBackOff — a Test Center migrator defect that
#      skipped its upgrade DDL, not an image-pin problem.
#      See: references/debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl
#
# Read-only — no mutations. Returns 0 if all signals are green, 1 if any are
# red. Output is colored when stdout is a TTY.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
# Verdict classifiers live in their own file so they can be unit-tested against
# captured .status.errorMessage strings without a cluster. See doctor-checks.sh
# and scripts/test/eks_doctor_test.sh.
source "$SCRIPT_DIR/doctor-checks.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

# --- terminal colors ---------------------------------------------------------
if [[ -t 1 ]]; then
  C_RED='\033[31m'; C_GREEN='\033[32m'; C_YELLOW='\033[33m'
  C_BOLD='\033[1m'; C_DIM='\033[2m'; C_RESET='\033[0m'
else
  C_RED=; C_GREEN=; C_YELLOW=; C_BOLD=; C_DIM=; C_RESET=
fi

ok()    { printf "  ${C_GREEN}OK${C_RESET}    %s\n" "$1"; }
warn()  { printf "  ${C_YELLOW}WARN${C_RESET}  %s\n" "$1"; }
fail()  { printf "  ${C_RED}FAIL${C_RESET}  %s\n" "$1"; }
info()  { printf "  ${C_DIM}info${C_RESET}  %s\n" "$1"; }
hdr()   { printf "\n${C_BOLD}%s${C_RESET}\n" "$1"; }

usage() {
  cat <<EOF
Usage: eks-doctor.sh <namespace|alias>

Read-only health probe. Flags:
  - spec.microstrategyVersion ahead of the operator's shipped charts/tags
  - operator unrecoverable-cache pattern (NoUpdate / can not be recovered)
  - generation gap (operator behind spec)
  - stale operator status writes
  - pod-image / spec.imageRegistry mismatch
  - basic pod health summary
  - Platform Analytics (paconsumer) warehouse migration
  - Test Center integrity-service migrator DDL gap

Examples:
  eks-doctor.sh u6btx
  eks-doctor.sh env-ar1sr7v6ys5jhq96
EOF
  exit 1
}

# --- main --------------------------------------------------------------------
[[ $# -eq 1 && "$1" != "-h" && "$1" != "--help" ]] || usage

NS_INPUT="$1"
NS=$(resolve_ns "$NS_INPUT") || exit 1
KUBECONFIG_PATH="$EKS_DIR/$NS.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "Error: kubeconfig not found: $KUBECONFIG_PATH" >&2; exit 1; }
export KUBECONFIG="$KUBECONFIG_PATH"

# Cache the CR JSON once. --show-managed-fields is required: kubectl strips
# managedFields from -o json by default since v1.28, and we need them to
# detect operator status freshness.
# The CR name is derived, never assumed equal to the namespace — 45 of 76 envs
# name it something else (osk33 -> mci-osk33-dev). See resolve-ns.sh.
CR_NAME=$(resolve_cr_name "$NS") || exit 1
CR_JSON=$(kubectl get mstrenvironment "$CR_NAME" -n "$NS" --show-managed-fields -o json 2>/dev/null) || {
  echo "Error: cannot fetch mstrenvironment/$CR_NAME in $NS" >&2
  exit 1
}

# Helper to extract a jq path with default ""
jq_get() { printf '%s' "$CR_JSON" | jq -r "$1 // \"\""; }

CR_UID=$(jq_get '.metadata.uid')
GEN=$(jq_get '.metadata.generation')
INSTGEN=$(jq_get '.status.installedGeneration')
PRECHECK=$(jq_get '.status.preCheckedGeneration')
CTRL=$(jq_get '.status.controllerState')
ENV_STATUS=$(jq_get '.status.environmentStatus')
ERR_MSG=$(jq_get '.status.errorMessage')
INST_BUILD=$(jq_get '.status.installedBuildNumber')
INST_VER=$(jq_get '.status.installedVersion')
SPEC_BUILD=$(jq_get '.spec.buildNumber')
SPEC_VER=$(jq_get '.spec.microstrategyVersion')
SPEC_REGISTRY=$(jq_get '.spec.imageRegistry')

OVERALL_OK=1

# --- 1. CR header ------------------------------------------------------------
# Show the CR name explicitly when it differs from the namespace, so the header
# matches what you would type in a kubectl command for this env.
if [[ "$CR_NAME" == "$NS" ]]; then
  hdr "MstrEnvironment $NS"
else
  hdr "MstrEnvironment $CR_NAME (namespace $NS)"
fi
info "uid              $CR_UID"
info "spec.version     ${SPEC_VER:-<unset>}"
info "spec.build       ${SPEC_BUILD:-<unset>}"
info "spec.registry    ${SPEC_REGISTRY:-<unset>}"
info "installed.ver    ${INST_VER:-<unset>}"
info "installed.build  ${INST_BUILD:-<unset>}"
info "ctrl/env state   ${CTRL:-?}/${ENV_STATUS:-?}"
[[ -n "$ERR_MSG" ]] && warn "errorMessage:    $ERR_MSG"

# --- 1b. Operator asset availability (spec.microstrategyVersion) -------------
# Deliberately first among the diagnostics: when this is red, it is the root
# cause and most checks below it report derived nonsense. The operator image and
# its mstr-env-config ConfigMap bundle per-version assets that stop at the
# operator's own build, so a CR whose spec.microstrategyVersion is ahead of that
# wedges every upgrade while the pods keep running normally.
hdr "Operator asset availability (spec.microstrategyVersion)"
VERSION_AHEAD=$(classify_version_ahead "$ERR_MSG" "$SPEC_VER")
if [[ -z "$VERSION_AHEAD" ]]; then
  ok "no missing per-version operator asset reported"
else
  VA_KIND="${VERSION_AHEAD%% *}"
  VA_VER="${VERSION_AHEAD#* }"
  case "$VA_KIND" in
    tags)    fail "operator has no /etc/config/tags-cmc-$VA_VER.json — it cannot map ANY service" ;;
    chart)   fail "operator has no helm chart microstrategy-$VA_VER.tgz — the build cannot finalize" ;;
    build)   fail "operator could not load the build for version $VA_VER" ;;
    cascade) fail "every service reports NOT_FOUND for version $VA_VER — the operator mapped none of them" ;;
  esac
  info "  spec.microstrategyVersion=${SPEC_VER:-<unset>} is ahead of what this operator ships."
  info "  The operator bundles per-version assets that stop at its own build:"
  info "    charts  /home/mstr/operator/helm/microstrategy-<ver>.tgz"
  info "    tags    /etc/config/tags-cmc-<ver>.json"
  if [[ "$VA_KIND" == "cascade" ]]; then
    info "  The NOT_FOUND-everything list is the tell. This is a version-label problem,"
    info "  not a service problem — do NOT chase the individual services named above."
    info "  The per-service checks below are suppressed for exactly this reason."
  fi
  info "  Confirm what the operator actually has:"
  info "    kubectl exec deploy/mstr-operator-deployment -n mstr-operator -- ls /home/mstr/operator/helm"
  info "  Fix: roll spec.microstrategyVersion back to the newest version the operator"
  info "  ships (26.08 as of 2026-07-31), which keeps the existing image-tag pins; or"
  info "  have an admin upgrade the operator to a build that knows $VA_VER."
  info "  See: references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags"
  OVERALL_OK=0
fi

# --- 2. Generation gap -------------------------------------------------------
hdr "Generation alignment"
INSTGEN_NUM=${INSTGEN:-0}; PRECHECK_NUM=${PRECHECK:-0}; GEN_NUM=${GEN:-0}
GAP=$(( GEN_NUM - INSTGEN_NUM ))
if [[ "$GAP" -le 0 ]]; then
  ok "metadata.generation ($GEN) caught up with installedGeneration ($INSTGEN)"
elif [[ "$GAP" -le 1 ]]; then
  ok "small gen gap ($GAP) — likely a reconcile in flight (gen=$GEN, instGen=$INSTGEN)"
else
  fail "gen gap = $GAP (gen=$GEN, instGen=$INSTGEN, preChecked=$PRECHECK)"
  info "  operator is many revisions behind. If gap persists > a few minutes, the"
  info "  operator is stuck. Check the next two signals."
  OVERALL_OK=0
fi

# --- 3. Operator status freshness -------------------------------------------
hdr "Operator status freshness"
LAST_STATUS_TIME=$(printf '%s' "$CR_JSON" \
  | jq -r '[.metadata.managedFields[]? | select(.subresource=="status") | select(.manager | test("fabric8|operator"; "i")) | .time] | sort | last // ""')

if [[ -z "$LAST_STATUS_TIME" ]]; then
  warn "no operator status write found (managedFields)"
  OVERALL_OK=0
else
  NOW_EPOCH=$(date -u +%s)
  # macOS-compatible date parsing for ISO 8601
  LAST_EPOCH=$(date -u -j -f "%Y-%m-%dT%H:%M:%SZ" "$LAST_STATUS_TIME" "+%s" 2>/dev/null \
    || date -u -d "$LAST_STATUS_TIME" "+%s" 2>/dev/null \
    || echo 0)
  if [[ "$LAST_EPOCH" -gt 0 ]]; then
    AGE=$(( NOW_EPOCH - LAST_EPOCH ))
    if   [[ "$AGE" -lt 600 ]]; then ok "operator wrote status ${AGE}s ago ($LAST_STATUS_TIME)"
    elif [[ "$AGE" -lt 3600 ]]; then warn "operator status write is $((AGE/60))min old ($LAST_STATUS_TIME)"
    else                             fail "operator status write is $((AGE/3600))h old ($LAST_STATUS_TIME) — operator likely not reconciling"; OVERALL_OK=0
    fi
  else
    info "could not parse last-status time: $LAST_STATUS_TIME"
  fi
fi

# --- 3b. Admission readiness (controllerState gate) -------------------------
# The mstr-env-validate webhook blocks every spec apply whenever
# controllerState != RUNNING. This is independent of the operator's reconcile
# health: an env can have the operator working correctly AND a real service
# disruption (CrashLoopBackOff pods) that puts it in SERVICE_DISRUPTION.
# In that case spec changes (upgrades, image overrides) silently fail at
# `kubectl apply` until controllerState is overridden back to RUNNING.
hdr "Admission webhook readiness"
if [[ "$CTRL" == "RUNNING" && "$ENV_STATUS" == "RUNNING" ]]; then
  ok "controllerState=RUNNING, environmentStatus=RUNNING — webhook will accept spec applies"
else
  warn "ctrl=$CTRL env=$ENV_STATUS — admission webhook will block spec applies until both are RUNNING"
  info "  If the operator is healthy (other checks above are green) but services have real disruption,"
  info "  you can override status to RUNNING to unblock applies. The operator will overwrite it back"
  info "  to the real value on its next reconcile, so apply your spec change immediately after:"
  info ""
  info "    kubectl patch mstrenvironment $CR_NAME -n $NS \\"
  info "      --field-manager=fabric8-kubernetes-client \\"
  info "      --type=merge --subresource status \\"
  info "      --patch '{\"status\":{\"controllerState\":\"RUNNING\",\"environmentStatus\":\"RUNNING\",\"serviceStatuses\":null}}'"
  info ""
  info "  --field-manager=fabric8-kubernetes-client matches the operator's manager so this patch"
  info "  doesn't leave a stale 'kubectl-patch' entry in .metadata.managedFields."
  info "  See: references/debug.md#admission-webhook-blocks-spec-changes"
  OVERALL_OK=0
fi

# --- 4. Unrecoverable-cache pattern (the smoking gun) -----------------------
hdr "Unrecoverable-cache check"
NO_UPDATE_COUNT=0
if [[ -n "$CR_UID" ]]; then
  NO_UPDATE_COUNT=$(kubectl get events -n "$NS" \
      --field-selector "involvedObject.uid=$CR_UID" \
      -o jsonpath='{range .items[*]}{.message}{"\n"}{end}' 2>/dev/null \
      | grep -c "can not be recovered" || true)
fi
if [[ "$NO_UPDATE_COUNT" -gt 0 ]]; then
  fail "$NO_UPDATE_COUNT 'can not be recovered' event(s) in retained event window"
  info "  The mstr-operator pod has cached an unrecoverable verdict for this CR."
  info "  Preferred fix (no cluster-admin needed) — triggers the operator's CR-side"
  info "  recovery via cloud.microstrategy.com/env-resume-monitoring annotation:"
  info "    eks-resume $NS_INPUT"
  info "  Fallback (cluster-admin kubeconfig required, affects all envs):"
  info "    kubectl get deploy -A | grep -i mstr-operator"
  info "    kubectl rollout restart deploy/<mstr-operator-deploy> -n <operator-ns>"
  info "  See: references/debug.md#operator-stuck-in-unrecoverable-cache"
  OVERALL_OK=0
else
  ok "no 'can not be recovered' events"
fi

# --- 5. Pod-image vs spec.imageRegistry mismatch ----------------------------
hdr "Pod images vs spec.imageRegistry"
if [[ -n "$SPEC_REGISTRY" ]]; then
  # Strip path component so we just compare hostname (jfrog... vs mstrcmcdev.azurecr.io)
  SPEC_HOST="${SPEC_REGISTRY%%/*}"
  POD_IMAGES=$(kubectl get pods -n "$NS" \
      -o jsonpath='{range .items[*]}{range .spec.containers[*]}{.image}{"\n"}{end}{end}' 2>/dev/null \
      | grep -v -E '^(docker\.io/istio|registry\.k8s\.io)' || true)
  TOTAL=$(printf '%s\n' "$POD_IMAGES" | grep -cv '^$' || true)
  MATCH=$(printf '%s\n' "$POD_IMAGES" | grep -c "^$SPEC_HOST" || true)
  MISMATCH=$(( TOTAL - MATCH ))

  if [[ "$TOTAL" -eq 0 ]]; then
    info "no application pods found (env may be unprovisioned)"
  elif [[ "$MISMATCH" -eq 0 ]]; then
    ok "all $TOTAL non-istio container images use $SPEC_HOST"
  else
    fail "$MISMATCH/$TOTAL pod containers run from a registry other than $SPEC_HOST"
    info "  Sample mismatched images:"
    printf '%s\n' "$POD_IMAGES" | grep -v "^$SPEC_HOST" | sort -u | head -5 | sed 's/^/    /'
    info "  Likely cause: a previous spec change (JFrog pivot) never rolled out."
    info "  If the unrecoverable-cache check above is also red, restart operator first."
    OVERALL_OK=0
  fi
else
  info "spec.imageRegistry not set — skipping check"
fi

# --- 6. Pod health summary --------------------------------------------------
hdr "Pod health"
NOT_READY=$(kubectl get pods -n "$NS" --no-headers 2>/dev/null \
  | awk '$3 != "Running" && $3 != "Completed" && $3 != "Succeeded" {print $1, $3}' || true)
if [[ -z "$NOT_READY" ]]; then
  ok "all pods Running/Completed"
else
  COUNT=$(printf '%s\n' "$NOT_READY" | grep -cv '^$')
  warn "$COUNT pod(s) not Running/Completed:"
  printf '%s\n' "$NOT_READY" | head -10 | awk '{printf "    %-60s %s\n", $1, $2}'
fi

# --- 6b. Stuck init Jobs (library/mobile bootstrap) --------------------------
# Two known failure flavors share the same downstream symptom (library/mobile
# deployment pod stuck at Init:5/6 on init-job-check):
#
#   A. cp-a hang in persistent-files-processor — NFS RPC stall after an
#      upgrade's recursive fsGroup chown. Owned pods are Running 1/1 (hung).
#      Fix: eks-init-status (waits or deletes hung pod).
#
#   B. change-pv-owner OOMKilled — xargs -P0 chown blows the 256 MiB cgroup
#      limit on a populated library PVC. Owned pods are Init:OOMKilled.
#      Fix: manual stash + marker write (see debug.md). eks-init-status
#      cannot help because there is no cp process to sample.
hdr "Init Jobs (library/mobile bootstrap)"
# kubectl get jobs columns: NAME STATUS COMPLETIONS DURATION AGE
INIT_JOB_STATE=$(kubectl get jobs -n "$NS" --no-headers 2>/dev/null \
  | awk '$1 ~ /-(library|mobile)-init$/{print $1, $2, $3}')
if [[ -z "$INIT_JOB_STATE" ]]; then
  info "no library-init / mobile-init Jobs in namespace"
else
  NOT_DONE=$(printf '%s\n' "$INIT_JOB_STATE" | awk '$2!="Complete"{print $1}')
  if [[ -z "$NOT_DONE" ]]; then
    ok "library-init and mobile-init Jobs are Complete"
  else
    warn "init Job(s) not Complete:"
    printf '%s\n' "$INIT_JOB_STATE" | awk '$2!="Complete"{printf "    %-50s status=%s completions=%s\n", $1, $2, $3}'

    # Differentiate cause by inspecting pods owned by the not-Complete Jobs.
    # OOMKilled in change-pv-owner is a distinct failure mode from cp-a hang.
    OOM_JOBS=""
    for J in $NOT_DONE; do
      OOM_COUNT=$(kubectl get pods -n "$NS" -o json 2>/dev/null \
        | jq -r --arg j "$J" '
            [.items[]
             | select(.metadata.ownerReferences[]? | .name == $j)
             | .status.initContainerStatuses[]?
             | select(.name == "change-pv-owner")
             | select(.state.terminated.reason == "OOMKilled" or .lastState.terminated.reason == "OOMKilled")
            ] | length')
      if [[ "${OOM_COUNT:-0}" -gt 0 ]]; then
        OOM_JOBS="$OOM_JOBS $J"
      fi
    done

    if [[ -n "$OOM_JOBS" ]]; then
      fail "  change-pv-owner OOMKilled on:${OOM_JOBS}"
      info "  Cause: xargs -P0 chown blew the 256 MiB cgroup limit on the library PVC."
      info "  eks-init-status cannot recover this (no cp process to sample)."
      info "  Manual recovery (stash + marker write, ~5 min, reversible):"
      info "    See: references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled"
      OVERALL_OK=0
    else
      info "  Likely cause: bootstrap cp -a hung on slow NFS (post-upgrade fsGroup chown leftover)."
      info "  Run: eks-init-status $NS_INPUT       (throughput, ETA, interactive recovery)"
      info "  See: references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs"
      # Not red — slow progress is normal; eks-init-status decides if intervention is warranted.
    fi
  fi
fi

# --- 6c. Platform Analytics warehouse migration (paconsumer CrashLoop) -------
# A failing PA data migration keeps the paconsumer pod in CrashLoopBackOff,
# which holds the env in SERVICE_DISRUPTION so the operator never finalizes the
# build — an upgrade silently "freezes" (spec.build ahead of installed.build).
# The real SQL error is NOT in the paconsumer container log; it lives in the
# repository Postgres server log on the PVC. Route to the debug.md playbook.
hdr "Platform Analytics warehouse (paconsumer)"
# Fetch the pod list once, distinguishing a kubectl error (state UNKNOWN) from a
# genuinely clean list — so a failed query is never reported as a clean bill of
# health. `… || SVC_LIST_OK=0` keeps the assignment from aborting under set -e.
# Shared with the integrity-service check below.
SVC_PODS=""; SVC_LIST_OK=1
SVC_PODS=$(kubectl get pods -n "$NS" --no-headers 2>/dev/null) || SVC_LIST_OK=0
PAC_CRASH=$(crashing_pod "$SVC_PODS" -paconsumer-)
# The verdict used to be a bare `grep -qiE 'paconsumer'` over errorMessage, which
# matched `paconsumer:NOT_FOUND` inside the version-ahead cascade and reported a
# red FAIL while the pod was 2/2 Running with 0 restarts (u6btx, pq2sm).
case "$(classify_paconsumer "$ERR_MSG" "$PAC_CRASH")" in
  fail)
    fail "paconsumer unhealthy — Platform Analytics warehouse migration is likely aborting"
    [[ -n "$PAC_CRASH" ]] && info "  pod: $PAC_CRASH"
    if [[ -n "$SPEC_BUILD" && -n "$INST_BUILD" && "$SPEC_BUILD" != "$INST_BUILD" ]]; then
      info "  this is freezing the upgrade: spec.build=$SPEC_BUILD vs installed.build=$INST_BUILD"
      info "  (the operator will not finalize the build while paconsumer is ERROR)"
    fi
    info "  The container log only shows the wrapper exit; the real failing SQL STATEMENT"
    info "  is in the repository Postgres log on the PVC (db platform_analytics_wh, psql -U mstr):"
    info "    /pv/<env-id>/repository/log/postgresql-<Day>.log"
    info "  Two causes: (A) stale etl_pa_version marker -> 'column already exists' (INSERT the"
    info "  missing marker into the live table + backup CSV; do NOT drop columns);"
    info "  (B) guardless DROP -> 'relation does not exist' (create an mstr_pa-owned stub table)."
    info "  See: references/debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen"
    OVERALL_OK=0
    ;;
  cascade)
    ok "paconsumer is named NOT_FOUND only by the version-ahead cascade — PA verdict suppressed"
    info "  Every service reads NOT_FOUND because the operator could not load the version's"
    info "  tags file, so this says nothing about the PA warehouse migration. Fix the"
    info "  spec.microstrategyVersion wedge reported at the top, then re-run this check."
    ;;
  nonfatal)
    warn "paconsumer reported $(service_status "$ERR_MSG" paconsumer) — not a migration abort, no PA action needed"
    ;;
  clear)
    if [[ "$SVC_LIST_OK" -eq 0 ]]; then
      warn "could not list pods in $NS (kubectl error) — paconsumer/PA state UNKNOWN, not confirmed clean"
    else
      ok "no paconsumer pod in a crash/error state (migration not deep-checked)"
    fi
    ;;
esac

# --- 6d. Test Center integrity-service (migrator skipped its upgrade DDL) ----
# A product-side defect, older than and independent of the version-ahead wedge.
# Test Center has no Flyway/Liquibase: test-center-service-migrator.jar picks
# upgrade scripts for versions in the range (installed, target], exclusive at
# the start, where installed = max(version) from mstr_test_center.meta. Any DDL
# added to upgrade/<ver>/ after a DB was first stamped <ver> is therefore skipped
# forever, and the service crashes on the first query naming a missing column.
hdr "Test Center integrity-service"
INT_CRASH=$(crashing_pod "$SVC_PODS" -integrity-service-)
case "$(classify_integrity_service "$ERR_MSG" "$INT_CRASH")" in
  fail)
    fail "integrity-service is failing — Test Center migrator skipped its upgrade DDL"
    [[ -n "$INT_CRASH" ]] && info "  pod: $INT_CRASH"
    info "  NOT an image-pin problem: it reproduces on both the m2021 and m2608 tags."
    info "  The head of the pod log looks healthy — the crash is an ApplicationReadyEvent"
    info "  listener failing after Tomcat is already up, so read the TAIL:"
    info "    kubectl logs <integrity-service pod> -n $NS --tail=80"
    info "  A migrator that applied nothing prints 'The upgrade meta files are:' with an"
    info "  empty list, then 'upgrade database from version X to version X'."
    info "  Fix: apply the skipped upgrade/<ver>/ scripts against mstr_test_center_service,"
    info "  then delete the pod. Extract the DDL from the image rather than guessing —"
    info "  the runbook's copy is verified on 54nav only."
    info "  See: references/debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl"
    OVERALL_OK=0
    ;;
  clear)
    if [[ "$SVC_LIST_OK" -eq 0 ]]; then
      warn "could not list pods in $NS (kubectl error) — integrity-service state UNKNOWN, not confirmed clean"
    else
      ok "integrity-service not in a crash/error state"
    fi
    ;;
esac

# --- 7. Operator-owned secret ownership -------------------------------------
hdr "Operator-owned secret ownership"
ENV_ID=$(kubectl get pods -n "$NS" --no-headers 2>/dev/null \
  | awk '/iserver-0/{sub(/-iserver-0$/, "", $1); print $1; exit}' || true)
if [[ -z "$ENV_ID" ]]; then
  info "could not derive env-id from iserver pod — skipping ai-service secret check"
else
  AI_SECRET_NAME="${ENV_ID}-ai-service-config"
  AI_SECRET_JSON=$(kubectl get secret "$AI_SECRET_NAME" -n "$NS" --show-managed-fields -o json 2>/dev/null || true)
  if [[ -z "$AI_SECRET_JSON" ]]; then
    info "$AI_SECRET_NAME not found — skipping ai-service secret check"
  else
    STALE_SECRET_MANAGERS=$(printf '%s' "$AI_SECRET_JSON" \
      | jq -r '[.metadata.managedFields[]? | .manager | select(test("^kubectl-(patch|edit)$"))] | unique | join(", ") // ""')
    if [[ -n "$STALE_SECRET_MANAGERS" ]]; then
      fail "stale kubectl manager(s) on $AI_SECRET_NAME: $STALE_SECRET_MANAGERS"
      info "  This is the usual precursor to FieldManagerConflict / OPERATOR_ERROR on the next operator reconcile."
      info "  Fix: eks-clear-err $NS_INPUT"
      OVERALL_OK=0
    else
      ok "no stale kubectl-patch/edit managers on $AI_SECRET_NAME"
    fi
  fi
fi

# --- verdict ----------------------------------------------------------------
hdr "Verdict"
if [[ "$OVERALL_OK" -eq 1 ]]; then
  printf "  ${C_GREEN}${C_BOLD}HEALTHY${C_RESET}\n"
  exit 0
else
  printf "  ${C_RED}${C_BOLD}STUCK${C_RESET}  one or more red signals above. Fix the highest-priority one first:\n"
  printf "    1. spec.microstrategyVersion ahead → roll the version back to what the operator ships (known-issues.md)\n"
  printf "    2. operator unrecoverable cache    → eks-resume (CR-side); falls back to operator pod restart\n"
  printf "    3. stale operator status writes    → restart operator pod (admin)\n"
  printf "    4. controllerState != RUNNING      → kubectl patch override (see check above) before applies\n"
  printf "    5. stale ai-service secret owner   → eks-clear-err, then re-run the wrapper\n"
  printf "    6. pod-image / registry drift      → fix operator + admission first, then re-run eks-jfrog\n"
  printf "    7. library/mobile init OOMKilled   → manual stash+marker (debug.md change-pv-owner section)\n"
  printf "    8. paconsumer / PA migration       → read warehouse PG log, INSERT etl_pa_version marker (debug.md PA section)\n"
  printf "    9. integrity-service CrashLoop     → apply the skipped Test Center upgrade DDL (debug.md integrity-service section)\n"
  exit 1
fi
