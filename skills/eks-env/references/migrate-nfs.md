# Migrate an environment to a different NFS storage class

Move an environment's data to a different NFS server (e.g. off a crowded/slow
NFS) by recreating it on another `nfs-client-provisioner-storage-class-*` while
**keeping current settings** (version, JFrog image pins, build, DNS,
`serviceConfigOverrides`, `volumePermissions`) and restoring from an S3 backup.

Helper: `eks-migrate-nfs <alias> --to-sc <storage-class> (--backup | --backup-s3 <url>)`
(`scripts/migrate-nfs.sh`). It orchestrates the whole flow with a confirmation
gate and `--dry-run`. Retention is a post-`RUNNING` operation, so `--no-wait`
is rejected: a migration cannot claim success until the captured state is
restored and read back. This doc is the manual playbook it follows, plus the
gotchas — read it before running a migration.

---

## Why a full delete + recreate (and why there is downtime)

- A PVC's `spec.storageClassName` is **immutable**. Moving the data to a
  different NFS server means destroying the old PVC and letting the operator
  provision a fresh one on the target class.
- Old and new **cannot coexist in one namespace** — they would share the same
  CR name, PVC name, `dnsEntry`, and LoadBalancer identity. So there is a
  **downtime window**: the env is deleted, then recreated + restored.
- The two rollback paths that make this safe:
  1. a verified **S3 backup** (primary), and
  2. the **old PV flipped to `Retain`** so its NFS data survives deletion
     (secondary, for fast local rollback).

Storage classes on this cluster (all `nfs.csi.k8s.io`): the **default**
`nfs-client-provisioner-storage-class` plus `-103`, `-104`, `-105`, each backed
by a different NFS server. `kubectl get sc` to list. The default's NFS server
(e.g. `10.16.32.101`) is the crowded one; `-103/-104/-105` are the alternatives.

---

## Pre-flight (capture what the backup does NOT restore)

The mstrbak backup contains the metadata DB, repository DBs, cubes, caches,
inbox, web_apps, usl_service. It does **not** reliably restore image-FS files or
certain user-added PVC subtrees such as the custom MySQL driver dir, the
warehouse DSN, the Library `configOverride.properties`, or the **canonical
visualization plugin store**. Capture these first:

```bash
export KUBECONFIG=$EKS_DIR/<namespace>.kubeconfig
NS=<namespace>; REL=<mstr-env-xxxx>   # internal release name (PVC prefix)
# The MstrEnvironment CR is NOT reliably named after its namespace — 45 of 76
# envs on this cluster name it something else, with no pattern. Resolve it once
# here, BEFORE anything is deleted: steps 3 and 4 both need it, and by step 4 the
# CR is gone. resolve_cr_name refuses to guess when the namespace holds 0 or more
# than 1 CR — which matters, because step 3 feeds this into `kubectl delete`.
source skills/eks-env/scripts/resolve-ns.sh
CR=$(resolve_cr_name "$NS") || exit 1
# Snapshot the live spec now; step 4 renders the recreate manifest from it. The
# MstrEnvironmentRecord carries the CR's name too (57 of 89 records are not named
# after their namespace), so $CR is what step 3 must delete there as well.
kubectl get mstrenvironment "$CR" -n "$NS" -o json > cr.current.json
# Library configOverride (image FS — regenerated on recreate, custom deltas lost)
kubectl exec deploy/${REL}-library -n $NS -- \
  cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties > configOverride.current

# Mobile persisted configuration (PVC-backed; capture the whole source for a
# later delta merge, never a directory replacement)
kubectl exec deploy/${REL}-mobile -n $NS -- \
  tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > mobile-config.current.tgz
# odbc.ini + custom MySQL driver dir (PVC, but NOT in the backup manifest)
# NOTE: the real odbc.ini path is not fixed (found /opt/mstr/ContainerState/odbc.ini
# vs /opt/mstr/ContainerState/iServer/odbc.ini differing across envs, e.g. lod74
# 2026-07-08) — resolve it from the live process instead of assuming:
ODBCINI=$(kubectl exec ${REL}-iserver-0 -n $NS -c ${REL}-iserver -- sh -c \
  'PID=$(pgrep -x MSTRSvr | head -1); tr "\0" "\n" < /proc/$PID/environ | grep "^ODBCINI=" | cut -d= -f2-')
kubectl exec ${REL}-iserver-0 -n $NS -c ${REL}-iserver -- cat "$ODBCINI" > odbc.ini.current
# Treat every command above as mandatory: a missing iServer, unresolved
# ODBCINI, or unreadable file is ambiguity, not proof that no DSN exists.
# Abort before deletion rather than continuing without an exact capture.
# Canonical viz plugins — the Library pod mounts the release root at /data.
# This is the complete PVC store (library, web, and mobile); mstrbak does not
# reliably repopulate it on the target NFS.
kubectl exec deploy/${REL}-library -n $NS -- tar czf - -C /data plugins > persistent-plugins.tgz
# Exact retention manifest: record directories, hash every file, and record
# every symbolic link so even an empty source root is represented exactly.
kubectl exec deploy/${REL}-library -n $NS -- sh -c '
  cd /data/plugins || exit 1
  find . -print0 | sort -z | while IFS= read -r -d "" p; do
    if test -L "$p"; then printf "LINK %s -> %s\n" "$p" "$(readlink "$p")"
    elif test -d "$p"; then printf "DIR %s\n" "$p"
    elif test -f "$p"; then set -- $(sha256sum "$p"); printf "FILE %s %s\n" "$1" "$p"
    fi
  done
' > persistent-plugins.manifest
# Tier webapp mounts may carry different rendered/default subsets. Capture all
# three explicitly, including an empty root, so target defaults cannot survive
# when the source was empty:
kubectl exec deploy/${REL}-library -n $NS -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > library-webapps0-plugins.tgz
kubectl exec deploy/${REL}-biweb  -n $NS -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > biweb-webapps0-plugins.tgz
kubectl exec deploy/${REL}-mobile -n $NS -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > mobile-webapps0-plugins.tgz
# Unowned secrets survive CR deletion, but export as a safety net
for s in jfrog-secret hypernow-certificate-secret image-pull-secret; do
  kubectl get secret $s -n $NS -o yaml > secret-$s.yaml; done
```

