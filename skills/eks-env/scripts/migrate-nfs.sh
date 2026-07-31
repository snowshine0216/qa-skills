#!/usr/bin/env bash
# migrate-nfs.sh <alias|namespace> --to-sc <storage-class> (--backup | --backup-s3 <s3url>) [options]
#
# Recreate an EKS-Anywhere MstrEnvironment on a DIFFERENT NFS storage class,
# keeping current settings (version, JFrog images, build pin, DNS,
# serviceConfigOverrides, volumePermissions), restored from an S3 backup.
#
# Why a full delete+recreate: a PVC's storageClassName is IMMUTABLE, so moving
# the env's data to a different NFS server requires destroying the old PVC and
# letting the operator provision a fresh one on the target class. Old + new
# cannot coexist in one namespace (same CR/PVC/DNS/LB identity), so there is a
# downtime window during the recreate. The S3 backup + a Retain'd old PV are
# the two rollback paths.
#
# Flow (mirrors references/migrate-nfs.md):
#   1. Capture current CR + configOverride + odbc.ini + secrets to an output dir.
#   2. Obtain a verified S3 backup (--backup runs eks-backup-sso; or --backup-s3).
#   3. Flip the old PV to Retain (cluster-admin) so its data survives deletion.
#   4. Confirmation gate, then: delete CR -> delete PVC -> delete leftover
#      MstrEnvironmentRecord ("clean it first").
#   5. Render a clean create manifest (lib/render-recreate-yaml.py) with the new
#      storageClassName + a fresh presigned restore URL; apply it.
#   6. Monitor to RUNNING, then print the post-restore reapply checklist.
#
# Env:
#   EKS_DIR           default /Users/xuyin/Documents/Repository/eks
#   BACKUP_S3_BUCKET  default mci-dev-mstrbak (folder = env_name) for --backup
#   ADMIN_KUBECONFIG  default $HOME/.kube/config   (for the Retain patch on the PV)
#   ADMIN_CONTEXT     default sa-context-Cluster-CTC
#   WAIT_MAX          default 80 (poll iterations, 30s each) for the RUNNING wait
#   MIGRATE_CAPTURE_TIMEOUT_SECONDS
#                     default 30. Wall-clock bound (positive integer, seconds)
#                     on each best-effort state-capture `kubectl exec` in step 1.
#                     Capture only — the destructive migration calls are NOT
#                     bounded by it. A capture that exceeds the bound warns and
#                     skips that artifact; it never aborts the migration.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=resolve-ns.sh
source "$SCRIPT_DIR/resolve-ns.sh"

EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-mci-dev-mstrbak}"
ADMIN_KUBECONFIG="${ADMIN_KUBECONFIG:-$HOME/.kube/config}"
ADMIN_CONTEXT="${ADMIN_CONTEXT:-sa-context-Cluster-CTC}"
WAIT_MAX="${WAIT_MAX:-80}"
MIGRATE_CAPTURE_TIMEOUT_SECONDS="${MIGRATE_CAPTURE_TIMEOUT_SECONDS:-30}"
RENDER_PY="$SCRIPT_DIR/lib/render-recreate-yaml.py"

usage() {
  sed -n '2,40p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 2
}

# ----- arg parsing (pure; no cluster I/O so it is unit-testable) --------------
[[ $# -ge 1 && "$1" != "-h" && "$1" != "--help" ]] || usage
NS_INPUT="$1"; shift

TO_SC=""
BACKUP_S3_URL=""
DO_BACKUP=0
DRY_RUN=0
ASSUME_YES=0
NO_WAIT=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --to-sc)     TO_SC="${2:-}"; shift 2 ;;
    --backup-s3) BACKUP_S3_URL="${2:-}"; shift 2 ;;
    --backup)    DO_BACKUP=1; shift ;;
    --bucket)    BACKUP_S3_BUCKET="${2:-}"; shift 2 ;;
    --dry-run)   DRY_RUN=1; shift ;;
    --no-wait)   NO_WAIT=1; shift ;;
    --yes)       ASSUME_YES=1; shift ;;
    -h|--help)   usage ;;
    *) echo "Error: unknown option '$1'" >&2; usage ;;
  esac
