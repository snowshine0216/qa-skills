#!/usr/bin/env bash
# eks-init-status.sh <namespace|alias> [--yes] [--no-prompt]
#
# Diagnoses library-init / mobile-init Job pods that block library/mobile
# deployments from starting after an upgrade. Common failure mode is the
# bootstrap's `cp -a images/.` step crawling on NFS because a prior
# iserver-post-upgrade-work pod just spent 30-60 min doing a recursive
# fsGroup ownership change on the same PVC and the NFS server is still
# saturated.
#
# What it reports per active init Job pod:
#   - the file the cp child is reading
#   - real-time throughput (write_bytes delta over a 5s sample window)
#   - kernel wait channel (rpc_wait_bit_killable / nfs_wait_bit_killable /
#     wait_on_page_bit_common all confirm NFS-bound)
#   - src vs dst byte diff (so you can tell if the data is already copied
#     and the cp is only stuck on attribute finalization)
#   - PROGRESSING / SLOW / HUNG verdict
#
# When verdict is HUNG (write_bytes did not move during the sample window),
# it offers to delete the Job pods. The Job (backoffLimit=6) will create a
# replacement that re-runs cp from byte 0 — the bootstrap's
# `migrate-web-applications` init container wipes the target dir, so the
# `[ ! -d images ]` guard always retriggers the cp. Killing while
# PROGRESSING throws away work — only delete when truly hung and the
# original NFS load source is gone.
#
# See: references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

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
  cat <<'EOF'
Usage: eks-init-status.sh <namespace|alias> [--yes|--no-prompt]

Diagnose stuck library-init / mobile-init Job pods (cp -a hung on NFS).
Reports throughput, wait channel, src vs dst byte diff, verdict.

Options:
  --yes         auto-confirm deletion of HUNG Job pods (skip prompt)
  --no-prompt   diagnose only; never prompt, never delete

Examples:
  eks-init-status.sh o2fz9
  eks-init-status.sh u6btx --no-prompt
  eks-init-status.sh env-bbgp86oxt9myb7h9 --yes
EOF
  exit 1
}

# --- args --------------------------------------------------------------------
NS_INPUT=""; AUTO_YES=0; NO_PROMPT=0
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage ;;
    --yes) AUTO_YES=1 ;;
    --no-prompt) NO_PROMPT=1 ;;
    -*) echo "Unknown flag: $arg" >&2; usage ;;
    *) [[ -z "$NS_INPUT" ]] && NS_INPUT="$arg" || { echo "Too many positional args" >&2; usage; } ;;
  esac
done
[[ -n "$NS_INPUT" ]] || usage

NS=$(resolve_ns "$NS_INPUT") || exit 1
KUBECONFIG_PATH="$EKS_DIR/$NS.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "Error: kubeconfig not found: $KUBECONFIG_PATH" >&2; exit 1; }
export KUBECONFIG="$KUBECONFIG_PATH"

# --- find init jobs ---------------------------------------------------------
hdr "Init Jobs in $NS"
JOBS_RAW=$(kubectl get jobs -n "$NS" --no-headers 2>/dev/null \
  | awk '$1 ~ /-(library|mobile)-init$/ {print $1}' || true)

if [[ -z "$JOBS_RAW" ]]; then
  info "no library-init or mobile-init Jobs found in $NS"
  exit 0
fi

HUNG_PODS=()
SLOW_PODS=()

