#!/usr/bin/env bash
# Regression test: migrate-nfs.sh must capture the Web/Library visualization
# plugins during its state-capture phase, because the mstrbak restore does NOT
# repopulate them onto the new PVC (they live at
#   <REL>/library/webapps/library-wa-default/plugins  (library pod)
#   <REL>/web/webapps/web-wa-default/plugins           (biweb pod)
# bind-mounted to each pod's /usr/local/tomcat/webapps/0/plugins).
#
# Guards against the "restore drops plugins" gap: a fresh env on the new NFS
# would otherwise come up with only image-default plugins, silently losing every
# custom/community viz (Sankey, GanttChart, AutoNarratives, ...).
#
# Runs migrate-nfs.sh --dry-run with kubectl/aws/curl stubs so no real cluster
# is touched; the dry-run stops right after the capture + render + plan print,
# before any destructive action. Asserts both plugin tarballs were written and
# are valid gzip streams.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

ALIAS="pq2sm"                       # resolve-ns maps this to a known namespace
NS="env-h3j8i7mvvjo85j7g"           # pq2sm's namespace
TO_SC="nfs-client-provisioner-storage-class-105"

TMP=$(mktemp -d)
EKS_DIR="$TMP/eks"
mkdir -p "$EKS_DIR"
: > "$EKS_DIR/$NS.kubeconfig"       # existence check only

# ---- stub kubectl -----------------------------------------------------------
STUB="$TMP/bin"
mkdir -p "$STUB"
cat > "$STUB/kubectl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"get mstrenvironment"*"-o json"*)
    cat <<'JSON'
{"apiVersion":"cloud.microstrategy.com/v1","kind":"MstrEnvironment",
 "metadata":{"name":"env-h3j8i7mvvjo85j7g","namespace":"env-h3j8i7mvvjo85j7g"},
 "spec":{"microstrategyVersion":"26.07","dnsEntry":"mci-pq2sm-dev.example",
   "persistentVolumeClaimSpecOverrides":{"storageClassName":"nfs-client-provisioner-storage-class",
     "resources":{"requests":{"storage":100}}}},
 "status":{"environmentStatus":"RUNNING"}}
JSON
    exit 0 ;;
  *"get mstrenvironment"*"dnsEntry"*)   echo "mci-pq2sm-dev.example"; exit 0 ;;
  *"get pvc -o name"*)
    echo "persistentvolumeclaim/mstr-env-test-persistent-storage"
    echo "persistentvolumeclaim/mstr-env-test-worker-node-persistent-storage"
    exit 0 ;;
  *"get pvc"*"storageClassName"*)       echo "nfs-client-provisioner-storage-class"; exit 0 ;;
  *"get pvc"*"volumeName"*)             echo "pvc-testvol-0001"; exit 0 ;;
  *"get svc"*"ingressgateway"*)         echo "10.16.34.25"; exit 0 ;;
  *"get pods -o name"*)
    echo "pod/mstr-env-test-iserver-0"
    echo "pod/mstr-env-test-library-58b54cb6bc-smtm6"
    echo "pod/mstr-env-test-biweb-86b8c5dd47-5nm88"
    exit 0 ;;
  *"containers[0].name"*)               echo "ctr"; exit 0 ;;
  *"tar czf -"*"plugins"*)              printf 'PLUGINDATA' | gzip -c; exit 0 ;;
  *"ls -A"*"plugins"*)                  echo "Sankey"; exit 0 ;;
  *"exec"*"odbc.ini"*)                  echo "[ODBC]"; exit 0 ;;
  *"exec"*"configOverride.properties"*) echo "iserver.default.hostname=x"; exit 0 ;;
  *"get secret"*)                       echo "apiVersion: v1"; exit 0 ;;
  *"get mstrenvironmentrecord"*)        exit 1 ;;
  *)                                    exit 0 ;;
esac
EOF
chmod +x "$STUB/kubectl"

# ---- stub aws + curl --------------------------------------------------------
cat > "$STUB/aws" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"head-object"*) echo "123456"; exit 0 ;;
  *"presign"*)     echo "https://example.invalid/presigned"; exit 0 ;;
  *)               exit 0 ;;
esac
EOF
chmod +x "$STUB/aws"
cat > "$STUB/curl" <<'EOF'
#!/usr/bin/env bash
echo "206"
EOF
chmod +x "$STUB/curl"

# ---- run the dry-run --------------------------------------------------------
OUT_DIR="$EKS_DIR/${NS}-nfs-migrate"
run_out=$(EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run 2>&1)
rc=$?
[[ $rc -eq 0 ]] && note "PASS dry-run exits 0" || { note "FAIL dry-run rc=$rc"; echo "$run_out" | tail -20; }

LIB_TGZ="$OUT_DIR/plugins-capture/library-webapps0-plugins.tgz"
BIWEB_TGZ="$OUT_DIR/plugins-capture/biweb-webapps0-plugins.tgz"

# Test: library plugin tarball captured + valid gzip
if [[ -s "$LIB_TGZ" ]] && gzip -t "$LIB_TGZ" 2>/dev/null; then
  note "PASS library plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL library plugins NOT captured ($LIB_TGZ)"
fi

# Test: biweb plugin tarball captured + valid gzip
if [[ -s "$BIWEB_TGZ" ]] && gzip -t "$BIWEB_TGZ" 2>/dev/null; then
  note "PASS biweb plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL biweb plugins NOT captured ($BIWEB_TGZ)"
fi

# Test: post-restore checklist documents how to restore the plugins
if grep -q "plugins-capture" "$ENTRY" && grep -q "tar xzf" "$ENTRY"; then
  note "PASS script checklist references plugin restore (tar xzf from plugins-capture)"
else
  note "FAIL script checklist missing plugin restore instructions"
fi

rm -rf "$TMP"
echo
echo "summary: $pass passed, $fail failed"
exit $fail
