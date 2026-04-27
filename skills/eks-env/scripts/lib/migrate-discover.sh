#!/usr/bin/env bash
# migrate-discover.sh — alias config lookup + runtime discovery helpers.
#
# Usage:
#   bash migrate-discover.sh config <alias> <field>
#       Print the value of <field> from migration-config.json for <alias>.
#       Fields: tanzu_context, tanzu_namespace, eks_kubeconfig, eks_namespace, dns
#
#   bash migrate-discover.sh eks_env_id <alias>
#       Print the EKS env-id (e.g. mstr-env-xyd9e) by listing pods in the
#       alias's EKS namespace and extracting the prefix of any pod whose
#       name matches `mstr-env-*-iserver-0`.
#
#   bash migrate-discover.sh tanzu_iserver_pod <alias>
#       Print the tanzu iserver pod name (e.g. mci-jlonq-dev-iserver-0).
#
#   bash migrate-discover.sh eks_iserver_pod <alias>
#       Print the EKS iserver pod name (e.g. mstr-env-xyd9e-iserver-0).
#
# Environment:
#   MIGRATE_CONFIG_PATH — overrides the default migration-config.json path
#                        (used by tests).

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_CONFIG="$(cd "$HERE/.." && pwd)/migration-config.json"
CONFIG_PATH="${MIGRATE_CONFIG_PATH:-$DEFAULT_CONFIG}"

die() { echo "error: $*" >&2; exit 1; }

list_aliases() {
  jq -r 'keys | join(", ")' "$CONFIG_PATH"
}

config_field() {
  local alias="$1" field="$2"
  if ! jq -e --arg a "$alias" 'has($a)' "$CONFIG_PATH" >/dev/null; then
    die "unknown alias '$alias'. Valid aliases: $(list_aliases)"
  fi
  local value
  value=$(jq -r --arg a "$alias" --arg f "$field" '.[$a][$f] // empty' "$CONFIG_PATH")
  if [[ -z "$value" ]]; then
    die "alias '$alias' has no field '$field' in $CONFIG_PATH"
  fi
  printf "%s" "$value"
}

discover_eks_env_id() {
  local alias="$1"
  local kcfg ns
  kcfg=$(config_field "$alias" eks_kubeconfig)
  kcfg="${kcfg/#\~/$HOME}"   # expand leading ~ (not expanded inside $(...))
  ns=$(config_field "$alias" eks_namespace)
  local pod
  pod=$(kubectl --kubeconfig "$kcfg" -n "$ns" get pods -o name 2>/dev/null \
        | sed 's|^pod/||' \
        | grep -E '^mstr-env-[a-z0-9]+-iserver-0$' \
        | head -1)
  [[ -z "$pod" ]] && die "no mstr-env-*-iserver-0 pod found in EKS namespace $ns"
  printf "%s" "${pod%-iserver-0}"
}

tanzu_iserver_pod() {
  local alias="$1"
  printf "mci-%s-dev-iserver-0" "$alias"
}

eks_iserver_pod() {
  local alias="$1"
  local env_id
  env_id=$(discover_eks_env_id "$alias")
  printf "%s-iserver-0" "$env_id"
}

tanzu_iserver_container() {
  local alias="$1"
  printf "mci-%s-dev-iserver" "$alias"
}

eks_iserver_container() {
  local alias="$1"
  local env_id
  env_id=$(discover_eks_env_id "$alias")
  printf "%s-iserver" "$env_id"
}

cmd="${1:-}"
case "$cmd" in
  config)               shift; config_field "$@" ;;
  eks_env_id)           shift; discover_eks_env_id "$@" ;;
  tanzu_iserver_pod)    shift; tanzu_iserver_pod "$@" ;;
  eks_iserver_pod)      shift; eks_iserver_pod "$@" ;;
  tanzu_iserver_container) shift; tanzu_iserver_container "$@" ;;
  eks_iserver_container)   shift; eks_iserver_container "$@" ;;
  list_aliases)         list_aliases ;;
  *) die "unknown command: $cmd" ;;
esac
