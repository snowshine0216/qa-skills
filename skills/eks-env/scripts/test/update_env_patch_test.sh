#!/usr/bin/env bash
# Unit tests for update-env.sh's live-CR patch fallback.
#
# When $EKS_DIR/<ns>.yaml is absent, update-env.sh patches the live CR instead of
# failing. That path is the only non-mechanical part of the CR-name change and
# the only one that mutates a CR spec, so it is exercised here against a stubbed
# kubectl rather than a real cluster.
#
# Asserts: the CR name is the RESOLVED one (not the namespace), the namespace
# flag is still the namespace, the operator's field-manager is reused, and the
# JSON patch is valid and correct for all three flag combinations.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTRY="$HERE/../update-env.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
EKS="$TMP/eks"; STUB="$TMP/bin"
mkdir -p "$EKS" "$STUB"

# osk33's namespace, with a kubeconfig but deliberately NO .yaml manifest — the
# exact shape that made `eks-update osk33` impossible before this change.
NS=env-sjqgjxjkk9az583p
touch "$EKS/$NS.kubeconfig"

cat > "$STUB/kubectl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"get mstrenvironment"*"jsonpath={.items[*].metadata.name}"*)
    echo "mci-osk33-dev"; exit 0 ;;
  *"patch mstrenvironment"*)
    printf '%s\n' "$*" >> "$PATCH_LOG"; exit 0 ;;
  *"get mstrenvironment"*)
    echo "RUNNING"; exit 0 ;;
esac
exit 0
EOF
chmod +x "$STUB/kubectl"

run_update() {   # $@ = flags; echoes the recorded patch invocation
  : > "$TMP/patch.log"
  PATCH_LOG="$TMP/patch.log" EKS_DIR="$EKS" PATH="$STUB:$PATH" \
    bash "$ENTRY" "$NS" "$@" >"$TMP/out.txt" 2>&1
  cat "$TMP/patch.log"
}

# --- 1. --revision only -------------------------------------------------------
inv=$(run_update --revision 81)
if [[ "$inv" == *"patch mstrenvironment mci-osk33-dev"* ]]; then
  note "PASS patch targets the RESOLVED CR name, not the namespace"
else
  note "FAIL patch targets the resolved CR name -> got '$inv'"
fi
if [[ "$inv" == *"-n $NS"* ]]; then
  note "PASS patch still passes the namespace to -n"
else
  note "FAIL patch still passes the namespace to -n -> got '$inv'"
fi
if [[ "$inv" == *"--field-manager=fabric8-kubernetes-client"* ]]; then
  note "PASS patch reuses the operator's field manager"
else
  note "FAIL patch reuses the operator's field manager -> got '$inv'"
fi

extract_json() { sed -E 's/.*--patch //; s/ *$//' <<<"$1"; }

json=$(extract_json "$inv")
if printf '%s' "$json" | python3 -c 'import json,sys; json.load(sys.stdin)' 2>/dev/null; then
  note "PASS --revision produces valid JSON"
else
  note "FAIL --revision produces valid JSON -> got '$json'"
fi
got=$(printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin)["spec"]; print(sorted(d.items()))' 2>/dev/null)
if [[ "$got" == "[('internalRevision', '81')]" ]]; then
  note "PASS --revision patches only internalRevision"
else
  note "FAIL --revision patches only internalRevision -> got '$got'"
fi

# --- 2. --version only --------------------------------------------------------
json=$(extract_json "$(run_update --version 26.08)")
got=$(printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin)["spec"]; print(sorted(d.items()))' 2>/dev/null)
if [[ "$got" == "[('microstrategyVersion', '26.08')]" ]]; then
  note "PASS --version patches only microstrategyVersion"
else
  note "FAIL --version patches only microstrategyVersion -> got '$got'"
fi

# --- 3. both ------------------------------------------------------------------
json=$(extract_json "$(run_update --version 26.08 --revision 81)")
got=$(printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin)["spec"]; print(sorted(d.items()))' 2>/dev/null)
if [[ "$got" == "[('internalRevision', '81'), ('microstrategyVersion', '26.08')]" ]]; then
  note "PASS both flags patch both fields"
else
  note "FAIL both flags patch both fields -> got '$got'"
fi

# --- 4. a quote in a value must not inject extra spec keys --------------------
json=$(extract_json "$(run_update --version 'x","imageRegistry":"evil')")
keys=$(printf '%s' "$json" | python3 -c 'import json,sys; print(sorted(json.load(sys.stdin)["spec"].keys()))' 2>/dev/null)
if [[ "$keys" == "['microstrategyVersion']" ]]; then
  note "PASS a quoted value cannot inject additional spec keys"
else
  note "FAIL a quoted value cannot inject additional spec keys -> got keys=$keys json='$json'"
fi

# --- 5. the YAML path is untouched when a manifest DOES exist -----------------
printf 'spec:\n  microstrategyVersion: "26.07"\n' > "$EKS/$NS.yaml"
: > "$TMP/patch.log"
PATCH_LOG="$TMP/patch.log" EKS_DIR="$EKS" PATH="$STUB:$PATH" \
  bash "$ENTRY" "$NS" --version 26.08 >"$TMP/out2.txt" 2>&1
if [[ ! -s "$TMP/patch.log" ]] && grep -q "Applying" "$TMP/out2.txt"; then
  note "PASS an existing manifest still takes the apply path (no patch)"
else
  note "FAIL an existing manifest still takes the apply path -> patch.log='$(cat "$TMP/patch.log")'"
fi
rm -f "$EKS/$NS.yaml"

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
