#!/usr/bin/env bash
# The registered base a TLA+ module is written on, found from its EXTENDS line through registry.json (beside this
# file; QA_MODELS_REGISTRY overrides it). The base module itself resolves to its own surface.
# Usage: source resolve-base.sh; models_resolve_base <Module.tla> || exit 2
# Sets BASE_ID, BASE_DIR (absolute), BASE_MODULE, BASE_VIEW, BASE_STATUS and BASE_CONTRACT. A candidate base
# resolves with a warning on stderr (backtests only; plans use active bases). No base, more than one base or a bad
# registry: a message on stderr and status 2. NODE overrides the node binary.
_RESOLVE_HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

models_resolve_base() {
  local line
  line="$("${NODE:-node}" "$_RESOLVE_HERE/../../scripts/resolve-base.mjs" "$1")" || return 2
  # shellcheck disable=SC2034  # the caller reads them
  IFS=$'\t' read -r BASE_ID BASE_DIR BASE_MODULE BASE_VIEW BASE_STATUS BASE_CONTRACT <<<"$line"
  [ -n "${BASE_CONTRACT:-}" ] || { echo "resolve-base: unreadable resolver output: $line" >&2; return 2; }
}
