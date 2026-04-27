#!/usr/bin/env bash
# migrate-report.sh — render migration-report.md (human-facing summary).
#
# Usage: bash migrate-report.sh <run_dir>
#   <run_dir> must contain .stages.tsv, header.tsv, and (for full mode) manifest.tsv.
# Writes the rendered markdown to stdout.
set -uo pipefail

RUN_DIR="${1:?usage: migrate-report.sh <run_dir>}"
STAGES="$RUN_DIR/.stages.tsv"
HEADER="$RUN_DIR/header.tsv"
[[ -f "$STAGES" ]] || { echo "no .stages.tsv at $STAGES" >&2; exit 1; }
[[ -f "$HEADER" ]] || { echo "no header.tsv at $HEADER" >&2; exit 1; }

# Read a named column from the header TSV (bash 3 compatible).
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

# Determine overall result
overall="pass"
fail_phase=""
fail_summary=""
while IFS=$'\t' read -r phase_id name status _started _finished _duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  if [[ "$status" == "fail" ]]; then
    overall="fail"
    fail_phase="$phase_id"
    fail_summary="$summary"
    break
  fi
done < "$STAGES"

# Run timestamps
first_ts=$(awk -F'\t' 'NR==2 {print $4; exit}' "$STAGES")
last_ts=$(awk -F'\t' 'NR>1 {ts=$5} END {print ts}' "$STAGES")

# Merge summary
merge_subs=""
merge_secrets=""
merge_behavior=""
if [[ -f "$RUN_DIR/merge-summary.tsv" ]]; then
  merge_subs=$(awk -F'\t' '$1=="substitutions"    {print $2; exit}' "$RUN_DIR/merge-summary.tsv")
  merge_secrets=$(awk -F'\t' '$1=="secrets_preserved" {print $2; exit}' "$RUN_DIR/merge-summary.tsv")
  merge_behavior=$(awk -F'\t' '$1=="behavior_changes"  {print $2; exit}' "$RUN_DIR/merge-summary.tsv")
fi

# ---------- 1. Run header ----------
echo "# Migration Report · ${alias_value}"
echo
if [[ "$overall" == "pass" ]]; then
  echo "> **Result: ✅ PASS**"
else
  echo "> **Result: ❌ FAIL** — stopped at Phase ${fail_phase}: ${fail_summary}"
fi
echo
echo "| | |"
echo "|---|---|"
echo "| **Alias** | \`${alias_value}\` |"
echo "| **Mode** | ${mode_value} |"
echo "| **Started** | ${first_ts} |"
echo "| **Finished** | ${last_ts} |"
echo "| **DNS** | \`${dns}\` |"
echo

# ---------- 2. Environment mapping ----------
echo "## Environment Mapping"
echo
echo "| | Tanzu | EKS |"
echo "|---|---|---|"
echo "| Cluster   | \`${tanzu_context}\`     | \`10.16.34.50:6443\` |"
echo "| Namespace | \`${tanzu_namespace}\`   | \`${eks_namespace}\` |"
echo "| iServer   | \`${tanzu_iserver_pod}\` | \`${eks_iserver_pod}\` |"
echo "| EKS env   | —                          | \`${eks_env_id}\` |"
echo "| kubeconfig | —                         | \`${eks_kubeconfig}\` |"
echo

# ---------- 3. Migrated entries (full mode only) ----------
if [[ "$mode_value" == "full" && -f "$RUN_DIR/manifest.tsv" ]]; then
  echo "## Migrated Entries"
  echo
  echo "| Scope | Source | Destination | Result |"
  echo "|-------|--------|-------------|--------|"
  while IFS=$'\t' read -r scope src dest notes; do
    [[ "$scope" == "scope" || -z "$scope" ]] && continue
    echo "| ${scope} | \`${src}\` | \`${dest}\` | ${notes:-—} |"
  done < "$RUN_DIR/manifest.tsv"
  echo
fi

# ---------- 4. configOverride merge ----------
echo "## configOverride.properties Merge"
echo
echo "| | |"
echo "|---|---|"
echo "| **Substitutions applied** | ${merge_subs:-—} |"
echo "| **Secrets preserved** | ${merge_secrets:-—} |"
echo "| **Behavior changes** | ${merge_behavior:-—} |"
echo

