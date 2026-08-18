#!/usr/bin/env bash
# migrate-from-tanzu.sh — Tanzu TKGS -> EKS Anywhere migration for MstrEnvironment.
#
# Default mode: config-only — just configOverride.properties auto-merge,
# Library rollout restart, and smoke validation.
#
# Full mode: --mode full — config-only steps plus volumeMount audit, EKS
# backup, 22-entry manifest pull/push, web-rename, host-specific diff, and
# biweb rollout.
#
# Usage:
#   migrate-from-tanzu.sh <alias> [--mode config-only|full] [--yes] [--dry-run]

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="$HERE/lib"
DISCOVER="$LIB/migrate-discover.sh"
MERGE="$LIB/migrate-config-merge.py"
PROGRESS="$LIB/migrate-progress.sh"
REPORT="$LIB/migrate-report.sh"
# shellcheck source=lib/migrate-stages.sh
source "$LIB/migrate-stages.sh"

# ---------- arg parsing ----------
ALIAS=""
MODE="config-only"
YES=0
DRY_RUN=0

usage() {
  cat <<'EOF'
migrate-from-tanzu.sh <alias> [options]

Options:
  --mode config-only|full        Migration scope (default: config-only)
  --yes                          Skip y/N prompts (still snapshots EKS-current)
  --dry-run                      Pull + merge to disk; do not push or restart
  -h | --help                    Show this help
EOF
}

while (($#)); do
  case "$1" in
    --mode) MODE="${2:-}"; shift 2;;
    --yes) YES=1; shift;;
    --dry-run) DRY_RUN=1; shift;;
    -h|--help) usage; exit 0;;
    --*) echo "unknown flag: $1" >&2; usage; exit 2;;
    *)
      if [[ -z "$ALIAS" ]]; then ALIAS="$1"; shift
      else echo "unexpected positional arg: $1" >&2; exit 2
      fi;;
  esac
done

[[ -n "$ALIAS" ]] || { usage; exit 2; }
[[ "$ALIAS" =~ ^[a-z0-9]+$ ]] || { echo "error: alias must be lowercase alphanumeric (got: $ALIAS)" >&2; exit 2; }
[[ "$MODE" == "config-only" || "$MODE" == "full" ]] || { echo "invalid --mode: $MODE" >&2; exit 2; }

# ---------- output dir ----------
CODE_ROOT="$(cd "$HERE/../../.." && pwd)"
# shellcheck source=/dev/null
source "${CODE_ROOT}/lib/run-trace/mainRoot.sh"
REPO_ROOT="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${HERE}")}"
RUN_DIR="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/$ALIAS"
mkdir -p "$RUN_DIR/tanzu-source" "$RUN_DIR/eks-current"
LOG="$RUN_DIR/migration.log"
: > "$LOG"
stages_init "$RUN_DIR"

log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

# Initialize all discovery vars to empty (safe for write_header before discovery runs)
TANZU_CTX=""
TANZU_NS=""
EKS_KCFG=""
EKS_NS=""
DNS=""
TANZU_POD=""
TANZU_CTR=""
EKS_ENV_ID=""   # filled in by Phase 1
EKS_POD=""
EKS_CTR=""

write_header() {
  cat > "$RUN_DIR/header.tsv" <<EOF
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id	eks_kubeconfig
$ALIAS	$MODE	$TANZU_CTX	$TANZU_NS	$TANZU_POD	$EKS_NS	$EKS_POD	$DNS	$EKS_ENV_ID	$EKS_KCFG
EOF
}

emit_progress() {
  write_header
  bash "$PROGRESS" "$RUN_DIR" > "$RUN_DIR/progress.md" 2>/dev/null || true
  bash "$REPORT"   "$RUN_DIR" > "$RUN_DIR/migration-report.md" 2>/dev/null || true
  log "wrote $RUN_DIR/progress.md and $RUN_DIR/migration-report.md"
}

