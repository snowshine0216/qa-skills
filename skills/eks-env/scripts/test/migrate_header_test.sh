#!/usr/bin/env bash
# Regression test: header.tsv must always have the canonical 10-column layout.
# Guards against the cainb incident where eks_kubeconfig column was added after
# a run had already started, leaving the rollback recipe with an empty kubeconfig.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-from-tanzu.sh"
REPO_ROOT="$(cd "$HERE/../../../.." && pwd)"
export QA_SKILLS_MAIN_ROOT="${QA_SKILLS_MAIN_ROOT:-$REPO_ROOT}"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

CANONICAL_COLUMNS="alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id	eks_kubeconfig"
CANONICAL_COUNT=10

# Run --dry-run with a kubectl stub so header.tsv is written without real clusters.
STUB_DIR=$(mktemp -d)
cat > "$STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"cluster-info"*)               echo "Kubernetes control plane is running at https://10.16.34.50:6443"; exit 0;;
  *"--context"*"get ns"*)         echo "namespace1"; exit 0;;
  *"get pods -o name"*)           echo "pod/mstr-env-xyd9e-iserver-0"; exit 0;;
  *"exec"*"cat"*"library/config/configOverride.properties")
                                  printf "iserver.default.hostname=placeholder\n"; exit 0;;
  *"exec"*"cat"*"library-wa-default"*)
                                  printf "iserver.default.hostname=placeholder\n"; exit 0;;
  *"exec -i"*)                    exit 0;;
  *)                              exit 0;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

# Use fixture configOverride files if available; otherwise the stub returns minimal content above.
FIXTURE_DIR="$HERE/fixtures/jlonq"
if [[ -d "$FIXTURE_DIR" ]]; then
  cat > "$STUB_DIR/kubectl" <<EOF
#!/usr/bin/env bash
case "\$*" in
  *"cluster-info"*)               echo "Kubernetes control plane is running at https://10.16.34.50:6443"; exit 0;;
  *"--context"*"get ns"*)         echo "namespace1"; exit 0;;
  *"get pods -o name"*)           echo "pod/mstr-env-xyd9e-iserver-0"; exit 0;;
  *"exec"*"cat"*"library/config/configOverride.properties")
                                  cat "$FIXTURE_DIR/tanzu-source/configOverride.properties"; exit 0;;
  *"exec"*"cat"*"library-wa-default"*)
                                  cat "$FIXTURE_DIR/eks-current/configOverride.properties"; exit 0;;
  *"exec -i"*)                    exit 0;;
  *)                              exit 0;;
esac
EOF
  chmod +x "$STUB_DIR/kubectl"
fi

RUN_OUT="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq"
PATH="$STUB_DIR:$PATH" "$ENTRY" jlonq --dry-run --yes >/dev/null 2>&1 || true

HEADER_TSV="$RUN_OUT/header.tsv"

# Test 1: header.tsv exists after --dry-run
if [[ -f "$HEADER_TSV" ]]; then
  note "PASS header.tsv exists after --dry-run"
else
  note "FAIL header.tsv missing after --dry-run"
  rm -rf "$STUB_DIR" "$RUN_OUT"
  echo; echo "summary: $pass passed, $fail failed"; exit $fail
fi

# Test 2: header row has exactly 10 columns
header_line=$(head -1 "$HEADER_TSV")
col_count=$(echo "$header_line" | awk -F'\t' '{print NF}')
if [[ "$col_count" -eq $CANONICAL_COUNT ]]; then
  note "PASS header.tsv has $CANONICAL_COUNT columns"
else
  note "FAIL header.tsv has $col_count columns (want $CANONICAL_COUNT)"
fi

# Test 3: column names match canonical order exactly
if [[ "$header_line" == "$CANONICAL_COLUMNS" ]]; then
  note "PASS header.tsv column names match canonical layout"
else
  note "FAIL header.tsv columns differ from canonical"
  echo "  got:  $header_line"
  echo "  want: $CANONICAL_COLUMNS"
fi

# Test 4: data row has same number of columns as header
data_line=$(awk 'NR==2' "$HEADER_TSV")
data_col_count=$(echo "$data_line" | awk -F'\t' '{print NF}')
if [[ "$data_col_count" -eq $col_count ]]; then
  note "PASS header.tsv data row has same column count as header ($data_col_count)"
else
  note "FAIL header.tsv data row has $data_col_count columns but header has $col_count"
fi

# Test 5: eks_kubeconfig column (col 10) is present and non-empty
eks_kubeconfig_val=$(awk -F'\t' 'NR==2 {print $10}' "$HEADER_TSV")
if [[ -n "$eks_kubeconfig_val" ]]; then
  note "PASS header.tsv eks_kubeconfig (col 10) is non-empty"
else
  note "FAIL header.tsv eks_kubeconfig (col 10) is empty — rollback recipe will be broken"
fi

# Cleanup
rm -rf "$STUB_DIR" "$RUN_OUT"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