done

[[ -n "$TO_SC" ]] || { echo "Error: --to-sc <storage-class> is required" >&2; usage; }
if [[ "$DO_BACKUP" -eq 1 && -n "$BACKUP_S3_URL" ]]; then
  echo "Error: pass either --backup OR --backup-s3 <url>, not both" >&2; usage
fi
if [[ "$DO_BACKUP" -eq 0 && -z "$BACKUP_S3_URL" ]]; then
  echo "Error: a backup source is required: --backup (run eks-backup-sso) or --backup-s3 <s3url>" >&2
  usage
fi

NS=$(resolve_ns "$NS_INPUT") || exit 1
KUBECONFIG_PATH="$EKS_DIR/$NS.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "Error: kubeconfig not found: $KUBECONFIG_PATH" >&2; exit 1; }

# When sourced (tests), stop here so the pure arg logic above can be exercised
# without running the destructive flow.
[[ "${BASH_SOURCE[0]}" == "${0}" ]] || return 0

log() { printf '\033[1m[%s]\033[0m %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '\033[31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
kc() { kubectl --kubeconfig "$KUBECONFIG_PATH" -n "$NS" "$@"; }
admin_kc() { kubectl --kubeconfig "$ADMIN_KUBECONFIG" --context "$ADMIN_CONTEXT" "$@"; }

# Bound one capture pid. The nap runs in the BACKGROUND and is waited on, never
# in the foreground: a foreground sleep outlives the watchdog when the parent
# terminates it, leaving one stray process per capture call.
capture_watchdog() {  # $1=pid to bound; exits 124 if it had to kill it
  local target="$1" napper=""
  trap 'kill "$napper" 2>/dev/null; exit 0' TERM
  sleep "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" & napper=$!
  wait "$napper" 2>/dev/null || exit 0
  kill -TERM "$target" 2>/dev/null || exit 0
  sleep 1 & napper=$!                       # grace period before SIGKILL
  wait "$napper" 2>/dev/null || exit 0
  kill -KILL "$target" 2>/dev/null || true
  exit 124
}

# Wall-clock-bounded `kubectl exec` for the best-effort state capture in step 1
# ONLY. kubectl is inlined rather than routed through kc(): backgrounding a
# shell function makes $! the subshell's pid, so killing it would orphan the
# real kubectl and the hang would survive. kubectl's --request-timeout is not a
# substitute either — Kubernetes documents it as a bound on a single server
# request, while exec is a streaming connection that can wedge after that
# connection is established.
capture_exec() {
  [[ "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]] \
    || die "MIGRATE_CAPTURE_TIMEOUT_SECONDS must be a positive integer"

  kubectl --kubeconfig "$KUBECONFIG_PATH" -n "$NS" exec "$@" &
  local command_pid=$!
  # The watchdog must not inherit stdout: callers capture this function's stdout
  # (via $(...) or > file), and a watchdog holding that pipe open would stall
  # the reader for the whole timeout even on an instant success.
  capture_watchdog "$command_pid" >/dev/null 2>&1 &
  local watchdog_pid=$!

  wait "$command_pid"
  local command_status=$?
  if kill -TERM "$watchdog_pid" 2>/dev/null; then
    wait "$watchdog_pid" 2>/dev/null || true
    return "$command_status"
  fi
  wait "$watchdog_pid"
  local watchdog_status=$?
  [[ "$watchdog_status" -eq 124 ]] && return 124
  return "$command_status"
}

command -v aws >/dev/null 2>&1 || die "aws CLI not found on PATH"
# Validate here too, not only inside capture_exec: several capture call sites
# run the wrapper in a subshell ($(...) or a pipeline), where die() could only
# kill the subshell. Fail the whole run up front instead.
[[ "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]] \
  || die "MIGRATE_CAPTURE_TIMEOUT_SECONDS must be a positive integer (got '$MIGRATE_CAPTURE_TIMEOUT_SECONDS')"
[[ -f "$RENDER_PY" ]] || die "render helper not found: $RENDER_PY"

OUT_DIR="$EKS_DIR/${NS}-nfs-migrate"
mkdir -p "$OUT_DIR"

# The CR name is derived, never assumed equal to the namespace — 45 of 76 envs
# name it something else (osk33 -> mci-osk33-dev). Resolving once here is enough
# for the whole run: render-recreate-yaml.py preserves metadata.name, so the
# recreated CR comes back under this same name. See resolve-ns.sh.
CR_NAME=$(KUBECONFIG="$KUBECONFIG_PATH" resolve_cr_name "$NS") \
  || die "No MstrEnvironment CR in namespace $NS (or cluster unreachable)"
log "Resolved CR name: $CR_NAME (namespace $NS)"

# ----- 1) capture current state ---------------------------------------------
log "Capturing current CR + config into $OUT_DIR"
kc get mstrenvironment "$CR_NAME" -o json > "$OUT_DIR/cr.current.json" 2>/dev/null \
  || die "Environment $NS (CR $CR_NAME) not found (or cluster unreachable)"
PVC_CLAIM=$(kc get pvc -o name 2>/dev/null | sed 's#persistentvolumeclaim/##' \
  | grep -E -- '-persistent-storage$' | grep -v -- '-worker-node-' | head -1)
[[ -n "$PVC_CLAIM" ]] || die "Could not find the shared -persistent-storage PVC in $NS"
RELEASE="${PVC_CLAIM%-persistent-storage}"
CUR_SC=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.storageClassName}' 2>/dev/null)
PV=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.volumeName}' 2>/dev/null)
DNS=$(kc get mstrenvironment "$CR_NAME" -o jsonpath='{.spec.dnsEntry}' 2>/dev/null)
LB_IP=$(kc get svc "${RELEASE}-istio-ingressgateway" -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null)
log "release=$RELEASE pvc=$PVC_CLAIM pv=$PV currentSC=$CUR_SC dns=$DNS lbIP=${LB_IP:-?}"
[[ "$CUR_SC" != "$TO_SC" ]] || die "Already on storage class $TO_SC — nothing to migrate."

# best-effort capture of out-of-CR config (do not fail the run if absent)
ISERVER_POD=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E -- '-iserver-0$' | head -1)
if [[ -n "$ISERVER_POD" ]]; then
  ISC=$(kc get pod "$ISERVER_POD" -o jsonpath='{.spec.containers[0].name}' 2>/dev/null)
  # odbc.ini's real path is not fixed across envs/builds (e.g. lod74 2026-07-08 used
  # /opt/mstr/ContainerState/iServer/odbc.ini, not .../ContainerState/odbc.ini) —
  # resolve it from the live MSTRSvr process rather than assuming. -x (exact name
  # match) avoids matching this very wrapper's own "pgrep -f MSTRSvr" argv text.
  ODBCINI_PATH=$(capture_exec "$ISERVER_POD" -c "$ISC" -- sh -c \
    'PID=$(pgrep -x MSTRSvr | head -1); tr "\0" "\n" < /proc/$PID/environ | grep "^ODBCINI=" | cut -d= -f2-' \
    2>/dev/null)
  if [[ -n "$ODBCINI_PATH" ]]; then
    if capture_exec "$ISERVER_POD" -c "$ISC" -- cat "$ODBCINI_PATH" > "$OUT_DIR/odbc.ini.current" 2>/dev/null; then
      echo "$ODBCINI_PATH" > "$OUT_DIR/odbc.ini.current.path"
    else
      log "WARN: resolved ODBCINI=$ODBCINI_PATH but could not read it — odbc.ini NOT captured, reapply the warehouse DSN manually after restore"
      rm -f "$OUT_DIR/odbc.ini.current"
    fi
  else
    log "WARN: could not resolve ODBCINI from the running MSTRSvr process — odbc.ini NOT captured, reapply the warehouse DSN manually after restore"
  fi
fi
LIB_POD=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E -- "^${RELEASE}-library-" | grep -v -- '-init-' | head -1)
if [[ -n "$LIB_POD" ]]; then
  LC=$(kc get pod "$LIB_POD" -o jsonpath='{.spec.containers[0].name}' 2>/dev/null)
  capture_exec "$LIB_POD" -c "$LC" -- cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties \
    > "$OUT_DIR/configOverride.properties.current" 2>/dev/null || true
fi

# Web/Library visualization plugins live on the PVC subtrees
#   <REL>/library/webapps/library-wa-default/plugins   (library pod)
#   <REL>/web/webapps/web-wa-default/plugins            (biweb pod)
# each bind-mounted to /usr/local/tomcat/webapps/0/plugins. The mstrbak restore
# does NOT repopulate them onto the new PVC, so a fresh env on the target NFS
# would silently lose every custom/community viz (Sankey, GanttChart, ...).
# Capture them here so they can be re-deployed after RUNNING (see checklist).
mkdir -p "$OUT_DIR/plugins-capture"
capture_plugins() {  # $1=pod  $2=label
  local pod="$1" label="$2" cont tgz
  [[ -n "$pod" ]] || return 0
  cont=$(kc get pod "$pod" -o jsonpath='{.spec.containers[0].name}' 2>/dev/null)
  # only capture when the plugins dir actually has entries
  capture_exec "$pod" -c "$cont" -- sh -c 'ls -A /usr/local/tomcat/webapps/0/plugins 2>/dev/null | head -1' 2>/dev/null | grep -q . || return 0
  tgz="$OUT_DIR/plugins-capture/${label}-webapps0-plugins.tgz"
  if capture_exec "$pod" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > "$tgz" 2>/dev/null \
     && [[ -s "$tgz" ]]; then
    log "Captured $label plugins -> plugins-capture/${label}-webapps0-plugins.tgz ($(wc -c < "$tgz" | tr -d ' ') bytes)"
  else
    log "WARN: could not capture $label plugins (pod $pod)"
  fi
}
BIWEB_POD=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E -- "^${RELEASE}-biweb-" | grep -v -- '-init-' | head -1)
capture_plugins "$LIB_POD" library
capture_plugins "$BIWEB_POD" biweb

for s in jfrog-secret hypernow-certificate-secret image-pull-secret; do
  kc get secret "$s" -o yaml > "$OUT_DIR/secret-$s.yaml" 2>/dev/null || true
done

# ----- 2) obtain a verified S3 backup ---------------------------------------
if [[ "$DO_BACKUP" -eq 1 ]]; then
  log "Running eks-backup-sso to create a fresh backup (this can take minutes)..."
  BK_LOG="$OUT_DIR/backup-sso.log"
  BACKUP_S3_BUCKET="$BACKUP_S3_BUCKET" bash "$SCRIPT_DIR/backup-sso-s3.sh" "$NS" 2>&1 | tee "$BK_LOG"
  BACKUP_S3_URL=$(sed -n 's/.*DONE -> \(s3:\/\/[^ ]*\).*/\1/p' "$BK_LOG" | tail -1)
  [[ -n "$BACKUP_S3_URL" ]] || die "Could not determine backup S3 URL from eks-backup-sso output"
fi
log "Backup object: $BACKUP_S3_URL"
S3_BKT="${BACKUP_S3_URL#s3://}"; S3_KEY="${S3_BKT#*/}"; S3_BKT="${S3_BKT%%/*}"
REMOTE_SIZE=$(aws s3api head-object --bucket "$S3_BKT" --key "$S3_KEY" --query 'ContentLength' --output text 2>/dev/null) \
  || die "Backup object not found in S3: $BACKUP_S3_URL"
log "Backup verified in S3: $REMOTE_SIZE bytes"
PRESIGN=$(aws s3 presign "$BACKUP_S3_URL" --expires-in 604800 2>/dev/null) || die "presign failed"
CODE=$(curl -s -o /dev/null -w '%{http_code}' --range 0-1 "$PRESIGN" 2>/dev/null)
[[ "$CODE" == "206" || "$CODE" == "200" ]] || die "Presigned URL not fetchable (HTTP $CODE)"
log "Presigned restore URL validated (HTTP $CODE)"

# ----- render the recreate manifest (needed for dry-run preview too) ---------
RECREATE_JSON="$OUT_DIR/recreate.${TO_SC}.json"
python3 "$RENDER_PY" --storage-class "$TO_SC" --restore-url "$PRESIGN" \
  < "$OUT_DIR/cr.current.json" > "$RECREATE_JSON" || die "manifest render failed"
log "Rendered recreate manifest -> $RECREATE_JSON"

cat <<PLAN

============================== MIGRATION PLAN ==============================
  env           : $NS  (release $RELEASE)
  DNS           : $DNS  (LB IP $LB_IP — MetalLB will re-pick lowest-free; verify after)
  storage class : $CUR_SC  ->  $TO_SC
  old PV        : $PV  (will be set Retain, then Released; data preserved)
  restore from  : $BACKUP_S3_URL  ($REMOTE_SIZE bytes)
  manifest      : $RECREATE_JSON
  artifacts     : $OUT_DIR
  DOWNTIME      : env is deleted then recreated; $NS_INPUT is OFFLINE during restore
===========================================================================
PLAN

if [[ "$DRY_RUN" -eq 1 ]]; then
  log "--dry-run: stopping before any destructive action."
  exit 0
fi

# ----- 3) protect old data: PV -> Retain ------------------------------------
if [[ -n "$PV" ]]; then
  if admin_kc get pv "$PV" >/dev/null 2>&1; then
    admin_kc patch pv "$PV" -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}' >/dev/null \
      && log "Old PV $PV set to Retain (data preserved on delete)" \
      || log "WARN: could not set PV $PV to Retain (rollback then relies on the S3 backup + SC onDelete policy)"
  else
    log "WARN: cluster-admin ($ADMIN_CONTEXT) cannot see PV $PV; skipping Retain. Rollback relies on the S3 backup."
  fi