# --- inspect each job -------------------------------------------------------
for JOB in $JOBS_RAW; do
  hdr "Job/$JOB"
  JOB_JSON=$(kubectl get job "$JOB" -n "$NS" -o json 2>/dev/null || true)
  [[ -z "$JOB_JSON" ]] && { fail "could not fetch job"; continue; }

  SUCCEEDED=$(printf '%s' "$JOB_JSON" | jq -r '.status.succeeded // 0')
  FAILED=$(printf '%s' "$JOB_JSON" | jq -r '.status.failed // 0')
  ACTIVE=$(printf '%s' "$JOB_JSON" | jq -r '.status.active // 0')
  COMPLETIONS=$(printf '%s' "$JOB_JSON" | jq -r '.spec.completions // 1')
  AGE=$(printf '%s' "$JOB_JSON" | jq -r '.metadata.creationTimestamp')

  info "succeeded:$SUCCEEDED failed:$FAILED active:$ACTIVE completions:$COMPLETIONS created:$AGE"

  if [[ "$SUCCEEDED" == "$COMPLETIONS" ]]; then
    ok "Job is Complete — nothing to diagnose"
    continue
  fi

  # Find the currently-Running pod owned by this job
  POD=$(kubectl get pods -n "$NS" -o json 2>/dev/null \
    | jq -r --arg j "$JOB" '.items[] | select(.metadata.ownerReferences[]? | .name == $j) | select(.status.phase == "Running") | .metadata.name' \
    | head -1)

  if [[ -z "$POD" ]]; then
    warn "no Running pod owned by $JOB (failed retries? backoff?)"
    kubectl get pods -n "$NS" -o json 2>/dev/null \
      | jq -r --arg j "$JOB" '.items[] | select(.metadata.ownerReferences[]? | .name == $j) | "    \(.metadata.name)\t\(.status.phase)"' || true

    # Distinct failure mode: change-pv-owner OOMKilled. The xargs -P0 chown in
    # the bootstrap blows the 256 MiB cgroup limit on a populated library PVC.
    # This is a different beast from cp-a hang — eks-init-status cannot recover
    # it because there is no cp process to sample. Route to the manual flow.
    OOM_FOUND=$(kubectl get pods -n "$NS" -o json 2>/dev/null \
      | jq -r --arg j "$JOB" '
          [.items[]
           | select(.metadata.ownerReferences[]? | .name == $j)
           | .status.initContainerStatuses[]?
           | select(.name == "change-pv-owner")
           | select(.state.terminated.reason == "OOMKilled" or .lastState.terminated.reason == "OOMKilled")
          ] | length')
    if [[ "${OOM_FOUND:-0}" -gt 0 ]]; then
      fail "  change-pv-owner OOMKilled — DIFFERENT failure mode from cp-a hang"
      info "  Cause: xargs -P0 chown spawns ~thousands of concurrent processes,"
      info "         each ~2-3 MiB resident — blows the 256 MiB cgroup limit."
      info "  Pre-chowning does NOT help (process count is what OOMs, not the work)."
      info "  Recovery: see references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled"
      info "    (5-step manual stash + marker write, ~5 min, fully reversible)"
    fi
    continue
  fi
  info "active pod: $POD"

  # Sample cp progress: read /proc/*/io once, sleep, read again.
  # Output format per process: pid<TAB>write_bytes<TAB>wchan<TAB>fd3_target<TAB>cmdline
  sample_cps() {
    kubectl exec -n "$NS" "$POD" -c persistent-files-processor -- sh -c '
      for p in /proc/[0-9]*; do
        pid=${p#/proc/}
        cmd=$(tr "\0" " " < $p/cmdline 2>/dev/null)
        case "$cmd" in
          *coreutils*cp*|*"/cp -"*|*" cp "*)
            wb=$(awk "/^write_bytes/{print \$2}" $p/io 2>/dev/null)
            wc=$(cat $p/wchan 2>/dev/null)
            fd3=$(readlink $p/fd/3 2>/dev/null)
            echo "$pid	${wb:-0}	${wc:-?}	${fd3:--}	$cmd"
            ;;
        esac
      done
    ' 2>/dev/null || true
  }

  SAMPLE1=$(sample_cps)
  if [[ -z "$SAMPLE1" ]]; then
    info "no cp process running — bootstrap may be past the cp step"
    info "tail of pod log:"
    kubectl logs "$POD" -n "$NS" --tail=10 2>/dev/null | sed 's/^/    /' || true
    continue
  fi

  info "sampling write throughput over 5s..."
  sleep 5
  SAMPLE2=$(sample_cps)

  # Join samples by pid and report
  while IFS=$'\t' read -r PID WB1 WCHAN FD3 CMD; do
    [[ -z "$PID" ]] && continue
    WB2=$(echo "$SAMPLE2" | awk -F'\t' -v p="$PID" '$1==p{print $2}')
    [[ -z "$WB2" ]] && WB2="$WB1"  # cp may have exited between samples
    DELTA=$((WB2 - WB1))
    KBPS=$((DELTA / 1024 / 5))

    # Parse src/dst dirs from cmd
    # cmd looks like: ... cp -a /home/mstr/Mstr*/images/. /tmp/<x>/images
    SRC_DIR=$(echo "$CMD" | awk '{for(i=1;i<=NF;i++) if($i ~ /^\//) {print $i; break}}' | sed 's|/\.$||')
    DST_DIR=$(echo "$CMD" | awk '{
      for(i=NF; i>=1; i--) if($i ~ /^\//) {print $i; exit}
    }')

    BYTE_DIFF="?"
    if [[ -n "$SRC_DIR" && -n "$DST_DIR" ]]; then
      DIFF_OUT=$(kubectl exec -n "$NS" "$POD" -c persistent-files-processor -- sh -c "
        src_b=\$(find $SRC_DIR -type f -printf '%s\n' 2>/dev/null | awk '{s+=\$1}END{print s+0}')
        dst_b=\$(find $DST_DIR -type f -printf '%s\n' 2>/dev/null | awk '{s+=\$1}END{print s+0}')
        echo \"\$src_b \$dst_b\"
      " 2>/dev/null || echo "0 0")
      SRC_B=$(echo "$DIFF_OUT" | awk '{print $1}')
      DST_B=$(echo "$DIFF_OUT" | awk '{print $2}')
      BYTE_DIFF=$((SRC_B - DST_B))
      PCT=$(( SRC_B > 0 ? DST_B * 100 / SRC_B : 0 ))
      info "pid $PID cp"
      info "  reading:    ${FD3}"
      info "  src bytes:  $SRC_B"
      info "  dst bytes:  $DST_B (${PCT}%)"
      info "  diff:       $BYTE_DIFF bytes"
    else
      info "pid $PID cp ($CMD)"
    fi
    info "  wchan:      $WCHAN"
    info "  throughput: $KBPS KB/s (write_bytes delta = $DELTA over 5s)"

    # Verdict
    if [[ "$DELTA" -eq 0 ]]; then
      if [[ "$BYTE_DIFF" != "?" && "$BYTE_DIFF" -le 0 ]]; then
        warn "HUNG_ON_METADATA — data fully copied, cp stuck on attr finalization (NFS RPC)"
        info "  Killing this pod loses 0 bytes of data but the next Job retry will re-copy all $SRC_B bytes (migrate-web-applications wipes the dir)."
        HUNG_PODS+=("$POD")
      else
        fail "HUNG — no progress and data not yet fully copied"
        HUNG_PODS+=("$POD")
      fi
    elif [[ "$KBPS" -lt 100 ]]; then
      warn "SLOW (${KBPS} KB/s) — NFS is throttling; will finish eventually"
      if [[ "$BYTE_DIFF" != "?" && "$BYTE_DIFF" -gt 0 ]]; then
        ETA_SEC=$(( DELTA > 0 ? BYTE_DIFF * 5 / DELTA : 0 ))
        info "  ETA at current rate: ${ETA_SEC}s ($((ETA_SEC/60)) min)"
      fi
      SLOW_PODS+=("$POD")
    else
      ok "PROGRESSING (${KBPS} KB/s) — should finish soon"
    fi
  done <<< "$SAMPLE1"
done

# --- dependent deployment pods ---------------------------------------------
hdr "Dependent pods (library/mobile deployments waiting on init-job-check)"
WAITERS=$(kubectl get pods -n "$NS" --no-headers 2>/dev/null \
  | awk '/-(library|mobile)-[a-z0-9]+-[a-z0-9]+$/ && $2 ~ /^[01]\/2$/ && $3 ~ /Init/{print $1, $2, $3}')
if [[ -z "$WAITERS" ]]; then
  ok "no library/mobile pods stuck in Init phase"
else
  printf '%s\n' "$WAITERS" | awk '{printf "    %-60s %s  %s\n", $1, $2, $3}'
fi

# --- prompt for fix --------------------------------------------------------
hdr "Recommendation"
if [[ ${#HUNG_PODS[@]} -eq 0 && ${#SLOW_PODS[@]} -eq 0 ]]; then
  ok "no action needed"
  exit 0
fi

if [[ ${#SLOW_PODS[@]} -gt 0 ]]; then
  info "SLOW pods: just wait. Re-run this script to recheck. NFS perf usually recovers within 10-30 min after iserver-post-upgrade-work completes its recursive fsGroup chown."
fi

if [[ ${#HUNG_PODS[@]} -eq 0 ]]; then
  exit 0
fi

warn "HUNG pods (${#HUNG_PODS[@]}):"
for p in "${HUNG_PODS[@]}"; do info "  $p"; done
info "Deleting will trigger Job retry. New cp restarts from byte 0."
info "Only delete if NFS load source (iserver-post-upgrade-work, recursive chowns) has cleared."

if [[ "$NO_PROMPT" -eq 1 ]]; then
  info "(--no-prompt set — skipping deletion)"
  exit 2
fi

if [[ "$AUTO_YES" -eq 1 ]]; then
  REPLY=y
else
  printf "\n  Delete ${#HUNG_PODS[@]} hung init Job pod(s)? [y/N] "
  read -r REPLY
fi

case "$REPLY" in
  y|Y|yes|YES)
    for p in "${HUNG_PODS[@]}"; do
      info "deleting $p"
      kubectl delete pod "$p" -n "$NS" --wait=false 2>&1 | sed 's/^/    /' || true
    done
    info "Job controller will create replacement pods within ~30s."
    info "Re-run 'eks-init-status.sh $NS_INPUT' after 1-2 min to verify recovery."
    ;;
  *)
    info "skipped — no pods deleted"
    ;;
esac