# write_phase_fragment <phase_id> <title> <todo_lines> <outcome_lines>
# Writes a rich per-phase markdown fragment to $RUN_DIR/phases/<phase_id>.md and
# re-emits progress.md so operators can tail -f while the migration runs.
write_phase_fragment() {
  local phase_id="$1" title="$2" todo_body="$3" outcome_body="$4"
  mkdir -p "$RUN_DIR/phases"
  {
    echo "### Phase ${phase_id} — ${title}"
    echo
    echo "**What this phase does:**"
    echo
    echo "$todo_body"
    echo
    echo "**Outcome:**"
    echo
    echo "$outcome_body"
    echo
  } > "$RUN_DIR/phases/${phase_id}.md"
  emit_progress
}

fail_run() {
  log "FATAL: $*"
  emit_progress 2>/dev/null || true
  exit 1
}

# Persist coordinates into header.tsv up-front; eks_env_id back-filled after Phase 1.
TANZU_CTX=$(bash "$DISCOVER" config "$ALIAS" tanzu_context) || fail_run "alias not found"
TANZU_NS=$(bash "$DISCOVER" config "$ALIAS" tanzu_namespace)
EKS_KCFG=$(bash "$DISCOVER" config "$ALIAS" eks_kubeconfig)
EKS_KCFG="${EKS_KCFG/#\~/$HOME}"   # expand leading ~ (shell doesn't expand inside $(...))
EKS_NS=$(bash "$DISCOVER" config "$ALIAS" eks_namespace)
DNS=$(bash "$DISCOVER" config "$ALIAS" dns)
TANZU_POD=$(bash "$DISCOVER" tanzu_iserver_pod "$ALIAS")
TANZU_CTR=$(bash "$DISCOVER" tanzu_iserver_container "$ALIAS")
write_header

# ---------- Phase 0 — auth & cluster sanity ----------
phase_0_auth() {
  read iso ms <<< "$(begin_stage 0 auth)"
  log "=== Phase 0 — auth & cluster sanity ==="
  if ! kubectl --context "$TANZU_CTX" get ns >/dev/null 2>&1; then
    end_stage 0 auth "$iso" "$ms" fail "tanzu context $TANZU_CTX not reachable"
    fail_run "tanzu context $TANZU_CTX not reachable — run 'login_auto' first?"
  fi
  local cluster
  # Use config view --minify for the URL check (cluster-info may output a blank
  # first line when the service account lacks kube-system list-services RBAC).
  cluster=$(kubectl --kubeconfig "$EKS_KCFG" config view --minify -o jsonpath='{.clusters[0].cluster.server}' 2>&1 || true)
  if [[ "$cluster" != *"10.16.34.50:6443"* ]]; then
    end_stage 0 auth "$iso" "$ms" fail "EKS control plane not 10.16.34.50:6443: $cluster"
    fail_run "EKS kubeconfig not pointing at 10.16.34.50:6443 — fix context"
  fi
  end_stage 0 auth "$iso" "$ms" pass "tanzu reachable; EKS control plane verified"
  write_phase_fragment 0 "auth & cluster sanity" \
    $'- Verify Tanzu context is reachable\n- Verify EKS control plane responds at 10.16.34.50:6443' \
    "✅ Tanzu context: \`${TANZU_CTX}\` — reachable  \nEKS control plane: \`${cluster}\`"
}

# ---------- Phase 1 — discovery ----------
phase_1_discovery() {
  read iso ms <<< "$(begin_stage 1 discovery)"
  log "=== Phase 1 — discovery ==="
  if ! EKS_ENV_ID=$(bash "$DISCOVER" eks_env_id "$ALIAS" 2>>"$LOG"); then
    end_stage 1 discovery "$iso" "$ms" fail "could not derive EKS env-id"
    fail_run "Phase 1 failed — see $LOG"
  fi
  EKS_POD="${EKS_ENV_ID}-iserver-0"
  EKS_CTR="${EKS_ENV_ID}-iserver"
  log "tanzu iserver: $TANZU_POD / container $TANZU_CTR"
  log "eks   iserver: $EKS_POD / container $EKS_CTR"
  end_stage 1 discovery "$iso" "$ms" pass "eks_env_id=$EKS_ENV_ID; library_deployment=${EKS_ENV_ID}-library"
  write_header   # back-fill eks_iserver_pod + eks_env_id
  write_phase_fragment 1 "discovery" \
    $'- Derive EKS env-id from namespace\n- Resolve iServer pod + container names for both clusters' \
    "✅ EKS env-id: \`${EKS_ENV_ID}\`  \nTanzu iServer: \`${TANZU_POD}\` / \`${TANZU_CTR}\`  \nEKS iServer: \`${EKS_POD}\` / \`${EKS_CTR}\`  \nLibrary deployment: \`${EKS_ENV_ID}-library\`"
}