fi

# ----- 4) confirmation gate -------------------------------------------------
if [[ "$ASSUME_YES" -ne 1 ]]; then
  printf '\nType the env alias/namespace (%s) to DELETE and recreate it: ' "$NS_INPUT"
  read -r CONFIRM
  [[ "$CONFIRM" == "$NS_INPUT" || "$CONFIRM" == "$NS" ]] || die "Confirmation mismatch; aborted."
fi

# ----- delete CR -> PVC -> leftover record ----------------------------------
log "Deleting MstrEnvironment $NS ..."
kc delete mstrenvironment "$CR_NAME" --wait=false >/dev/null 2>&1 || true
for i in $(seq 1 40); do
  kc get mstrenvironment "$CR_NAME" >/dev/null 2>&1 || break
  sleep 10
done
log "Deleting PVC $PVC_CLAIM (old PV stays Released/Retain) ..."
kc delete pvc "$PVC_CLAIM" --wait=true --timeout=120s >/dev/null 2>&1 || true
# "Environment record already exists, clean it first" — remove the leftover registry CR.
# Addressed by $CR_NAME, NOT $NS: measured 2026-07-31, the record's metadata.name
# equals the MstrEnvironment CR's name on all 78 namespaces holding both, and 57 of
# 89 records are not named after their namespace. Using $NS made both the delete AND
# the guard below look up a name that does not exist — so the guard read "not found"
# as "cleared" and let the run proceed to an apply that the webhook then rejected,
# with the environment already deleted.
if kc get mstrenvironmentrecord "$CR_NAME" >/dev/null 2>&1; then
  log "Clearing leftover MstrEnvironmentRecord $CR_NAME ..."
  for t in 1 2 3 4 5; do
    kc delete mstrenvironmentrecord "$CR_NAME" --wait=true --timeout=60s >/dev/null 2>&1 && break
    sleep 5
  done
