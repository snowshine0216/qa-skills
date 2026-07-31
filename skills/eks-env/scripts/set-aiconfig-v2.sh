#!/usr/bin/env bash
# set-aiconfig-v2.sh <alias|namespace> <aiConfig.json> <llm_cloud_config.json>
#
# 26.05+ AI config flow. The operator now supports `spec.aiConfigSecret` on the
# MstrEnvironment CR. The referenced Secret MUST NOT start with `mstr-` — the
# operator treats `mstr-`-prefixed secrets as internally owned and any external
# write to them triggers a FieldManagerConflict cascade that wedges the env in
# OPERATOR_ERROR (see references/debug.md).
#
# Required Secret data keys (admission webhook enforces both):
#   aiConfig          — same JSON as the legacy aiConfig.json (mstrAi* keys, etc.)
#   llm_cloud_config  — JSON array of provider configs, e.g.
#                       [{"type":"azure","connection_info":{
#                         "base_url":"https://...","api_key":"...",
#                         "api_version":"2023-03-15-preview","deployment_name":"gpt-4"
#                       }}]
#
# The operator translates these two keys into `aiConfig.json` and
# `llm_cloud_config.json` (with `.json` suffix) inside the operator-owned
# `<env-id>-ai-service-config` secret, which the consumer pods mount. So the
# user-owned secret is a *source*, not a redirect away from the operator-owned
# secret.
#
# Usage:
#   bash skills/eks-env/scripts/set-aiconfig-v2.sh v85h4 \
#     /tmp/aiConfig.json /tmp/llm_cloud_config.json
#
# Idempotent: safe to run multiple times. Creates / re-applies the user-owned
# secret with field manager `user-eks-env-aiconfig`, then patches
# `spec.aiConfigSecret` if not already set.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"
SECRET_FIELD_MANAGER="${SECRET_FIELD_MANAGER:-user-eks-env-aiconfig}"
CR_FIELD_MANAGER="${CR_FIELD_MANAGER:-fabric8-kubernetes-client}"

usage() {
  cat <<USAGE >&2
Usage: $(basename "$0") <alias|namespace> <aiConfig.json> <llm_cloud_config.json>

Arguments:
  alias|namespace        short alias (e.g. v85h4) or full namespace name
  aiConfig.json          path to the aiConfig JSON file (mstrAi*, mstrAISearch, etc.)
  llm_cloud_config.json  path to the llm_cloud_config JSON array (provider configs)
USAGE
}

