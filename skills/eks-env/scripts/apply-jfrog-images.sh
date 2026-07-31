#!/usr/bin/env bash
# apply-jfrog-images.sh <namespace|alias> [--branch <m2605>] [--build <container-version>] [--env-file <path>]
#                                          [--registry <host/path>] [--no-apply] [--no-secret]
#
# Pivots an MstrEnvironment to pull images from JFrog with explicit imageTags
# resolved from the official devops-api docker-tags endpoint.
#
# Steps:
#   1. Create/refresh `jfrog-secret` (Docker registry secret) in the namespace.
#   2. Resolve `latest_container_version` for the branch from
#      https://devops-api.internal.microstrategy.com/api/version/official/latest?branch=<branch>
#      or use the explicit --build value.
#   3. Fetch every image tag for that version from
#      https://devops-api.internal.microstrategy.com/api/docker/tags?query_version=<v>
#   4. Patch the YAML at $EKS_DIR/<ns>.yaml:
#        spec.imageRegistry    = <registry, default jfrog.internal.microstrategy.com/mstr-docker-ci-virtual>
#        spec.imagePullSecrets = [jfrog-secret]
#        spec.buildNumber      = <latest_container_version>
#        spec.imageTags        = { every tag from API }
#                                + special cases:
#                                  - mstr-mobile  ← biweb's tag
#                                  - aws-cli      ← 2.33.27 (third-party)
#                                  - fluent-bit   ← 4.2.3   (third-party)
#                                  - pause        ← "3.2"
#   5. kubectl apply (unless --no-apply).
#
# Notes:
# - JFrog creds default to /Users/xuyin/Documents/Repository/quality-tool-suite/production/qanalyst/.env
#   (variables JFROG_USER and JFROG_TOKEN). Override with --env-file.
# - Backups go to $EKS_DIR/<ns>.yaml.bak.<UTC-timestamp>.
# - This script does NOT bump microstrategyVersion or internalRevision; it's a registry/tag override.
# - If the env is in OPERATOR_ERROR state, run `clear-operator-error.sh` first.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

DEFAULT_ENV_FILE="/Users/xuyin/Documents/Repository/quality-tool-suite/production/qanalyst/.env"
DEFAULT_REGISTRY="jfrog.internal.microstrategy.com/mstr-docker-ci-virtual"
VERSION_API="https://devops-api.internal.microstrategy.com/api/version/official/latest"
TAGS_API="https://devops-api.internal.microstrategy.com/api/docker/tags"

registry_server_from_registry() {
  local registry_value="$1"
  registry_value="${registry_value#http://}"
  registry_value="${registry_value#https://}"
  printf '%s\n' "${registry_value%%/*}"
}

usage() {
  cat <<EOF
Usage: apply-jfrog-images.sh <namespace|alias> [options]

Options:
  --branch <name>     DevOps branch used to resolve the latest container build
                      (default: m2605)
  --build <version>   Exact container build to pin, e.g. 11.6.0600.0420
                      (skips latest lookup for --branch)
  --env-file <path>   File providing JFROG_USER and JFROG_TOKEN
                      (default: $DEFAULT_ENV_FILE)
  --registry <value>  imageRegistry value to write into the YAML
                      (default: $DEFAULT_REGISTRY)
  --no-secret         Skip jfrog-secret create/refresh (assume it exists)
  --no-apply          Patch the YAML and stop (no kubectl apply)
  -h, --help          Show this message

Examples:
  apply-jfrog-images.sh u6btx
  apply-jfrog-images.sh u6btx --branch m2605
  apply-jfrog-images.sh u6btx --build 11.6.0600.0420
  apply-jfrog-images.sh pq2sm --branch m2606 --no-apply
EOF
  exit 1
}