fi
kc get mstrenvironmentrecord "$CR_NAME" >/dev/null 2>&1 \
  && die "MstrEnvironmentRecord still present; clear it before applying (see references/migrate-nfs.md)."

# ----- 5) apply recreate ----------------------------------------------------
log "Applying recreate manifest on $TO_SC ..."
kc apply -f "$RECREATE_JSON" || die "apply failed (if 'record already exists', clear the MstrEnvironmentRecord and retry)"
NEW_PVC_SC=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.storageClassName}' 2>/dev/null || true)
log "New PVC storage class: ${NEW_PVC_SC:-<provisioning>}"

# ----- 6) wait for RUNNING --------------------------------------------------
if [[ "$NO_WAIT" -ne 1 ]]; then
  log "Waiting for RUNNING (up to $((WAIT_MAX/2)) min)..."
  for ((i = 1; i <= WAIT_MAX; i++)); do
    es=$(kc get mstrenvironment "$CR_NAME" -o jsonpath='{.status.environmentStatus}' 2>/dev/null)
    [[ "$es" == "RUNNING" ]] && { log "Environment RUNNING"; break; }
    sleep 30
  done
fi
NEW_LB_IP=$(kc get svc "${RELEASE}-istio-ingressgateway" -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null)

if [[ -s "$OUT_DIR/odbc.ini.current" ]]; then
  ODBC_CAPTURE_NOTE="see $OUT_DIR/odbc.ini.current for the DSN content to re-add"
