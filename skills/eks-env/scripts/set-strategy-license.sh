#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"
SECRET_FIELD_MANAGER="${SECRET_FIELD_MANAGER:-user-eks-env-strategy-license}"
CR_FIELD_MANAGER="fabric8-kubernetes-client"

usage() { echo "Usage: $(basename "$0") <alias> [--dry-run] [--verify-only] [--allow-status-override]" >&2; }
config_root() {
  [[ -z "${QA_SKILLS_MAIN_ROOT:-}" ]] || { printf '%s' "$QA_SKILLS_MAIN_ROOT"; return 0; }
  dirname "$(git -C "$REPO_ROOT" rev-parse --path-format=absolute --git-common-dir)"
}
load_license() {
  local root; root=$(config_root) || return 1
  node --input-type=module -e 'const {loadDotenv,mergeConfig,requireConfig}=await import(process.argv[1]);process.stdout.write(requireConfig(mergeConfig(process.env,loadDotenv(".env",{root:process.argv[2]})),"STRATEGY_LIC"))' "$REPO_ROOT/lib/env.mjs" "$root"
}
fingerprint() { printf '%s' "$1" | shasum -a 256 | awk '{print $1}'; }
get_cr() { kubectl --kubeconfig "$1" get mstrenvironment "$2" -n "$3" -o json; }
get_status() { kubectl --kubeconfig "$1" get mstrenvironment "$2" -n "$3" -o jsonpath='{.status.controllerState}|{.status.environmentStatus}'; }
attempts() { [[ "${1:-}" =~ ^[1-9][0-9]*$ ]] && printf '%s' "$1" || printf '%s' "$2"; }

apply_secret() {
  printf '%s' "$1" | kubectl --kubeconfig "$3" create secret generic "$2" -n "$4" --from-file=license=/dev/stdin --dry-run=client -o yaml \
    | kubectl --kubeconfig "$3" apply --server-side --field-manager="$SECRET_FIELD_MANAGER" -f - || return 1
}

patch_from_cr() {
  local prior_json="$1" precondition_json="$2" secret="$3" kubeconfig="$4" cr="$5" ns="$6" status="$7"
  printf '%s\0%s' "$prior_json" "$precondition_json" | node --input-type=module -e '
    const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk)
    const data=Buffer.concat(chunks), splitAt=data.indexOf(0), priorJson=data.subarray(0,splitAt).toString(), preconditionJson=data.subarray(splitAt+1).toString(), prior=JSON.parse(priorJson).spec||{}, current=preconditionJson?JSON.parse(preconditionJson):null, next={licenseSecret:process.argv[1],license:""}
    if(process.argv[1]==="__ROLLBACK__")for(const key of ["licenseSecret","license"])next[key]=Object.hasOwn(prior,key)?prior[key]:null
    const body={spec:next};if(current?.metadata?.resourceVersion)body.metadata={resourceVersion:current.metadata.resourceVersion};if(process.argv[2]==="yes")body.status={controllerState:"RUNNING",environmentStatus:"RUNNING",serviceStatuses:null}
    process.stdout.write(JSON.stringify(body))
  ' "$secret" "$status" | kubectl --kubeconfig "$kubeconfig" patch mstrenvironment "$cr" -n "$ns" --field-manager="$CR_FIELD_MANAGER" --type=merge --patch-file=/dev/stdin || return 1
}

status_from_cr() {
  printf '%s' "$1" | node --input-type=module -e '
    let data="";for await(const chunk of process.stdin)data+=chunk
    const status=JSON.parse(data).status||{};process.stdout.write(`${status.controllerState||""}|${status.environmentStatus||""}`)
  '
}

spec_is_desired() {
  printf '%s' "$1" | node --input-type=module -e '
    let data="";for await(const chunk of process.stdin)data+=chunk
    const spec=JSON.parse(data).spec||{};process.exit(spec.licenseSecret===process.argv[1]&&spec.license===""?0:1)
  ' "$2"
}