TANZU_CONFIG_PATH="/opt/mstr/ContainerState/library/config/configOverride.properties"
EKS_CONFIG_PATH="/opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties"

tanzu_exec() { kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$TANZU_POD" -c "$TANZU_CTR" -- "$@"; }
eks_exec()   { kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec    "$EKS_POD"   -c "$EKS_CTR"   -- "$@"; }

# ---------- Phase 2 — pull tanzu source ----------
phase_2_pull_tanzu() {
  read iso ms <<< "$(begin_stage 2 pull-tanzu)"
  log "=== Phase 2 — pull tanzu configOverride.properties ==="
  if ! tanzu_exec cat "$TANZU_CONFIG_PATH" > "$RUN_DIR/tanzu-source/configOverride.properties" 2>>"$LOG"; then
    end_stage 2 pull-tanzu "$iso" "$ms" fail "tanzu cat failed"
    fail_run "could not pull tanzu configOverride"
  fi
  local sz
  sz=$(wc -c < "$RUN_DIR/tanzu-source/configOverride.properties")
  end_stage 2 pull-tanzu "$iso" "$ms" pass "configOverride.properties pulled (${sz} B)"
  write_phase_fragment 2 "pull tanzu source" \
    $'- Pull configOverride.properties from Tanzu iServer pod\n- Persist to tanzu-source/ for diff and merge' \
    "✅ Pulled \`${TANZU_CONFIG_PATH}\` from Tanzu pod \`${TANZU_POD}\`  \nSize: ${sz} B  \nSaved to: \`tanzu-source/configOverride.properties\`"
}

# ---------- Phase 3 — snapshot EKS-current ----------
phase_3_snapshot_eks() {
  read iso ms <<< "$(begin_stage 3 snapshot-eks)"
  log "=== Phase 3 — snapshot EKS-current configOverride.properties ==="
  if ! eks_exec cat "$EKS_CONFIG_PATH" > "$RUN_DIR/eks-current/configOverride.properties" 2>>"$LOG"; then
    end_stage 3 snapshot-eks "$iso" "$ms" fail "eks cat failed"
    fail_run "could not snapshot EKS configOverride"
  fi
  base64 < "$RUN_DIR/eks-current/configOverride.properties" > "$RUN_DIR/eks-current/configOverride.properties.b64"
  local sz
  sz=$(wc -c < "$RUN_DIR/eks-current/configOverride.properties")
  end_stage 3 snapshot-eks "$iso" "$ms" pass "snapshot saved (${sz} B); rollback ready"
  write_phase_fragment 3 "snapshot EKS-current" \
    $'- Snapshot the current EKS configOverride.properties\n- Base64-encode it as a rollback artefact' \
    "✅ Snapshot saved: \`eks-current/configOverride.properties\` (${sz} B)  \nRollback artefact: \`eks-current/configOverride.properties.b64\`"
}

# ---------- Phase 4 — auto-merge ----------
phase_4_merge() {
  read iso ms <<< "$(begin_stage 4 merge)"
  log "=== Phase 4 — auto-merge ==="
  local merged="$RUN_DIR/configOverride.properties.merged"
  local summary
  if ! summary=$(python3 "$MERGE" \
       --tanzu-source "$RUN_DIR/tanzu-source/configOverride.properties" \
       --eks-current "$RUN_DIR/eks-current/configOverride.properties" \
       --alias "$ALIAS" \
       --eks-env-id "$EKS_ENV_ID" \
       --out "$merged" 2>>"$LOG"); then
    end_stage 4 merge "$iso" "$ms" fail "merge script exited non-zero"
    fail_run "merge failed — see $LOG"
  fi
  echo "$summary" | tee -a "$LOG"

  local subs secrets behavior
  subs=$(echo "$summary" | sed -n 's/^substitutions: //p')
  secrets=$(echo "$summary" | sed -n 's/^secrets_preserved: //p')
  behavior=$(echo "$summary" | sed -n 's/^behavior_changes: //p')

  # Persist merge summary fields so migrate-report.sh can access them without re-parsing migration.log
  printf "substitutions\t%s\nsecrets_preserved\t%s\nbehavior_changes\t%s\n" \
    "$subs" "$secrets" "$behavior" > "$RUN_DIR/merge-summary.tsv"

  diff -u "$RUN_DIR/eks-current/configOverride.properties" "$merged" > "$RUN_DIR/eks-current/diff.txt" 2>/dev/null || true
  log "Unified diff written → $RUN_DIR/eks-current/diff.txt"

  if [[ $DRY_RUN -eq 1 ]]; then
    end_stage 4 merge "$iso" "$ms" pass "DRY RUN — merged file written, no push"
    write_phase_fragment 4 "auto-merge" \
      $'- Auto-merge Tanzu configOverride into EKS configOverride\n- Substitute host-specific values (iserver hostname, cookie settings)\n- Preserve EKS-specific secrets' \
      "⏸ DRY RUN — merged file written to \`configOverride.properties.merged\`  \nSubstitutions: ${subs}  \nSecrets preserved: ${secrets}  \nBehavior changes: ${behavior}  \nDiff: \`eks-current/diff.txt\`"
    return
  fi

  if [[ $YES -eq 0 ]]; then
    read -r -p "Apply merged config to EKS Library? [y/N] " ans
    if [[ "$ans" != "y" && "$ans" != "Y" ]]; then
      end_stage 4 merge "$iso" "$ms" skipped "operator declined apply"
      fail_run "operator aborted at Phase 4"
    fi
    local approved="y"
  else
    local approved="auto (--yes)"
  fi

  end_stage 4 merge "$iso" "$ms" pass "subs=$subs; preserved=$secrets; behavior_changes=[$behavior]; approved=$approved"
  write_phase_fragment 4 "auto-merge" \
    $'- Auto-merge Tanzu configOverride into EKS configOverride\n- Substitute host-specific values (iserver hostname, cookie settings)\n- Preserve EKS-specific secrets' \
    "✅ Merge complete  \nSubstitutions: ${subs}  \nSecrets preserved: ${secrets}  \nBehavior changes: ${behavior}  \nApproval: ${approved}  \nDiff: \`eks-current/diff.txt\`"
}

# ---------- Phase 5 — push merged file + rollout restart ----------
phase_5_push_rollout() {
  read iso ms <<< "$(begin_stage 5 push-rollout)"
  log "=== Phase 5 — push merged configOverride + rollout Library ==="
  local merged="$RUN_DIR/configOverride.properties.merged"
  local sz
  sz=$(wc -c < "$merged" | tr -d ' ')

  # Push via base64-pipe (handles binary-safe encoding through kubectl exec)
  if ! base64 < "$merged" | kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
       sh -c "base64 -d > '$EKS_CONFIG_PATH'" 2>>"$LOG"; then
    end_stage 5 push-rollout "$iso" "$ms" fail "push failed (base64 stdin)"
    fail_run "push failed — see $LOG"
  fi

  # Verify on-pod size matches what we sent
  local on_pod
  on_pod=$(eks_exec sh -c "wc -c < '$EKS_CONFIG_PATH'" 2>>"$LOG" | tr -d ' ' || echo "?")
  if [[ "$on_pod" != "$sz" ]]; then
    end_stage 5 push-rollout "$iso" "$ms" fail "post-push size mismatch (sent=$sz, on-pod=$on_pod)"
    fail_run "size mismatch after push — manual restore from eks-current/ may be needed"
  fi

  log "Triggering rollout restart deployment/${EKS_ENV_ID}-library"
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout restart "deployment/${EKS_ENV_ID}-library" >>"$LOG" 2>&1; then
    end_stage 5 push-rollout "$iso" "$ms" fail "rollout restart command failed"
    fail_run "rollout restart failed"
  fi
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout status "deployment/${EKS_ENV_ID}-library" --timeout=5m >>"$LOG" 2>&1; then
    end_stage 5 push-rollout "$iso" "$ms" fail "rollout did not reach Ready within 5m"
    fail_run "rollout status timed out"
  fi

  local restarted_at
  restarted_at=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get "deployment/${EKS_ENV_ID}-library" \
    -o 'jsonpath={.spec.template.metadata.annotations.kubectl\.kubernetes\.io/restartedAt}' 2>>"$LOG" || true)
  if [[ -z "$restarted_at" ]]; then
    end_stage 5 push-rollout "$iso" "$ms" fail "library deployment has no restartedAt annotation — rollout restart was a no-op"
    fail_run "library deployment has no restartedAt annotation — rollout restart was a no-op"
  fi

  end_stage 5 push-rollout "$iso" "$ms" pass "pushed (${sz} B verified on-pod); rollout completed; restartedAt=$restarted_at"
  write_phase_fragment 5 "push + rollout Library" \
    $'- Push merged configOverride.properties to EKS via base64 pipe\n- Verify on-pod byte count\n- Trigger library deployment rollout restart\n- Verify restartedAt annotation was updated' \
    "✅ Pushed ${sz} B (verified on-pod)  \nLibrary rollout complete  \nrestartedAt: ${restarted_at}"
}