`migrate-nfs.sh` captures these artifacts automatically into
`$EKS_DIR/<namespace>-nfs-migrate/` (plugin tarballs land under
`plugins-capture/`). The canonical `/data/plugins` archive and all three tier
archives are mandatory, even for an empty source root. Each expected manifest
is derived from the captured archive itself, then compared with the live root
immediately before deletion. Restoration stages and verifies the archive inside
the target mount, retains the old tree as a rollback copy until the replacement
is verified, and then removes the transaction data. The script validates every
archive **before deleting anything**.
An unreadable or invalid archive aborts the migration rather than risking the
only custom-plugin copy on the old PVC.

> **Why plugins need explicit handling.** The complete custom plugin store is
> `<REL>/plugins/{library,web,mobile}` on the persistent-storage PVC, exposed
> in the Library container as `/data/plugins`. The webapp-mounted plugin paths
> are only rendered subsets and must not be treated as the source of truth.
> Because the canonical store is not in the mstrbak restore set, a fresh env on
> the target NFS can come up with only image-default plugins.

---

## Procedure

The automated script holds both a workstation lock and an atomic
namespace-scoped Kubernetes Lease for the entire run. Immediately before the
first delete, it rechecks the captured CR spec, PVC/storage identity, ODBC path
and bytes, Library/Mobile configuration, plugin
manifests, and referenced Secret names. Any concurrent run or source drift
aborts while the old environment and retained PV are still intact.

### 1. Create + verify the S3 backup

```bash
aws sso login
eks-backup-sso <alias>          # -> s3://mci-dev-mstrbak/<env_name>/<host>-<ts>.tar.gz
```

`eks-backup-sso` already finds the archive under
`/pvc/<release>/logs/mstrbak-service/<jobpod>/` and uploads **in-cluster**
(boto3 from a helper pod with your SSO creds — fast; `kubectl exec` streaming a
multi-GB file off NFS is slow and gets cut). Confirm the object exists and note
its size:

```bash
aws s3 ls s3://mci-dev-mstrbak/<env_name>/
aws s3api head-object --bucket mci-dev-mstrbak --key <env_name>/<object>.tar.gz --query ContentLength
```

### 2. Protect the old data — flip the PV to `Retain` (cluster-admin)

```bash
PV=$(kubectl get pvc ${REL}-persistent-storage -n $NS -o jsonpath='{.spec.volumeName}')
kubectl --kubeconfig ~/.kube/config --context sa-context-Cluster-CTC \
  patch pv $PV -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}'
```

