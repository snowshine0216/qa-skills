#!/usr/bin/env bash
# repair-msireg.sh <namespace_or_alias> [--fix] [--kubeconfig <path>]
#
# Diagnoses and (optionally) repairs corruption in MSIReg.reg that prevents
# iserver from starting. Symptom in iserver logs:
#   /opt/mstr/MicroStrategy/install/bin/MSTRCtl Error : main() caught
#     MBase::BaseException. Load registry key failed.
# Pod typically shows 1/2 Running with high restart count, env in OUTAGE
# with status "iserver:ERROR".
#
# Root cause: MSIReg.reg has truncated section headers — lines that start
# with "[HKEY_" but do not end with "]". These sneak into the per-pod PV
# copy during a bootstrap merge after upgrade and persist across restarts.
#
# Two files matter:
#   - PV per-pod : /opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg
#                  (source of truth — bootstrap copies this to workdir on
#                   every container start)
#   - Workdir   : /opt/mstr/MicroStrategy/MSIReg.reg
#                  (what MSTRCtl actually reads)
#
# Both must be repaired. This script:
#   1. Locates the iserver pod and its container.
#   2. Counts truncated header lines in both files.
#   3. With --fix: backs up each file as <name>.corrupt-<UTC-ts>,
#      then drops the truncated lines via awk. The bootstrap's existing
#      retry loop picks up the fix on the next iteration — no pod restart
#      needed.
#
# Without --fix it only reports — safe to run for diagnosis.
#
# Default kubeconfig is $EKS_DIR/<ns>.kubeconfig; pass --kubeconfig <path>
# for envs that aren't in the resolve-ns alias map.
#
# Idempotent: re-running on a healthy file is a no-op.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"

PV_DIR="/opt/mstr/ContainerState/iServer"
WORKDIR_FILE="/opt/mstr/MicroStrategy/MSIReg.reg"

usage() {
  cat <<EOF >&2
Usage: repair-msireg.sh <namespace_or_alias> [--fix] [--kubeconfig <path>]

  --fix              Apply the repair (default is diagnose-only).
  --kubeconfig PATH  Use this kubeconfig instead of \$EKS_DIR/<ns>.kubeconfig.
                     Useful for envs not in the resolve-ns alias map.
EOF
  exit 1
}

repair_msireg() {
  [[ $# -ge 1 ]] || usage
  local input="$1"; shift
  local fix=0
  local kubeconfig=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --fix) fix=1; shift ;;
      --diagnose-only) fix=0; shift ;;
      --kubeconfig) kubeconfig="${2:?--kubeconfig requires a path}"; shift 2 ;;
      *) echo "Unknown option: $1" >&2; usage ;;
    esac
  done

  # Resolve namespace and kubeconfig.
  local ns
  if ns=$(resolve_ns "$input" 2>/dev/null); then
    : # alias resolved
  else
    ns="$input"  # treat as raw namespace name
  fi
  if [[ -z "$kubeconfig" ]]; then
    kubeconfig="$EKS_DIR/$ns.kubeconfig"
  fi
  if [[ ! -f "$kubeconfig" ]]; then
    echo "Error: kubeconfig not found: $kubeconfig" >&2
    echo "Pass --kubeconfig <path> for ad-hoc envs." >&2
    return 1
  fi

  echo "[$ns] Locating iserver pod ..."
  local pod
  pod=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" -o name 2>/dev/null \
    | grep 'iserver-0$' | sed 's|pod/||' | head -1)
  if [[ -z "$pod" ]]; then
    echo "Error: iserver-0 pod not found in $ns" >&2
    return 1
  fi
  local ctr
  ctr=$(KUBECONFIG="$kubeconfig" kubectl get pod "$pod" -n "$ns" \
    -o jsonpath='{.spec.containers[0].name}')
  echo "[$ns] pod=$pod  container=$ctr"

  local pv_file="$PV_DIR/$pod/MSIReg.reg"

  # Diagnose: count lines that start with [HKEY_ but don't end with ].
  echo "[$ns] Scanning MSIReg.reg files for truncated section headers ..."
  local report
  report=$(KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- bash -c "
    set -e
    for F in '$pv_file' '$WORKDIR_FILE'; do
      if [[ -f \"\$F\" ]]; then
        bad=\$(awk '{ line=\$0; sub(/\\r\$/, \"\", line); if (line ~ /^\\[HKEY_/ && line !~ /\\]\$/) c++ } END { print c+0 }' \"\$F\")
        echo \"\$F:\$bad:\$(wc -c < \"\$F\"):\$(wc -l < \"\$F\")\"
      else
        echo \"\$F:MISSING:0:0\"
      fi
    done
  ")

  echo "$report" | awk -F: '{ printf "  %-70s  %s truncated, %s bytes, %s lines\n", $1, $2, $3, $4 }'

  local total_bad
  total_bad=$(echo "$report" | awk -F: '{ s+=$2 } END { print s+0 }')

  if [[ "$total_bad" == "0" ]]; then
    echo "[$ns] No corruption detected — MSIReg.reg files are healthy."
    return 0
  fi

  echo "[$ns] Found $total_bad truncated header line(s) total."
  if [[ "$fix" -eq 0 ]]; then
    echo "[$ns] Diagnose-only mode. Re-run with --fix to apply the repair."
    return 2
  fi

  echo "[$ns] Applying repair (backup + remove truncated lines) ..."
  KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- bash -c "
    set -euo pipefail
    TS=\$(date -u +%Y%m%dT%H%M%SZ)
    for F in '$pv_file' '$WORKDIR_FILE'; do
      [[ -f \"\$F\" ]] || continue
      bad=\$(awk '{ line=\$0; sub(/\\r\$/, \"\", line); if (line ~ /^\\[HKEY_/ && line !~ /\\]\$/) c++ } END { print c+0 }' \"\$F\")
      if [[ \"\$bad\" -eq 0 ]]; then
        echo \"  \$F: already clean\"
        continue
      fi
      cp -p \"\$F\" \"\$F.corrupt-\$TS\"
      awk '{ probe=\$0; sub(/\\r\$/, \"\", probe); if (probe ~ /^\\[HKEY_/ && probe !~ /\\]\$/) next; print }' \"\$F\" > \"\$F.fixed\"
      mv \"\$F.fixed\" \"\$F\"
      echo \"  \$F: dropped \$bad line(s), backup at \$F.corrupt-\$TS\"
    done
  "

  echo "[$ns] Re-scanning to verify ..."
  local verify
  verify=$(KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- bash -c "
    for F in '$pv_file' '$WORKDIR_FILE'; do
      [[ -f \"\$F\" ]] || continue
      echo \"\$F:\$(awk '{ line=\$0; sub(/\\r\$/, \"\", line); if (line ~ /^\\[HKEY_/ && line !~ /\\]\$/) c++ } END { print c+0 }' \"\$F\")\"
    done
  ")
  echo "$verify" | awk -F: '{ printf "  %-70s  %s truncated\n", $1, $2 }'

  local remaining
  remaining=$(echo "$verify" | awk -F: '{ s+=$2 } END { print s+0 }')
  if [[ "$remaining" -ne 0 ]]; then
    echo "Error: $remaining truncated line(s) still present after repair." >&2
    return 1
  fi

  cat <<EOF

[$ns] Repair complete. The bootstrap retry loop picks up the fix on its
       next iteration (within ~5s). To watch the iserver come up:

  export KUBECONFIG=$kubeconfig
  kubectl logs $pod -n $ns -c $ctr -f --tail=20

  Look for "The IntelligenceServer is starting" → eventually "running".
EOF
}

repair_msireg "$@"
