#!/usr/bin/env bash
# resolve-ns.sh — source this file to get the resolve_ns function
# Resolves short aliases to full namespace names.
#
# Usage: source skills/eks-env/scripts/resolve-ns.sh
#        ns=$(resolve_ns u6btx)

resolve_ns() {
  local input="$1"
  local resolved=""
  case "$input" in
    u6btx|env-ar1sr7v6ys5jhq96) resolved="env-ar1sr7v6ys5jhq96" ;;
    pq2sm|env-h3j8i7mvvjo85j7g) resolved="env-h3j8i7mvvjo85j7g" ;;
    v85h4|env-mdhjqg9uxfde763c) resolved="env-mdhjqg9uxfde763c" ;;
    *) echo "Error: unknown namespace or alias '$input'. Valid aliases: u6btx, pq2sm, v85h4" >&2; return 1 ;;
  esac
  echo "$resolved"
}