After deletion the PV becomes `Released` (not deleted) and the NFS subdir is
preserved. (The SC also has `onDelete: archive`, so data is archived rather than
hard-deleted even without Retain — but Retain is cleaner for rollback.)

### 3. Delete the env, the PVC, and the leftover record (in this order)

```bash
kubectl delete mstrenvironment "$CR" -n $NS          # finalizer drains workloads
# The shared PVC is NOT auto-deleted by the finalizer — delete it so the new env
# provisions a fresh PVC on the target class (PV is Retain -> data preserved):
kubectl delete pvc ${REL}-persistent-storage -n $NS
# "Environment record already exists, clean it first": a MstrEnvironmentRecord
# CR persists as the operator's registry. Delete it or the recreate is rejected.
# It is named after the CR, NOT the namespace — passing $NS deletes nothing on
# the 57 of 89 envs where the two differ, and the miss is silent.
kubectl delete mstrenvironmentrecord "$CR" -n $NS
kubectl get mstrenvironmentrecord "$CR" -n $NS   # must be NotFound before step 4
```

### 4. Render + apply the recreate manifest on the new class

```bash
# Fresh 7-day presign (validity is also bounded by your SSO session) + validate it fetches:
URL=$(aws s3 presign "s3://mci-dev-mstrbak/<env_name>/<object>.tar.gz" --expires-in 604800)
curl -s -o /dev/null -w '%{http_code}' --range 0-1 "$URL"   # expect 206/200

# Clean create manifest from the SNAPSHOT taken in the prep block above — the CR
# itself was deleted in step 3, so re-reading it here returns nothing and pipes an
# empty manifest into `kubectl apply` with the environment already gone.
# (`migrate-nfs.sh` does the same: it writes cr.current.json before deleting.)
python3 scripts/lib/render-recreate-yaml.py \
     --storage-class nfs-client-provisioner-storage-class-103 --restore-url "$URL" \
     < cr.current.json > cr.recreate.json

# Inspect the normalized create spec before it is applied. It keeps the desired
# settings, replaces only the storage class and restore source, and removes
# server/runtime state (including status and internalRevision).
jq -e '
  .kind == "MstrEnvironment" and
  .metadata.name != "" and .metadata.namespace != "" and
  .spec.persistentVolumeClaimSpecOverrides.storageClassName == "nfs-client-provisioner-storage-class-103" and
  .spec.restoreFrom.preset == "curl" and
  (.spec.internalRevision | not) and
  (has("status") | not)
' cr.recreate.json

# Inventory every named Secret reference without reading/logging Secret values:
# imagePullSecrets (string/object), secretName, secretRef.name, and
# secretKeyRef.name. Verify this list before deletion, immediately before apply,
# and once more after recreation.
{ for s in jfrog-secret hypernow-certificate-secret image-pull-secret; do
    kubectl get secret "$s" -n "$NS" >/dev/null 2>&1 && printf '%s\n' "$s"
  done
  python3 scripts/lib/nfs-secret-retention.py cr.recreate.json
} | sed '/^$/d' | sort -u > secret-names.required
while read -r s; do kubectl get secret "$s" -n "$NS" >/dev/null || exit 1; done \
  < secret-names.required

kubectl apply -f cr.recreate.json
while read -r s; do kubectl get secret "$s" -n "$NS" >/dev/null || exit 1; done \
  < secret-names.required
```

Monitor to RUNNING:

```bash
kubectl get mstrenvironment -n $NS -w
kubectl get pvc -n $NS          # confirm new PVC bound to the target storage class
```

### 5. DNS handoff (separate authorization)

`dnsEntry` preserves only the hostname; it neither pins the LoadBalancer IP nor
updates Route53. MetalLB releases the ingress IP while the old environment is
deleted, and another environment can claim it before the recreate. This is the
race that left `o2fz9` DNS on the old IP. Record the replacement IP:

```bash
kubectl get svc ${REL}-istio-ingressgateway -n $NS -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
```

If it differs from the old IP, hand the hostname and replacement IP to the
authorized DNS owner and independently verify the A record after that change.
The migration script deliberately does not mutate or block on DNS in this
scope. Future migrations should not be marked fully successful until a
separately authorized DNS handoff/verifier has recorded the matching hostname
and ingress IP. The CRD has **no** `loadBalancerIP` field, so the IP cannot be
pinned through this manifest.

### 6. Post-restore retention and reapply