spec_matches_original() {
  printf '%s\0%s' "$1" "$2" | node --input-type=module -e '
    const chunks=[];for await(const chunk of process.stdin)chunks.push(chunk)
    const data=Buffer.concat(chunks), splitAt=data.indexOf(0), originalJson=data.subarray(0,splitAt).toString(), restoredJson=data.subarray(splitAt+1).toString(), original=JSON.parse(originalJson).spec||{}, restored=JSON.parse(restoredJson).spec||{}
    const same=["licenseSecret","license"].every(key=>Object.hasOwn(original,key)===Object.hasOwn(restored,key)&&original[key]===restored[key]);process.exit(same?0:1)
  '
}

wait_generation() {
  local pair
  for _ in $(seq 1 "$(attempts "${LICENSE_GENERATION_ATTEMPTS:-}" 120)"); do
    pair=$(kubectl --kubeconfig "$1" get mstrenvironment "$2" -n "$3" -o jsonpath='{.metadata.generation}|{.status.installedGeneration}') || return 1
    [[ "$pair" == *'|'* && -n "${pair%%|*}" && "${pair%%|*}" == "${pair##*|}" ]] && return 0
    sleep "${WAIT_SECONDS:-5}"
  done
  return 1
}

runtime_fingerprint() {
  kubectl --kubeconfig "$1" get secret "$3" -n "$2" -o jsonpath='{.data.licensekey}' \
    | node --input-type=module -e 'import{createHash}from"node:crypto";let data="";for await(const x of process.stdin)data+=x;process.stdout.write(data?createHash("sha256").update(Buffer.from(data,"base64")).digest("hex"):"")'
}

eligible_statefulset() {
  kubectl --kubeconfig "$1" get statefulset -n "$2" -o jsonpath='{range .items[*]}{.metadata.name}|{.spec.template.spec.volumes[?(@.name=="license-volume")].secret.secretName}|{.spec.replicas}{"\n"}{end}' \
    | awk -F'|' '$1 ~ /-iserver$/ && $2 != "" { match_count += 1; candidate = $0 } END { if (match_count == 1) print candidate; else if (match_count > 1) exit 1 }'
}

valid_replicas() { [[ "$1" =~ ^[1-9][0-9]*$ ]]; }

wait_statefulset_reference() {
  local kubeconfig="$1" ns="$2" wanted="$3" sts runtime replicas pair actual
  for _ in $(seq 1 "$(attempts "${LICENSE_REFERENCE_ATTEMPTS:-}" 120)"); do
    pair=$(eligible_statefulset "$kubeconfig" "$ns") || return 1
    sts="${pair%%|*}"; runtime="${pair#*|}"; runtime="${runtime%%|*}"; replicas="${pair##*|}"
    if [[ -n "$pair" ]] && valid_replicas "$replicas"; then
      actual=$(runtime_fingerprint "$kubeconfig" "$ns" "$runtime") || return 1
    fi
    if [[ -n "$pair" ]] && valid_replicas "$replicas" && [[ "$actual" == "$wanted" ]]; then
      printf '%s|%s|%s' "$sts" "$runtime" "$replicas"
      return 0
    fi
    sleep "${WAIT_SECONDS:-5}"
  done
  return 1
}

first_container_name() {
  kubectl --kubeconfig "$1" get pod "$2" -n "$3" -o jsonpath='{.spec.containers[0].name}'
}

mounted_license_fingerprint() {
  kubectl --kubeconfig "$1" exec -n "$2" "$3" -c "$4" -- sha256sum /opt/mstr/MicroStrategy/license/licensekey | awk '{print $1}'
}

wait_mounted_license_fingerprint() {
  local kubeconfig="$1" ns="$2" pod="$3" container="$4" wanted="$5" mounted
  for _ in $(seq 1 "$(attempts "${LICENSE_MOUNT_ATTEMPTS:-}" 120)"); do
    mounted=$(mounted_license_fingerprint "$kubeconfig" "$ns" "$pod" "$container") || return 1
    [[ "$mounted" == "$wanted" ]] && return 0
    sleep "${WAIT_SECONDS:-5}"
  done
  return 1
}

verify_replica_mounts() {
  local kubeconfig="$1" ns="$2" sts="$3" replicas="$4" wanted="$5" ordinal pod container
  for ordinal in $(seq 0 $((replicas - 1))); do
    pod="${sts}-${ordinal}"
    container=$(first_container_name "$kubeconfig" "$pod" "$ns") || return 1
    [[ -n "$container" ]] || return 1
    wait_mounted_license_fingerprint "$kubeconfig" "$ns" "$pod" "$container" "$wanted" || return 1
  done
}