else
  ODBC_CAPTURE_NOTE="NOT CAPTURED this run (see WARN above) — find the DSN some other way (old backup, memory notes) before reapplying"
fi

cat <<DONE

=========================== POST-RESTORE CHECKLIST ========================
 env status : $(kc get mstrenvironment "$CR_NAME" -o jsonpath='{.status.controllerState}/{.status.environmentStatus}' 2>/dev/null)
 new LB IP  : ${NEW_LB_IP:-?}  (was $LB_IP — if different, ask admin to re-point DNS $DNS)

 Reapply the env-specific bits that the backup does NOT restore:
  - MySQL ODBC driver + DSN (if used): copy the driver dir back into
      /opt/mstr/ContainerState/mysql, re-add the warehouse DSN to the new pod's
      REAL odbc.ini path (resolve via ODBCINI in /proc/<MSTRSvr-pid>/environ —
      do NOT assume it's the same path captured in $OUT_DIR/odbc.ini.current.path;
      $ODBC_CAPTURE_NOTE),
      then: bash $SCRIPT_DIR/restore-mysql-odbc.sh $NS_INPUT
  - configOverride.properties: diff regenerated vs
      $OUT_DIR/configOverride.properties.current, reapply custom deltas, then
      kubectl rollout restart deployment/${RELEASE}-library -n $NS
  - Web/Library viz plugins (NOT restored by mstrbak): verify, then re-deploy
      from the capture if missing (untar writes through to the new PVC):
        kubectl exec deploy/${RELEASE}-library -n $NS -- ls /usr/local/tomcat/webapps/0/plugins
        kubectl exec -i deploy/${RELEASE}-library -n $NS -- tar xzf - -C /usr/local/tomcat/webapps/0 \\
          < $OUT_DIR/plugins-capture/library-webapps0-plugins.tgz
        kubectl exec -i deploy/${RELEASE}-biweb   -n $NS -- tar xzf - -C /usr/local/tomcat/webapps/0 \\
          < $OUT_DIR/plugins-capture/biweb-webapps0-plugins.tgz
        kubectl rollout restart deployment/${RELEASE}-library deployment/${RELEASE}-biweb -n $NS
  - NodePorts: bash $SCRIPT_DIR/expose-nodeport.sh $NS_INPUT
  - SAP BW (if enabled): bash $SCRIPT_DIR/restore-sap-bw.sh $NS_INPUT

 VERIFY (login via $DNS, warehouse connectivity, USL health) BEFORE deleting
 the retained old PV:
   kubectl --kubeconfig $ADMIN_KUBECONFIG --context $ADMIN_CONTEXT delete pv $PV
==========================================================================
DONE
log "migrate-nfs done for $NS"