# ---------- Phase 6 — smoke validation ----------
phase_6_smoke() {
  read iso ms <<< "$(begin_stage 6 smoke)"
  log "=== Phase 6 — smoke validation ==="
  local fails=0 results=()

  # 1. DNS
  local dns_ip
  dns_ip=$(getent hosts "$DNS" 2>/dev/null | awk '{print $1; exit}')
  [[ -z "$dns_ip" ]] && dns_ip=$(dscacheutil -q host -a name "$DNS" 2>/dev/null | awk '/ip_address/ {print $2; exit}')
  if [[ "$dns_ip" =~ ^10\.16\.34\.(11|12|13|14|15)$ ]]; then
    results+=("DNS → $dns_ip ✅")
  else
    results+=("DNS → ${dns_ip:-unresolved} ❌"); fails=$((fails+1))
  fi

  # 2. GET /MicroStrategyLibrary/
  local lib_code
  lib_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategyLibrary/" -k --max-time 10 -L || echo "000")
  [[ "$lib_code" == "200" || "$lib_code" == "303" ]] \
      && results+=("GET /MicroStrategyLibrary/ → $lib_code ✅") \
      || { results+=("GET /MicroStrategyLibrary/ → $lib_code ❌"); fails=$((fails+1)); }

  # 3. GET /MicroStrategyLibrary/api/sessions  (expect 401)
  local api_code
  api_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategyLibrary/api/sessions" -k --max-time 10 || echo "000")
  [[ "$api_code" == "401" ]] \
      && results+=("GET /api/sessions → 401 ✅") \
      || { results+=("GET /api/sessions → $api_code ❌"); fails=$((fails+1)); }

  # 4. On-pod file + sentinel keys
  local on_pod_size sentinels=("iserver.default.hostname=${EKS_ENV_ID}-iserver-0" "auth.modes.available=" "cookie.att.sameSite=NONE")
  on_pod_size=$(eks_exec sh -c "wc -c < '$EKS_CONFIG_PATH'" 2>>"$LOG" | tr -d ' ' || echo "0")
  local missing=""
  for k in "${sentinels[@]}"; do
    eks_exec grep -qF "$k" "$EKS_CONFIG_PATH" 2>>"$LOG" || missing="$missing $k"
  done
  if [[ -z "$missing" && "$on_pod_size" -gt 100 ]]; then
    results+=("on-pod size $on_pod_size B + sentinel keys present ✅")
  else
    results+=("on-pod check FAIL (missing:$missing, size=$on_pod_size) ❌"); fails=$((fails+1))
  fi

  # 5. Library log scan
  local lib_pod
  lib_pod=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pods -o name 2>>"$LOG" \
            | sed 's|^pod/||' | grep -E "^${EKS_ENV_ID}-library-" | head -1)
  if [[ -n "$lib_pod" ]]; then
    if kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" logs --tail=50 "$lib_pod" 2>>"$LOG" \
         | grep -E -i 'error|exception|fatal' > "$RUN_DIR/library-errors.txt"; then
      results+=("Library log scan ❌ (see library-errors.txt)"); fails=$((fails+1))
    else
      results+=("Library log scan ✅ (no errors in last 50 lines)")
      rm -f "$RUN_DIR/library-errors.txt"
    fi
  else
    results+=("Library log scan ❌ (no pod found)"); fails=$((fails+1))
  fi

  # 6. Set-Cookie SameSite=None
  if curl -s -I "https://${DNS}/MicroStrategyLibrary/" -k --max-time 10 -L 2>>"$LOG" \
       | grep -i 'Set-Cookie' | grep -qi 'SameSite=None'; then
    results+=("Set-Cookie SameSite=None ✅")
  else
    results+=("Set-Cookie SameSite=None ❌"); fails=$((fails+1))
  fi

  if [[ "$MODE" == "full" ]]; then
    local web_code
    web_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategy/" -k --max-time 10 -L || echo "000")
    [[ "$web_code" == "403" ]] \
      && results+=("GET /MicroStrategy/ → 403 ✅") \
      || { results+=("GET /MicroStrategy/ → $web_code ❌"); fails=$((fails+1)); }

    local biweb_pod
    biweb_pod=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pods -o name 2>>"$LOG" \
                | sed 's|^pod/||' | grep -E "^${EKS_ENV_ID}-biweb-" | head -1)
    if [[ -n "$biweb_pod" ]]; then
      if kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" logs --tail=50 "$biweb_pod" 2>>"$LOG" \
           | grep -E -i 'error|exception|fatal' > "$RUN_DIR/biweb-errors.txt"; then
        results+=("biweb log scan ❌"); fails=$((fails+1))
      else
        results+=("biweb log scan ✅")
        rm -f "$RUN_DIR/biweb-errors.txt"
      fi
    else
      results+=("biweb log scan ❌ (pod not found)"); fails=$((fails+1))
    fi
  fi

  printf '%s\n' "${results[@]}" > "$RUN_DIR/smoke.txt"

  local total=${#results[@]}
  local smoke_body; smoke_body=$(printf '%s\n' "${results[@]}" | sed 's/^/- /')
  if [[ $fails -eq 0 ]]; then
    end_stage 6 smoke "$iso" "$ms" pass "all $total checks passed"
    write_phase_fragment 6 "smoke validation" \
      $'- HTTP health checks (/, /api/sessions)\n- DNS resolution\n- Set-Cookie SameSite=None\n- On-pod sentinel key check\n- Library/biweb log scan for errors' \
      "✅ All ${total} checks passed

${smoke_body}"
  else
    end_stage 6 smoke "$iso" "$ms" fail "$fails of $total smoke checks failed (see smoke.txt)"
    write_phase_fragment 6 "smoke validation" \
      $'- HTTP health checks (/, /api/sessions)\n- DNS resolution\n- Set-Cookie SameSite=None\n- On-pod sentinel key check\n- Library/biweb log scan for errors' \
      "❌ ${fails} of ${total} checks failed (see \`smoke.txt\`)

${smoke_body}"
    exit 1
  fi
}

phase_0_auth
phase_1_discovery
if [[ "$MODE" == "full" ]]; then
  # shellcheck source=lib/migrate-full.sh
  source "$LIB/migrate-full.sh"
  phase_1a_volume_audit
  phase_1b_eks_backup
fi
phase_2_pull_tanzu
phase_3_snapshot_eks
phase_4_merge
if [[ "$MODE" == "full" && $DRY_RUN -eq 0 ]]; then
  phase_4a_manifest
  phase_4b_web_rename
  phase_4c_host_specific_diff
  phase_4d_web_tokens
fi
[[ $DRY_RUN -eq 0 ]] && phase_5_push_rollout
[[ "$MODE" == "full" && $DRY_RUN -eq 0 ]] && phase_5a_biweb_rollout
[[ "$MODE" == "full" && $DRY_RUN -eq 0 ]] && phase_5b_plugins
[[ $DRY_RUN -eq 0 ]] && phase_6_smoke
log "$MODE run complete"
emit_progress