verify_license() {
  local kubeconfig="$1" cr="$2" ns="$3" secret="$4" wanted="$5" sts spec pair replicas
  spec=$(kubectl --kubeconfig "$kubeconfig" get mstrenvironment "$cr" -n "$ns" -o jsonpath='{.spec.licenseSecret}|{.spec.license}') || return 1
  [[ "$spec" == "$secret|" ]] || return 1
  wait_generation "$kubeconfig" "$cr" "$ns" || return 1
  pair=$(wait_statefulset_reference "$kubeconfig" "$ns" "$wanted") || return 1; sts="${pair%%|*}"; replicas="${pair##*|}"
  kubectl --kubeconfig "$kubeconfig" rollout status "statefulset/$sts" -n "$ns" --timeout=10m || return 1
  verify_replica_mounts "$kubeconfig" "$ns" "$sts" "$replicas" "$wanted"
}

set_strategy_license() {
  local target="${1:-}" dry=0 verify=0 override=0 arg license hash ns kubeconfig cr status cr_json rollback_json secret patch_status
  shift || true; [[ -n "$target" ]] || { usage; return 1; }
  for arg in "$@"; do case "$arg" in --dry-run) dry=1;; --verify-only) verify=1;; --allow-status-override) override=1;; *) usage; return 1;; esac; done
  [[ $dry -eq 0 || $verify -eq 0 ]] || { echo 'Error: --dry-run and --verify-only cannot be combined' >&2; return 1; }
  license=$(load_license) || { echo 'Error: STRATEGY_LIC is required' >&2; return 1; }; hash=$(fingerprint "$license")
  ns=$(resolve_ns "$target") || return 1; kubeconfig="$EKS_DIR/$ns.kubeconfig"; [[ -f "$kubeconfig" ]] || { echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; }
  cr=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1; secret="strategy-license-${hash:0:12}"
  printf '[%s] CR: %s; desired license fingerprint: %s\n' "$ns" "$cr" "${hash:0:12}"
  [[ $dry -eq 0 ]] || { printf '[%s] DRY RUN: would apply %s and set spec.licenseSecret\n' "$ns" "$secret"; return 0; }
  [[ $verify -eq 0 ]] || { verify_license "$kubeconfig" "$cr" "$ns" "$secret" "$hash"; return $?; }
  status=$(get_status "$kubeconfig" "$cr" "$ns") || return 1; [[ "$status" == RUNNING'|'RUNNING ]] || [[ $override -eq 1 ]] || { echo "Error: environment is not RUNNING ($status)" >&2; return 1; }
  cr_json=$(get_cr "$kubeconfig" "$cr" "$ns") || return 1; apply_secret "$license" "$secret" "$kubeconfig" "$ns" || return 1
  patch_status=$([[ "$status" == RUNNING'|'RUNNING ]] && printf no || printf yes)
  patch_from_cr "$cr_json" '' "$secret" "$kubeconfig" "$cr" "$ns" "$patch_status" || return 1
  verify_license "$kubeconfig" "$cr" "$ns" "$secret" "$hash" && return 0
  echo "[$ns] verification failed; restoring prior license reference" >&2
  rollback_json=$(get_cr "$kubeconfig" "$cr" "$ns") || return 1
  spec_is_desired "$rollback_json" "$secret" || { echo "[$ns] refusing rollback: concurrent license change detected" >&2; return 1; }
  status=$(status_from_cr "$rollback_json") || return 1
  patch_status=$([[ "$status" == RUNNING'|'RUNNING ]] && printf no || printf yes)
  patch_from_cr "$cr_json" "$rollback_json" __ROLLBACK__ "$kubeconfig" "$cr" "$ns" "$patch_status" || { echo "[$ns] rollback patch failed" >&2; return 1; }
  wait_generation "$kubeconfig" "$cr" "$ns" || { echo "[$ns] rollback generation did not converge" >&2; return 1; }
  spec_matches_original "$cr_json" "$(get_cr "$kubeconfig" "$cr" "$ns")" || { echo "[$ns] rollback spec did not restore" >&2; return 1; }
  return 1
}

set_strategy_license "$@"
