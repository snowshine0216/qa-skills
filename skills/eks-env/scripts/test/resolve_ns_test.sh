#!/usr/bin/env bash
# Unit tests for resolve-ns.sh
#
# Covers the two pure-ish units:
#   1. `resolve_ns`      — alias | namespace -> namespace  (no cluster access)
#   2. `resolve_cr_name` — namespace -> the CR's real metadata.name (kubectl stubbed)
#
# `resolve_cr_name` exists because 45 of 76 MstrEnvironment CRs on the cluster are
# NOT named after their namespace (osk33's CR is `mci-osk33-dev`), so every
# `kubectl get mstrenvironment <ns> -n <ns>` call site was broken for them.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTRY="$HERE/../resolve-ns.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

assert_eq() {
  local got="$1" want="$2" label="$3"
  if [[ "$got" == "$want" ]]; then
    note "PASS $label"
  else
    note "FAIL $label -> got '$got', want '$want'"
  fi
}

# shellcheck source=../resolve-ns.sh
source "$ENTRY"

# --- 1. resolve_ns: aliases still map -----------------------------------------
assert_eq "$(resolve_ns u6btx)" "env-ar1sr7v6ys5jhq96" "alias u6btx -> namespace"
assert_eq "$(resolve_ns osk33)" "env-sjqgjxjkk9az583p" "alias osk33 -> namespace"
assert_eq "$(resolve_ns ywtn)"  "env-9u04tp2pe646y7ag" "alias typo-variant ywtn still maps"

# --- 2. resolve_ns: a full namespace resolves to itself -----------------------
assert_eq "$(resolve_ns env-ar1sr7v6ys5jhq96)" "env-ar1sr7v6ys5jhq96" "namespace -> itself"

# --- 3. resolve_ns stays STRICT: unknown input fails before any cluster touch --
# This is a deliberate guard, not an oversight. migrate-nfs.sh deletes a whole
# environment, so a mistyped alias must fail here rather than one step later at
# the kubeconfig check. Passing arbitrary namespaces through would buy nothing
# anyway: every caller also needs $EKS_DIR/<ns>.kubeconfig, which only exists
# for envs that have been through gen-kubeconfig.sh.
for bogus in bogus-alias notarealalias env-yi0xg96n 'Not_A_Namespace!'; do
  out=$(resolve_ns "$bogus" 2>&1) && rc=0 || rc=$?
  if [[ $rc -ne 0 && "$out" == *"unknown namespace or alias"* ]]; then
    note "PASS unknown input '$bogus' rejected by resolve_ns"
  else
    note "FAIL unknown input '$bogus' rejected by resolve_ns -> rc=$rc out='$out'"
  fi
done
out=$(resolve_ns 'bogus-alias' 2>&1) || true
if [[ "$out" == *"u6btx"* ]]; then
  note "PASS unknown-input error lists valid aliases"
else
  note "FAIL unknown-input error lists valid aliases -> got '$out'"
fi

# --- 5. resolve_cr_name: stub kubectl -----------------------------------------
STUB_DIR="$(mktemp -d)"
trap 'rm -rf "$STUB_DIR"' EXIT
make_kubectl_stub() {
  # $1 = what `kubectl get mstrenvironment ... -o jsonpath=...` should print
  cat > "$STUB_DIR/kubectl" <<EOF
#!/usr/bin/env bash
printf '%s' '$1'
exit 0
EOF
  chmod +x "$STUB_DIR/kubectl"
}

# 5a. CR name differs from the namespace (the osk33 shape)
make_kubectl_stub "mci-osk33-dev"
assert_eq "$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-sjqgjxjkk9az583p)" \
  "mci-osk33-dev" "resolve_cr_name returns a CR name that differs from the namespace"

# 5b. CR name equals the namespace (the common shape)
make_kubectl_stub "env-ar1sr7v6ys5jhq96"
assert_eq "$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-ar1sr7v6ys5jhq96)" \
  "env-ar1sr7v6ys5jhq96" "resolve_cr_name returns the namespace when they match"

# 5c. no CR in the namespace -> non-zero, message names the namespace
make_kubectl_stub ""
out=$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-gone 2>&1) && rc=0 || rc=$?
if [[ $rc -ne 0 ]]; then
  note "PASS resolve_cr_name errors when no CR exists"
else
  note "FAIL resolve_cr_name errors when no CR exists -> got rc=0, out='$out'"
fi
if [[ "$out" == *"env-gone"* ]]; then
  note "PASS resolve_cr_name error names the namespace"
else
  note "FAIL resolve_cr_name error names the namespace -> got '$out'"
fi

# 5d. a CR name is never silently empty
make_kubectl_stub "   "
out=$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-blank 2>&1) && rc=0 || rc=$?
if [[ $rc -ne 0 ]]; then
  note "PASS resolve_cr_name treats whitespace-only output as missing"
else
  note "FAIL resolve_cr_name treats whitespace-only output as missing -> got rc=0, out='$out'"
fi

# 5e. a kubectl FAILURE must not be reported as "no CR" — an expired token or an
#     unreachable API server is fixable and must say so.
cat > "$STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
echo "error: You must be logged in to the server (Unauthorized)" >&2
exit 1
EOF
chmod +x "$STUB_DIR/kubectl"
out=$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-authfail 2>&1) && rc=0 || rc=$?
if [[ $rc -ne 0 && "$out" == *"cannot list MstrEnvironment"* ]]; then
  note "PASS kubectl failure is distinguished from a missing CR"
else
  note "FAIL kubectl failure is distinguished from a missing CR -> rc=$rc out='$out'"
fi
if [[ "$out" == *"Unauthorized"* ]]; then
  note "PASS kubectl's own error text is preserved"
else
  note "FAIL kubectl's own error text is preserved -> got '$out'"
fi

# 5f. two CRs in one namespace -> refuse to guess (migrate-nfs.sh would DELETE it)
make_kubectl_stub "env-one env-two"
out=$(PATH="$STUB_DIR:$PATH" resolve_cr_name env-double 2>&1) && rc=0 || rc=$?
if [[ $rc -ne 0 && "$out" == *"refusing to guess"* ]]; then
  note "PASS refuses to guess when a namespace holds 2 CRs"
else
  note "FAIL refuses to guess when a namespace holds 2 CRs -> rc=$rc out='$out'"
fi

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
