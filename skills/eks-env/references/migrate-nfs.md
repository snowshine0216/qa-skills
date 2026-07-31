# Migrate an environment to a different NFS storage class

Move an environment's data to a different NFS server (e.g. off a crowded/slow
NFS) by recreating it on another `nfs-client-provisioner-storage-class-*` while
**keeping current settings** (version, JFrog image pins, build, DNS,
`serviceConfigOverrides`, `volumePermissions`) and restoring from an S3 backup.

Helper: `eks-migrate-nfs <alias> --to-sc <storage-class> (--backup | --backup-s3 <url>)`
(`scripts/migrate-nfs.sh`). It orchestrates the whole flow with a confirmation
gate and `--dry-run`. This doc is the manual playbook it follows, plus the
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
warehouse DSN, the Library `configOverride.properties`, or the **Web/Library
visualization plugins**. Capture these first:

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
# odbc.ini + custom MySQL driver dir (PVC, but NOT in the backup manifest)
# NOTE: the real odbc.ini path is not fixed (found /opt/mstr/ContainerState/odbc.ini
# vs /opt/mstr/ContainerState/iServer/odbc.ini differing across envs, e.g. lod74
# 2026-07-08) — resolve it from the live process instead of assuming:
ODBCINI=$(kubectl exec ${REL}-iserver-0 -n $NS -c ${REL}-iserver -- sh -c \
  'PID=$(pgrep -x MSTRSvr | head -1); tr "\0" "\n" < /proc/$PID/environ | grep "^ODBCINI=" | cut -d= -f2-')
kubectl exec ${REL}-iserver-0 -n $NS -c ${REL}-iserver -- cat "$ODBCINI" > odbc.ini.current
# Web/Library viz plugins — live on the PVC (bind-mounted to webapps/0/plugins)
# but the mstrbak restore may not repopulate them onto the new PVC. Capture from
# each web tier (library serves library-wa-default, biweb serves web-wa-default):
kubectl exec deploy/${REL}-library -n $NS -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > library-webapps0-plugins.tgz
kubectl exec deploy/${REL}-biweb   -n $NS -- tar czf - -C /usr/local/tomcat/webapps/0 plugins > biweb-webapps0-plugins.tgz
# Unowned secrets survive CR deletion, but export as a safety net
for s in jfrog-secret hypernow-certificate-secret image-pull-secret; do
  kubectl get secret $s -n $NS -o yaml > secret-$s.yaml; done
```

`migrate-nfs.sh` does all of the above automatically into
`$EKS_DIR/<namespace>-nfs-migrate/` (plugin tarballs land under
`plugins-capture/`).

> **Why plugins need explicit handling.** The viz plugins (Sankey, GanttChart,
> Gauge, AutoNarratives, D3WordCloud, …) live on the persistent-storage PVC at
> `<REL>/library/webapps/library-wa-default/plugins` and
> `<REL>/web/webapps/web-wa-default/plugins`, each bind-mounted to that pod's
> `/usr/local/tomcat/webapps/0/plugins`. Because they are not in the mstrbak
> restore set, a fresh env on the new NFS comes up with only the image-default
> plugins — any custom/community viz is gone until re-deployed from the capture.

---

## Procedure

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
     < cr.current.json \
 | kubectl apply -f -
```

Monitor to RUNNING:

```bash
kubectl get mstrenvironment -n $NS -w
kubectl get pvc -n $NS          # confirm new PVC bound to the target storage class
```

### 5. DNS

`dnsEntry` is preserved. MetalLB (pool `10.16.35.0/23`, allocated **lowest-free
first**) almost always **re-assigns the same LB IP** because deleting the env
frees its IP and the recreate picks the lowest free address — which is the one
just freed. Verify:

```bash
kubectl get svc ${REL}-istio-ingressgateway -n $NS -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
```

If it differs from the old IP (another env raced for it), ask the cluster admin
to re-point the `<env_name>` DNS A-record. The CRD has **no** `loadBalancerIP`
field, so the IP cannot be pinned via the CR.

### 6. Post-restore reapply (what the backup didn't carry)

- **MySQL ODBC** (if used): copy the driver dir back to
  `/opt/mstr/ContainerState/mysql`, re-add the warehouse DSN to the **real**
  `odbc.ini` (resolve the path from the new pod's `ODBCINI` env var — do not
  assume it matches `odbc.ini.current`'s source path, see
  [mysql-odbc.md#step-0b](mysql-odbc.md#step-0b-resolve-the-real-odbcini--odbcinst-paths)),
  then `eks-msql`/`restore-mysql-odbc.sh <alias>` to patch `odbcinst.ini`. See
  [mysql-odbc.md](mysql-odbc.md).
- **configOverride.properties**: diff regenerated vs `configOverride.current`,
  reapply custom deltas, then
  `kubectl rollout restart deployment/${REL}-library -n $NS`. See
  [library-config-override.md](library-config-override.md).
- **Web/Library viz plugins**: after RUNNING, check whether the custom plugins
  survived the restore, and re-deploy from the capture if not. They land on the
  PVC (bind-mounted to `webapps/0/plugins`), so untarring once through the pod
  persists them:
  ```bash
  # Verify — does the new env still have the custom viz?
  kubectl exec deploy/${REL}-library -n $NS -- ls /usr/local/tomcat/webapps/0/plugins
  # If missing, restore each tier from its captured tarball, then restart:
  kubectl exec -i deploy/${REL}-library -n $NS -- tar xzf - -C /usr/local/tomcat/webapps/0 \
    < $EKS_DIR/<namespace>-nfs-migrate/plugins-capture/library-webapps0-plugins.tgz
  kubectl exec -i deploy/${REL}-biweb   -n $NS -- tar xzf - -C /usr/local/tomcat/webapps/0 \
    < $EKS_DIR/<namespace>-nfs-migrate/plugins-capture/biweb-webapps0-plugins.tgz
  kubectl rollout restart deployment/${REL}-library deployment/${REL}-biweb -n $NS
  ```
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
  so the recreate can reference them immediately — but export them anyway.

## Rollback

- **Restore failed / bad data:** re-apply with the same backup, or fix the
  presign and re-apply.
- **Need the original back fast:** the old PV (`Retain`, `Released`) still holds
  the pre-migration data on the old NFS server; re-bind a PVC to it or restore
  from S3.