main() {
  local ns_input="" branch="m2605" build="" env_file="$DEFAULT_ENV_FILE"
  local registry="$DEFAULT_REGISTRY" do_apply=1 do_secret=1

  while [[ $# -gt 0 ]]; do
    case "$1" in
      -h|--help)    usage ;;
      --branch)     branch="${2:?--branch requires a value}";    shift 2 ;;
      --build)      build="${2:?--build requires a value}";      shift 2 ;;
      --env-file)   env_file="${2:?--env-file requires a value}"; shift 2 ;;
      --registry)   registry="${2:?--registry requires a value}"; shift 2 ;;
      --no-apply)   do_apply=0; shift ;;
      --no-secret)  do_secret=0; shift ;;
      -*)           echo "Unknown option: $1" >&2; usage ;;
      *)            if [[ -z "$ns_input" ]]; then ns_input="$1"; shift; else echo "Unexpected arg: $1" >&2; usage; fi ;;
    esac
  done

  [[ -n "$ns_input" ]] || usage

  local ns kubeconfig yaml
  ns=$(resolve_ns "$ns_input") || return 1
  kubeconfig="$EKS_DIR/$ns.kubeconfig"
  yaml="$EKS_DIR/$ns.yaml"

  [[ -f "$kubeconfig" ]] || { echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; }
  [[ -f "$yaml" ]]       || { echo "Error: YAML not found: $yaml" >&2; return 1; }

  # cr_name is resolved inside the apply branch below, not here: --no-apply is a
  # purely local YAML edit and must not require cluster contact (or an existing CR).
  local cr_name=""

  echo "Namespace:        $ns"
  echo "Branch:           $branch"
  [[ -n "$build" ]] && echo "Build:            $build"
  echo "Registry:         $registry"
  echo "YAML:             $yaml"
  echo

  # ---- 1. Create/refresh jfrog-secret -----------------------------------------
  if [[ "$do_secret" -eq 1 ]]; then
    [[ -f "$env_file" ]] || { echo "Error: env file not found: $env_file" >&2; return 1; }
    local jfrog_user jfrog_token
    jfrog_user=$(grep -E '^JFROG_USER='  "$env_file" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
    jfrog_token=$(grep -E '^JFROG_TOKEN=' "$env_file" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
    [[ -n "$jfrog_user" && -n "$jfrog_token" ]] || { echo "Error: JFROG_USER/JFROG_TOKEN missing in $env_file" >&2; return 1; }

    local registry_server
    registry_server=$(registry_server_from_registry "$registry")
    [[ -n "$registry_server" ]] || { echo "Error: cannot derive registry host from: $registry" >&2; return 1; }

    echo "Creating/refreshing jfrog-secret (server=$registry_server, user=$jfrog_user) ..."
    KUBECONFIG="$kubeconfig" kubectl create secret docker-registry jfrog-secret \
      --docker-server="$registry_server" \
      --docker-username="$jfrog_user" \
      --docker-password="$jfrog_token" \
      -n "$ns" \
      --dry-run=client -o yaml | KUBECONFIG="$kubeconfig" kubectl apply -f -
    echo
  else
    echo "Skipping jfrog-secret (--no-secret)"
    echo
  fi

  # ---- 2. Resolve container version ------------------------------------------
  local container_version
  if [[ -n "$build" ]]; then
    echo "Using explicit container version from --build ..."
    container_version="$build"
  else
    echo "Fetching latest container version for branch=$branch ..."
    container_version=$(curl -fsSL "$VERSION_API?branch=$branch" \
      | python3 -c "import sys,json; print(json.load(sys.stdin)['latest_container_version'])")
  fi
  [[ -n "$container_version" ]] || { echo "Error: empty latest_container_version" >&2; return 1; }
  echo "  container_version: $container_version"
  echo

  # ---- 3. Fetch image tags ----------------------------------------------------
  echo "Fetching docker tags for query_version=$container_version ..."
  local tags_json
  tags_json=$(mktemp)
  curl -fsSL "$TAGS_API?query_version=$container_version" -o "$tags_json"
  echo "  tags JSON saved to $tags_json"
  echo

  # ---- 4. Patch the YAML ------------------------------------------------------
  local ts
  ts=$(date -u +%Y%m%dT%H%M%SZ)
  cp "$yaml" "$yaml.bak.$ts"
  echo "Backup: $yaml.bak.$ts"

  python3 "$SCRIPT_DIR/lib/jfrog_yaml_patch.py" \
    "$yaml" "$tags_json" "$container_version" "$registry" "$branch"
  rm -f "$tags_json"

  echo
  echo "Diff (truncated):"
  diff "$yaml.bak.$ts" "$yaml" | head -60 || true
  echo

  # ---- 5. Apply ---------------------------------------------------------------
  if [[ "$do_apply" -eq 1 ]]; then
    echo "Applying ..."
    KUBECONFIG="$kubeconfig" kubectl apply -f "$yaml"
    # Resolved after the apply so this also works when the manifest just created
    # the CR. See resolve-ns.sh for why the name cannot be assumed.
    cr_name=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1
    echo
    echo "Status:"
    KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
      -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,CTRL:.status.controllerState,GEN:.metadata.generation,INSTGEN:.status.installedGeneration
    echo
    echo "Watch with:"
    echo "  KUBECONFIG=$kubeconfig kubectl get mstrenvironment $cr_name -n $ns -w"
  else
    echo "YAML patched (no apply). Apply manually with:"
    echo "  KUBECONFIG=$kubeconfig kubectl apply -f $yaml"
  fi
}

main "$@"
