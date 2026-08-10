#!/usr/bin/env bash
# Exact recreated-spec and named-secret verification.

secret_name_file() { printf '%s/secret-names.required\n' "$1"; }

capture_required_secret_names() { # $1=output dir $2=rendered CR $3=standard secret names...
  local out_dir="$1" manifest="$2" file name; shift 2
  file=$(secret_name_file "$out_dir")
  { printf '%s\n' "$@"; python3 "$SCRIPT_DIR/lib/nfs-secret-retention.py" "$manifest"; } \
    | sed '/^$/d' | sort -u > "$file" || die "Could not collect required Secret names"
  while IFS= read -r name; do
    kc get secret "$name" >/dev/null 2>&1 || die "Required Secret is missing before deletion: $name"
  done < "$file"
  log "Captured and verified $(wc -l < "$file" | tr -d ' ') required Secret names"
}

verify_required_secret_names() { # $1=output dir $2=stage
  local file name stage="$2"
  file=$(secret_name_file "$1")
  [[ -f "$file" ]] || die "Required Secret-name inventory is missing"
  while IFS= read -r name; do
    kc get secret "$name" >/dev/null 2>&1 || die "Required Secret is missing $stage: $name"
  done < "$file"
  log "Verified required Secret names $stage"
}

verify_recreated_spec() { # $1=captured CR $2=recreated CR
  python3 - "$1" "$2" <<'PY'
import json, sys
def normalized(path):
    spec = json.load(open(path))["spec"]
    pvc = spec.get("persistentVolumeClaimSpecOverrides", {})
    spec.pop("restoreFrom", None)
    spec.pop("internalRevision", None)
    pvc.pop("storageClassName", None)
    return spec
if normalized(sys.argv[1]) != normalized(sys.argv[2]): sys.exit(1)
PY
}

verify_recreated_retention() { # $1=output dir $2=cr name
  local out_dir="$1" cr_name="$2"
  kc get mstrenvironment "$cr_name" -o json > "$out_dir/cr.recreated.json" || die "Could not read recreated CR for spec retention verification"
  verify_recreated_spec "$out_dir/cr.current.json" "$out_dir/cr.recreated.json" || die "Recreated CR spec differs from captured spec"
  verify_required_secret_names "$out_dir" "after recreation"
  log "Verified recreated CR spec and required Secret names"
}