- **ODBC state is mandatory.** The migration aborts before deletion if the live
  iServer, `ODBCINI` path, or file contents cannot be captured. The captured
  DSN is restored automatically after the new environment is `RUNNING`: the
  script resolves the new iserver's real
  `ODBCINI` from the live `MSTRSvr` process, writes the captured `odbc.ini`,
  byte-verifies the readback. It patches `odbcinst.ini` only if the PVC-backed
  MySQL driver exists. The custom driver directory itself is not captured by
  this migration; install it beforehand as described in [mysql-odbc.md](mysql-odbc.md).
- **Library `configOverride.properties` is delta-merged only — never copied or
  replaced wholesale.** The recreated file is the base: retained source-managed
  properties are applied, but recreated/runtime-owned values such as
  `identityToken.secretKey` and target-only properties remain untouched. The
  resulting file is read back, Library is rolled out, and its normalized
  readback is verified.
- **Mobile persisted configuration** at
  `<release>/mobile/webapps/mobile-wa-default/WEB-INF/xml/mobile` is also
  delta-merged only. Missing `mobileConfig-<cid>.xml` files and missing
  `<cnf cid>` index entries are added; existing target files/entries are never
  overwritten. An unequal same-name file or same-`cid` index entry fails the
  migration closed. The Mobile deployment is rolled out and the entire merged
  directory is read back and verified.
- **Canonical and tier viz plugins** are restored automatically from validated
  `/data/plugins` archive after `RUNNING`. Each archive is staged inside its
  mounted plugin root and verified before the existing tree moves into an
  on-mount rollback directory. The replacement is checked against the
  archive-derived full path/type/content manifest before that rollback copy is
  removed. Library, BI Web, and Mobile webapp roots use the same transaction,
  including exact empty-root state. All three deployments are rolled out,
  plugin manifests are read back, and the environment must return to
  `RUNNING/RUNNING`; any failure prevents a success report.
- **NodePorts** (don't survive recreation): `expose-nodeport.sh <alias>`.
- **SAP BW** (if enabled): `restore-sap-bw.sh <alias>`.

### 7. After verification — reclaim the old volume

Once login via DNS, warehouse connectivity, and USL are confirmed healthy,
delete the retained old PV (and its NFS subdir) to reclaim space:

```bash
kubectl --kubeconfig ~/.kube/config --context sa-context-Cluster-CTC delete pv <old-pv>
```

---

## Gotchas

- **"Environment record already exists, clean it first"** — the admission
  webhook reads a persistent `MstrEnvironmentRecord` CR that survives
  `MstrEnvironment` deletion (its `deletionTimestamp` is empty; the
  `TERMINATED` printer-column is not a real deletion). Delete that record. A
  transient webhook `connection reset` here is harmless — retry.
- **Delete the PVC before recreating.** The operator finalizer leaves the shared
  `-persistent-storage` PVC behind; if you skip this, the recreate reuses the
  old-NFS PVC and nothing migrates.
- **Order matters for Retain.** Set the PV to `Retain` *before* deleting the
  PVC, or the PVC deletion follows the default `Delete`/`archive` policy.
- **Backup upload must be in-cluster.** Pure in-cluster NFS read is ~hundreds of
  MB/s; `kubectl exec cat`/`kubectl cp` of a multi-GB file is throttled by the
  apiserver stream and silently truncates (rc=0, short file). `eks-backup-sso`
  uploads from a pod via boto3 — use it.
- **Presigned URL lifetime.** A presign made with SSO creds is valid only until
  the SSO session expires (often < the 7-day `--expires-in`). Generate it right
  before applying; the restore fetch happens within minutes of apply.
- **Unowned secrets survive** CR deletion (`jfrog-secret`,
  `hypernow-certificate-secret`, `image-pull-secret` have no ownerReferences),
  so the recreate can reference them immediately — but export them anyway and
  verify their existence, plus every named secret in the normalized spec,
  before applying the replacement CR.
- **DNS is retrospective, not a migration gate.** `dnsEntry` is a hostname
  only. A delete/recreate exposes a MetalLB allocation race, so a separately
  authorized DNS owner must receive the hostname and new ingress IP and an
  independent verifier must record the matching A record. The migration has no
  authority to mutate DNS or wait for that external handoff.

## Rollback

- **Restore failed / bad data:** re-apply with the same backup, or fix the
  presign and re-apply.
- **Need the original back fast:** the old PV (`Retain`, `Released`) still holds
  the pre-migration data on the old NFS server; re-bind a PVC to it or restore
  from S3.