set_aiconfig_v2() {
  local alias_or_ns="${1:-}"
  local ai_path="${2:-}"
  local llm_path="${3:-}"
  if [[ -z "$alias_or_ns" || -z "$ai_path" || -z "$llm_path" ]]; then
    usage
    return 1
  fi

  local ns
  ns=$(resolve_ns "$alias_or_ns") || return 1
  local kubeconfig="$EKS_DIR/$ns.kubeconfig"

  [[ -f "$kubeconfig" ]] || { echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; }
  [[ -f "$ai_path"    ]] || { echo "Error: aiConfig.json not found: $ai_path" >&2; return 1; }
  [[ -f "$llm_path"   ]] || { echo "Error: llm_cloud_config.json not found: $llm_path" >&2; return 1; }

  local cr_name
  cr_name=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1

  # Validate inputs are JSON, and llm_cloud_config is an array
  if ! jq -e . "$ai_path" >/dev/null 2>&1; then
    echo "Error: $ai_path is not valid JSON" >&2; return 1
  fi
  if ! jq -e 'type=="array"' "$llm_path" >/dev/null 2>&1; then
    echo "Error: $llm_path must be a JSON array of provider configs" >&2; return 1
  fi

  # Pick a user-owned secret name. MUST NOT start with `mstr-`.
  # Convention: ai-config-<alias-or-namespace-suffix>
  local short
  short="${alias_or_ns#env-}"
  local secret_name="ai-config-${short}"

  echo "[$ns] kubeconfig:       $kubeconfig"
  echo "[$ns] user-owned secret: $secret_name (MUST NOT start with 'mstr-')"
  if [[ "$secret_name" == mstr-* ]]; then
    echo "Error: derived secret name '$secret_name' starts with 'mstr-' — refusing" >&2
    return 1
  fi

  echo "[$ns] Creating/updating user-owned secret via Server-Side Apply ..."
  kubectl --kubeconfig "$kubeconfig" create secret generic "$secret_name" \
    --namespace "$ns" \
    --from-file="aiConfig=$ai_path" \
    --from-file="llm_cloud_config=$llm_path" \
    --dry-run=client -o yaml \
    | kubectl --kubeconfig "$kubeconfig" apply --server-side \
        --field-manager="$SECRET_FIELD_MANAGER" -f -

  echo "[$ns] Checking spec.aiConfigSecret on MstrEnvironment ..."
  local current
  current=$(kubectl --kubeconfig "$kubeconfig" get mstrenvironment "$cr_name" -n "$ns" \
    -o jsonpath='{.spec.aiConfigSecret}' 2>/dev/null || true)

  if [[ "$current" == "$secret_name" ]]; then
    echo "[$ns] spec.aiConfigSecret already set to '$secret_name' — operator will pick up new content"
  else
    echo "[$ns] Patching spec.aiConfigSecret: '$current' -> '$secret_name' (fieldManager=$CR_FIELD_MANAGER) ..."
    local err_file
    err_file=$(mktemp -t eks-aiconfig-v2.err.XXXXXX)
    # shellcheck disable=SC2064  # expand err_file at trap-install time
    trap "rm -f '$err_file'" RETURN
    if ! kubectl --kubeconfig "$kubeconfig" patch mstrenvironment "$cr_name" -n "$ns" \
        --field-manager="$CR_FIELD_MANAGER" \
        --type=merge \
        --patch "{\"spec\":{\"aiConfigSecret\":\"$secret_name\"}}" 2>"$err_file"; then
      local err
      err=$(cat "$err_file" 2>/dev/null || true)
      echo "$err" >&2
      if grep -q 'Illegal state, environment is not in real time monitoring' "$err_file" 2>/dev/null; then
        cat >&2 <<HINT

Hint: admission webhook blocked the spec patch because controllerState/environmentStatus
is not RUNNING. If you are confident the operator is healthy (eks-doctor green except
for the disruption), override status briefly and retry:

  kubectl --kubeconfig "$kubeconfig" patch mstrenvironment "$cr_name" -n "$ns" \\
    --field-manager=fabric8-kubernetes-client \\
    --type=merge --subresource status \\
    --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'

Then re-run this script immediately.

If the env is stuck in OPERATOR_ERROR with FieldManagerConflict on the legacy
mstr-*-ai-service-config secret, this script is the recovery path — but you must
do the status override yourself first.
HINT
      fi
      return 1
    fi
  fi

  echo "[$ns] Waiting for operator to translate keys into operator-owned secret ..."
  local env_id internal_secret
  env_id=$(kubectl --kubeconfig "$kubeconfig" get pods -n "$ns" --no-headers 2>/dev/null \
    | awk '/iserver-0/{sub(/-iserver-0$/,"",$1); print $1}' | head -1)
  if [[ -n "$env_id" ]]; then
    internal_secret="${env_id}-ai-service-config"
    local attempt
    for attempt in 1 2 3 4 5 6; do
      if kubectl --kubeconfig "$kubeconfig" get secret "$internal_secret" -n "$ns" \
          -o json 2>/dev/null | jq -e '.data["aiConfig.json"] and .data["llm_cloud_config.json"]' >/dev/null; then
        echo "[$ns] Operator translated both keys into $internal_secret"
        break
      fi
      sleep 5
    done
  fi

  echo "[$ns] Restarting AI-engine chat service deployment (so it re-reads mounted secret) ..."
  local chat_deploy
  chat_deploy=$(kubectl --kubeconfig "$kubeconfig" get deploy -n "$ns" -o name 2>/dev/null \
    | grep ai-engine-chat-service | head -1)
  if [[ -n "$chat_deploy" ]]; then
    kubectl --kubeconfig "$kubeconfig" rollout restart "$chat_deploy" -n "$ns"
  else
    echo "[$ns] (no ai-engine-chat-service deployment yet — operator may still be provisioning autobot2)" >&2
  fi

  echo "[$ns] Restarting collaboration deployment ..."
  local collab_deploy
  collab_deploy=$(kubectl --kubeconfig "$kubeconfig" get deploy -n "$ns" -o name 2>/dev/null \
    | grep '/mstr-env-.*-collaboration$' | head -1)
  if [[ -n "$collab_deploy" ]]; then
    kubectl --kubeconfig "$kubeconfig" rollout restart "$collab_deploy" -n "$ns"
  fi

  echo "[$ns] Done."
}

set_aiconfig_v2 "$@"
