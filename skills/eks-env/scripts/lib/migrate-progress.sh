#!/usr/bin/env bash
# migrate-progress.sh — render simplified progress.md from .stages.tsv.
#
# Usage: bash migrate-progress.sh <run_dir>
#   <run_dir> must contain .stages.tsv and header.tsv (single data row).
# Writes the rendered markdown to stdout.
set -uo pipefail

RUN_DIR="${1:?usage: migrate-progress.sh <run_dir>}"
STAGES="$RUN_DIR/.stages.tsv"
HEADER="$RUN_DIR/header.tsv"
[[ -f "$STAGES" ]] || { echo "no .stages.tsv at $STAGES" >&2; exit 1; }
[[ -f "$HEADER" ]] || { echo "no header.tsv at $HEADER" >&2; exit 1; }

# Read a named column from the header TSV (bash 3 compatible — no associative arrays).
_hval() {
  local col="$1"
  awk -F'\t' -v col="$col" '
    NR==1 { for(i=1;i<=NF;i++) if($i==col) idx=i }
    NR==2 { print $idx; exit }
  ' "$HEADER"
}

alias_value=$(_hval alias)
mode_value=$(_hval mode)
tanzu_context=$(_hval tanzu_context)
tanzu_namespace=$(_hval tanzu_namespace)
tanzu_iserver_pod=$(_hval tanzu_iserver_pod)
eks_namespace=$(_hval eks_namespace)
eks_iserver_pod=$(_hval eks_iserver_pod)
dns=$(_hval dns)
eks_env_id=$(_hval eks_env_id)
eks_kubeconfig=$(_hval eks_kubeconfig)

# Determine overall result: PASS if every row is pass; otherwise FAIL @ first failed phase.
overall="pass"
fail_phase=""
fail_summary=""
while IFS=$'\t' read -r phase_id name status started finished duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  if [[ "$status" == "fail" ]]; then
    overall="fail"
    fail_phase="$phase_id"
    fail_summary="$summary"
    break
  fi
done < "$STAGES"

# Find the first and last timestamps for the run window.
first_ts=$(awk -F'\t' 'NR==2 {print $4; exit}' "$STAGES")
last_ts=$(awk -F'\t' 'NR>1 {ts=$5} END {print ts}' "$STAGES")

# Header
echo "# Tanzu → EKS Migration · ${alias_value}"
echo
echo "Mode: ${mode_value} · Started: ${first_ts} · Finished: ${last_ts}"
if [[ "$overall" == "pass" ]]; then
  echo "Result: ✅ PASS"
else
  echo "Result: ❌ FAIL @ Phase ${fail_phase}"
fi
echo

# Coordinates
echo "## Coordinates"
echo
echo "| | Tanzu | EKS |"
echo "|---|---|---|"
echo "| Cluster   | ${tanzu_context}                | https://10.16.34.50:6443 |"
echo "| Namespace | ${tanzu_namespace}              | ${eks_namespace}      |"
echo "| iServer   | ${tanzu_iserver_pod}            | ${eks_iserver_pod}    |"
echo "| DNS       | —                                  | ${dns}                |"
echo

# Stages — prefer rich per-phase fragments (written by write_phase_fragment) when available;
# fall back to the compact TSV-derived one-liner for phases that haven't finished yet or were
# recorded before the fragment feature was introduced.
echo "## Stages"
echo
seen_fail=0
while IFS=$'\t' read -r phase_id name status started finished duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  if [[ "$seen_fail" -eq 1 ]]; then continue; fi
  local_frag="$RUN_DIR/phases/${phase_id}.md"
  if [[ -f "$local_frag" ]]; then
    cat "$local_frag"
  else
    echo "### Phase ${phase_id} — ${name}"
    case "$status" in
      pass)    echo "✅ ${summary}" ;;
      fail)    echo "❌ ${summary}"; seen_fail=1 ;;
      skipped) echo "⏸ ${summary}" ;;
    esac
    echo
  fi
done < "$STAGES"

# If a failure happened, list remaining canonical phases as ⏸ skipped (prior failure).
if [[ "$overall" == "fail" ]]; then
  # Build set of phases already recorded (bash 3: space-delimited string).
  done_phases=" "
  while IFS=$'\t' read -r phase_id _name _status _started _finished _duration _summary; do
    [[ "$phase_id" == "phase_id" ]] && continue
    done_phases="$done_phases$phase_id "
  done < "$STAGES"

  if [[ "$mode_value" == "full" ]]; then
    all_phases="0 1 1a 1b 2 3 4 4a 4b 4c 4d 5 5a 6"
  else
    all_phases="0 1 2 3 4 5 6"
  fi

  for p in $all_phases; do
    case "$done_phases" in
      *" $p "*) : ;;   # already recorded
      *)
        echo "### Phase ${p}"
        echo "⏸ skipped (prior failure)"
        echo
        ;;
    esac
  done
fi

# Artifacts
echo "## Artifacts"
echo
echo "- ${RUN_DIR}/migration.log"
echo "- ${RUN_DIR}/tanzu-source/configOverride.properties"
echo "- ${RUN_DIR}/eks-current/configOverride.properties"
echo "- ${RUN_DIR}/configOverride.properties.merged"
if [[ "$mode_value" == "full" ]]; then
  echo "- ${RUN_DIR}/manifest.tsv"
  echo "- ${RUN_DIR}/eks-backup-libweb-*.tar.gz"
fi
echo

# Rollback recipe
echo "## Rollback"
echo
cat <<EOF
\`\`\`bash
kubectl --kubeconfig "${eks_kubeconfig}" \\
  -n "${eks_namespace}" exec -i "${eks_iserver_pod}" -c "${eks_iserver_pod%-0}" -- \\
  sh -c 'base64 -d > /opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties' \\
  < ${RUN_DIR}/eks-current/configOverride.properties.b64
kubectl --kubeconfig "${eks_kubeconfig}" \\
  -n "${eks_namespace}" rollout restart deployment/${eks_env_id}-library
\`\`\`
EOF