# Sizes
tanzu_sz=""
eks_sz=""
merged_sz=""
[[ -f "$RUN_DIR/tanzu-source/configOverride.properties" ]] && \
  tanzu_sz=$(wc -c < "$RUN_DIR/tanzu-source/configOverride.properties" | tr -d ' ')
[[ -f "$RUN_DIR/eks-current/configOverride.properties" ]] && \
  eks_sz=$(wc -c < "$RUN_DIR/eks-current/configOverride.properties" | tr -d ' ')
[[ -f "$RUN_DIR/configOverride.properties.merged" ]] && \
  merged_sz=$(wc -c < "$RUN_DIR/configOverride.properties.merged" | tr -d ' ')

echo "| **Tanzu source size** | ${tanzu_sz:-—} B |"
echo "| **EKS snapshot size** | ${eks_sz:-—} B |"
echo "| **Merged size** | ${merged_sz:-—} B |"
echo

if [[ -f "$RUN_DIR/eks-current/diff.txt" ]]; then
  diff_lines=$(wc -l < "$RUN_DIR/eks-current/diff.txt" | tr -d ' ')
  echo "_Unified diff (${diff_lines} lines) available at \`eks-current/diff.txt\`_"
  echo
fi

# ---------- 5. Validation ----------
echo "## Smoke Validation"
echo
if [[ -f "$RUN_DIR/smoke.txt" ]]; then
  echo "| Check | Result |"
  echo "|-------|--------|"
  while IFS= read -r line; do
    if [[ "$line" == *"✅"* ]]; then
      check=$(echo "$line" | sed 's/ ✅//')
      echo "| ${check} | ✅ |"
    elif [[ "$line" == *"❌"* ]]; then
      check=$(echo "$line" | sed 's/ ❌.*//')
      detail=$(echo "$line" | grep -oE '\(.*\)' || true)
      echo "| ${check} ${detail} | ❌ |"
    fi
  done < "$RUN_DIR/smoke.txt"
else
  echo "_Smoke validation did not run (dry-run or pre-smoke failure)._"
fi
echo

# ---------- 6. Phase summary ----------
echo "## Phase Summary"
echo
echo "| Phase | Name | Status | Duration | Notes |"
echo "|-------|------|--------|----------|-------|"
while IFS=$'\t' read -r phase_id name status _started _finished duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  case "$status" in
    pass)    icon="✅" ;;
    fail)    icon="❌" ;;
    skipped) icon="⏸" ;;
    *)       icon="?" ;;
  esac
  echo "| ${phase_id} | ${name} | ${icon} | ${duration} ms | ${summary} |"
done < "$STAGES"
echo

# ---------- 7. Rollback recipe ----------
echo "## Rollback"
echo
cat <<EOF
\`\`\`bash
# Restore the original EKS configOverride.properties from snapshot:
kubectl --kubeconfig "${eks_kubeconfig}" \\
  -n "${eks_namespace}" exec -i "${eks_iserver_pod}" -c "${eks_iserver_pod%-0}" -- \\
  sh -c 'base64 -d > /opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties' \\
  < ${RUN_DIR}/eks-current/configOverride.properties.b64

# Then roll the library deployment:
kubectl --kubeconfig "${eks_kubeconfig}" \\
  -n "${eks_namespace}" rollout restart deployment/${eks_env_id}-library
kubectl --kubeconfig "${eks_kubeconfig}" \\
  -n "${eks_namespace}" rollout status  deployment/${eks_env_id}-library --timeout=5m
\`\`\`
EOF
echo

# ---------- 8. Caveats ----------
echo "## Caveats"
echo
echo "- **Post-deploy hook:** The library container applies a small post-deploy transformation to \`configOverride.properties\` on startup. Expect the on-pod byte count to be slightly larger than the pushed file — this is normal."
echo "- **subPath bind mounts:** EKS Library mounts several directories via Kubernetes \`subPath\`. Phase 4a now preserves directory inodes (no \`rm -rf + mv\`) so running pods are not stale-handle affected. A rollout restart is still issued in Phase 5 to pick up the new configOverride."
echo "- **DNS cutover:** The DNS entry for \`${dns}\` must point at EKS IPs (\`10.16.34.11–15\`) for the smoke checks to pass. Verify with \`dig ${dns}\` if smoke fails."
if [[ "$mode_value" == "full" ]]; then
  echo "- **Backup tarball:** An EKS PV backup was taken at Phase 1b. Keep \`${RUN_DIR}/eks-backup-libweb-*.tar.gz\` until the migration is verified stable."
fi
