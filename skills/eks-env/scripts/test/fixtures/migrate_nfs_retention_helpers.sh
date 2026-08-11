#!/usr/bin/env bash

fixture_plugin_label() {
  if [[ "$*" == *"/data/plugins"* ]]; then echo canonical
  elif [[ "$*" == *"-library-"* ]]; then echo library
  elif [[ "$*" == *"-mobile-"* ]]; then echo mobile
  else echo biweb
  fi
}

fixture_plugin_source() {
  local label="$1"
  [[ "$label" == canonical ]] && echo "$STATE/source-canonical/plugins" \
    || echo "$STATE/source-$label/plugins"
}

fixture_emit_plugin_manifest() {
  local root
  root=$(fixture_plugin_source "$1")
  (
    cd "$root" || exit 1
    find . -print0 | sort -z | while IFS= read -r -d '' path; do
      if [[ -L "$path" ]]; then printf 'LINK %s -> %s\n' "$path" "$(readlink "$path")"
      elif [[ -d "$path" ]]; then printf 'DIR %s\n' "$path"
      elif [[ -f "$path" ]]; then printf 'FILE %s %s\n' "$(sha256sum "$path" | awk '{print $1}')" "$path"
      fi
    done
  )
}

fixture_apply_plugins() {
  local label source target
  label=$(fixture_plugin_label "$*"); source=$(fixture_plugin_source "$label")
  target="$STATE/restored-$label"; rm -rf "$target"; mkdir -p "$target"
  cp -R "$source" "$target/plugins"
}
