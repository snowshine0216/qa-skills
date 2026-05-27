# Debug OUTAGE

```bash
export KUBECONFIG=...

# Full status with error messages
kubectl get mstrenvironment <namespace> -n <namespace> -o yaml | grep -A 10 "status:"

# List non-running pods
kubectl get pods -n <namespace> --no-headers | grep -v Running | grep -v Completed

# Logs for a crashing pod
kubectl logs <pod-name> -n <namespace> --previous
```

---

## Common failure: `secret "passwords" not found`

Redis mounts a secret literally named `passwords`. If the namespace was freshly provisioned the operator names it `mstr-env-<id>-passwords`. Create the alias:

```bash
kubectl get secret mstr-env-<id>-passwords -n <namespace> -o json \
  | python3 -c "
import json, sys
s = json.load(sys.stdin)
s['metadata']['name'] = 'passwords'
del s['metadata']['resourceVersion']
del s['metadata']['uid']
del s['metadata']['creationTimestamp']
s['metadata'].pop('managedFields', None)
s['metadata'].pop('annotations', None)
print(json.dumps(s))
" | kubectl apply -f - -n <namespace>

# Then re-apply the environment YAML to trigger reconciliation
kubectl apply -f /Users/xuyin/Documents/Repository/eks/<namespace>.yaml
```

---

## Common failure: Elasticsearch `CrashLoopBackOff` (corrupt or incompatible data)

Symptoms

- `mstr-env-<id>-elasticsearch-service-0` stuck at `1/2 CrashLoopBackOff` with
  many restarts (the `1/2` indicates istio-proxy is alive but the ES container
  keeps dying).
- Direct `kubectl exec` into the ES container fails with `container not found`
  because the container crashes before exec can attach.
- ES logs (via `kubectl logs <pod> -n <ns> --previous`) may show errors like
  `exception during geoip databases update`, `IllegalStateException`, or
  version-incompatible index metadata after an upgrade.

Root cause

Elasticsearch stores per-node data under the PVC at a subpath keyed by the
**pod name** (e.g. `mstr-env-<id>/elasticsearch/mstr-env-<id>-elasticsearch-service-0/data`).
After a version upgrade the on-disk index format can be incompatible with the
new ES version, causing a boot-time crash loop. Clearing the data directory
lets ES initialize a fresh index on startup (search content will be re-indexed
by the application).

Important: the `$(node.name)` variable in the pod's `subPathExpr` resolves to
the **StatefulSet pod name** (`mstr-env-<id>-elasticsearch-service-0`), not the
Kubernetes node hostname.

Find the actual data path

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
POD=mstr-env-<id>-elasticsearch-service-0
PVC=$(kubectl get pod $POD -n $NS -o jsonpath='{.spec.volumes[?(@.name=="localstoragevolume")].persistentVolumeClaim.claimName}')
echo "PVC: $PVC"

# Spin up a one-off pod to explore the directory tree
kubectl run es-explorer -n $NS --restart=Never --image=busybox \
  --overrides="{\"spec\":{\"volumes\":[{\"name\":\"d\",\"persistentVolumeClaim\":{\"claimName\":\"$PVC\"}}],\"containers\":[{\"name\":\"e\",\"image\":\"busybox\",\"command\":[\"/bin/sh\",\"-c\",\"find /data/mstr-env-<id>/elasticsearch -maxdepth 3 -type d && du -sh /data/mstr-env-<id>/elasticsearch/\"],\"volumeMounts\":[{\"name\":\"d\",\"mountPath\":\"/data\"}]}]}}" \
  && kubectl wait pod/es-explorer -n $NS --for=jsonpath='{.status.phase}'=Succeeded --timeout=60s \
  && kubectl logs -n $NS es-explorer \
  && kubectl delete pod es-explorer -n $NS
```

Fix — clear the data directory via a one-off busybox pod

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
ID=<env-id>          # e.g. 0gcea for pq2sm, rtbin for u6btx
PVC=mstr-env-${ID}-persistent-storage

kubectl run es-cleaner -n $NS --restart=Never --image=busybox \
  --overrides="{\"spec\":{\"volumes\":[{\"name\":\"d\",\"persistentVolumeClaim\":{\"claimName\":\"$PVC\"}}],\"containers\":[{\"name\":\"c\",\"image\":\"busybox\",\"command\":[\"/bin/sh\",\"-c\",\"echo before: && du -sh /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data && rm -rf /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data/* && echo done && ls /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data\"],\"volumeMounts\":[{\"name\":\"d\",\"mountPath\":\"/data\"}]}]}}" \
  && kubectl wait pod/es-cleaner -n $NS --for=jsonpath='{.status.phase}'=Succeeded --timeout=120s \
  && kubectl logs -n $NS es-cleaner \
  && kubectl delete pod es-cleaner -n $NS
```

Then delete the ES pod so the StatefulSet recreates it with a clean data dir:

```bash
kubectl delete pod mstr-env-${ID}-elasticsearch-service-0 -n $NS
kubectl get pod mstr-env-${ID}-elasticsearch-service-0 -n $NS -w
# Expected: ContainerCreating -> Running 2/2, RESTARTS=0
```

Known env IDs

| Alias | Env ID |
|---|---|
| `pq2sm` | `0gcea` |
| `u6btx` | `rtbin` |

---

## Common failure: Elasticsearch `CrashLoopBackOff` (corrupt or incompatible data)

Symptoms

- `mstr-env-<id>-elasticsearch-service-0` stuck at `1/2 CrashLoopBackOff` with
  many restarts (the `1/2` indicates istio-proxy is alive but the ES container
  keeps dying).
- Direct `kubectl exec` into the ES container fails with `container not found`
  because the container crashes before exec can attach.
- ES logs (via `kubectl logs <pod> -n <ns> --previous`) may show errors like
  `exception during geoip databases update`, `IllegalStateException`, or
  version-incompatible index metadata after an upgrade.

Root cause

Elasticsearch stores per-node data under the PVC at a subpath keyed by the
**pod name** (e.g. `mstr-env-<id>/elasticsearch/mstr-env-<id>-elasticsearch-service-0/data`).
After a version upgrade the on-disk index format can be incompatible with the
new ES version, causing a boot-time crash loop. Clearing the data directory
lets ES initialize a fresh index on startup (search content will be re-indexed
by the application).

Important: the `$(node.name)` variable in the pod's `subPathExpr` resolves to
the **StatefulSet pod name** (`mstr-env-<id>-elasticsearch-service-0`), not the
Kubernetes node hostname.

Find the actual data path

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
POD=mstr-env-<id>-elasticsearch-service-0
PVC=$(kubectl get pod $POD -n $NS -o jsonpath='{.spec.volumes[?(@.name=="localstoragevolume")].persistentVolumeClaim.claimName}')
echo "PVC: $PVC"

# Spin up a one-off pod to explore the directory tree
kubectl run es-explorer -n $NS --restart=Never --image=busybox \
  --overrides="{\"spec\":{\"volumes\":[{\"name\":\"d\",\"persistentVolumeClaim\":{\"claimName\":\"$PVC\"}}],\"containers\":[{\"name\":\"e\",\"image\":\"busybox\",\"command\":[\"/bin/sh\",\"-c\",\"find /data/mstr-env-<id>/elasticsearch -maxdepth 3 -type d && du -sh /data/mstr-env-<id>/elasticsearch/\"],\"volumeMounts\":[{\"name\":\"d\",\"mountPath\":\"/data\"}]}]}}" \
  && kubectl wait pod/es-explorer -n $NS --for=jsonpath='{.status.phase}'=Succeeded --timeout=60s \
  && kubectl logs -n $NS es-explorer \
  && kubectl delete pod es-explorer -n $NS
```

Fix — clear the data directory via a one-off busybox pod

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
ID=<env-id>          # e.g. 0gcea for pq2sm, rtbin for u6btx
PVC=mstr-env-${ID}-persistent-storage

kubectl run es-cleaner -n $NS --restart=Never --image=busybox \
  --overrides="{\"spec\":{\"volumes\":[{\"name\":\"d\",\"persistentVolumeClaim\":{\"claimName\":\"$PVC\"}}],\"containers\":[{\"name\":\"c\",\"image\":\"busybox\",\"command\":[\"/bin/sh\",\"-c\",\"echo before: && du -sh /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data && rm -rf /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data/* && echo done && ls /data/mstr-env-${ID}/elasticsearch/mstr-env-${ID}-elasticsearch-service-0/data\"],\"volumeMounts\":[{\"name\":\"d\",\"mountPath\":\"/data\"}]}]}}" \
  && kubectl wait pod/es-cleaner -n $NS --for=jsonpath='{.status.phase}'=Succeeded --timeout=120s \
  && kubectl logs -n $NS es-cleaner \
  && kubectl delete pod es-cleaner -n $NS
```

Then delete the ES pod so the StatefulSet recreates it with a clean data dir:

```bash
kubectl delete pod mstr-env-${ID}-elasticsearch-service-0 -n $NS
kubectl get pod mstr-env-${ID}-elasticsearch-service-0 -n $NS -w
# Expected: ContainerCreating -> Running 2/2, RESTARTS=0
```

Known env IDs

| Alias | Env ID |
|---|---|
| `pq2sm` | `0gcea` |
| `u6btx` | `rtbin` |

---

## Common failure: CrashLoopBackOff on podmanager / coordinator / packagemanager

These all depend on Redis. Fix Redis first (see `secret "passwords" not found` above), then re-apply the YAML — the operator will reconcile.

---

## Common failure: library / mobile stuck on `init-job-check` (cp -a hung on NFS)

Symptoms

- Env is `OUTAGE` after an upgrade; `.status.message` mentions `library:STARTING` and / or `mstrMobile:STARTING`.
- `mstr-env-<id>-library-<hash>-<pod>` and `mstr-env-<id>-mobile-<hash>-<pod>` are stuck at `Init:5/6` for tens of minutes. The 6th init container is `init-job-check`, looping at `Waiting for init job to finish...`.
- The corresponding Job pods (`mstr-env-<id>-library-init-<pod>`, `mstr-env-<id>-mobile-init-<pod>`) are `Running 1/1` but never reach `Completed`. The Job itself shows `0/1` complete.
- A separate symptom like `collabServer is CrashLoopBackOff` may be in the env status message — this is collateral, not the root cause for library being down.

Root cause

The `persistent-files-processor` container in each init Job runs a bash bootstrap that does `cp -a /home/mstr/MicroStrategy{Library,Mobile}/images/. /tmp/{library,mobile}/webapps/<wa-default>/images`. The target lives on a large NFS PVC (e.g. `10.16.32.101:/nfs/pvc-...`).

If `mstr-env-<id>-iserver-post-upgrade-work-<pod>` just spent 30–60 minutes recursively setting fsGroup ownership on the same PVC (events show `Setting volume ownership for ... processed NNN files` with the `consider using OnRootMismatch` warning), the NFS server is saturated for several more minutes after that pod completes. The bootstrap `cp` then crawls at <100 KB/s, with the `cp` process spending most of its time in NFS RPC waits: `wchan` reads `rpc_wait_bit_killable`, `nfs_wait_bit_killable`, or `wait_on_page_bit_common`.

Two flavors of "stuck":

1. **SLOW** — cp is genuinely progressing (write_bytes is moving), just very slowly. Will finish on its own. ETA is `(src_bytes - dst_bytes) / current_KBps`.
2. **HUNG_ON_METADATA** — src and dst byte counts match (data fully copied) but the `cp` process hasn't exited because `-a` is still trying to push attribute SETATTRs over a stalled NFS RPC. Stays that way indefinitely until the NFS RPC times out, which may never happen.

Diagnosis

```bash
# One-shot diagnostic — verdict + throughput + ETA + interactive fix prompt
eks-init-status <alias>

# Read-only run (no deletion prompt)
eks-init-status <alias> --no-prompt
```

Manual probe (what eks-init-status does under the hood):

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
JOB=mstr-env-<id>-library-init
POD=$(kubectl get pod -n $NS -l job-name=$JOB --no-headers | awk '$3=="Running"{print $1}')

# Find the cp PID and sample throughput over 5s. ps is NOT installed in this
# container — go through /proc.
kubectl exec -n $NS $POD -c persistent-files-processor -- sh -c '
for p in /proc/[0-9]*; do
  pid=${p#/proc/}; cmd=$(tr "\0" " " < $p/cmdline 2>/dev/null)
  case "$cmd" in *cp*)
    echo "pid=$pid"
    cat $p/io | grep -E "write_bytes|wchar"
    echo "wchan=$(cat $p/wchan)"
    readlink $p/fd/3   # the source file currently being read
  ;; esac
done'

# Compare source vs destination bytes — if equal, data is done and cp is
# only stuck on attribute finalization
kubectl exec -n $NS $POD -c persistent-files-processor -- sh -c '
SRC=/home/mstr/MicroStrategyLibrary/images
DST=/tmp/library/webapps/library-wa-default/images
echo "src=$(find $SRC -type f -printf "%s\n" | awk "{s+=\$1}END{print s}")"
echo "dst=$(find $DST -type f -printf "%s\n" | awk "{s+=\$1}END{print s}")"'
```

Remediation

| Verdict | Action |
|---|---|
| `PROGRESSING` (>100 KB/s) | Wait. Will finish within minutes. |
| `SLOW` (<100 KB/s, write_bytes moving) | Wait. Re-run `eks-init-status` periodically. NFS perf usually recovers within 10–30 min after `iserver-post-upgrade-work` completes. **Do not delete** — kills the in-flight cp and forces a restart from byte 0. |
| `HUNG_ON_METADATA` (delta=0, src bytes == dst bytes) | Delete the Job pod. Data is already on disk; the next Job retry will re-copy from byte 0 (`migrate-web-applications` init container wipes the dir, so the `[ ! -d images ]` guard always re-triggers cp) but at recovered NFS speed it should complete in 1–3 min. `eks-init-status` will prompt for this. |
| `HUNG` (delta=0, src bytes != dst bytes) | Same — delete the Job pod. The original cp is wedged in an NFS RPC that won't complete. |

```bash
# Interactive recovery (eks-init-status prompts and runs this for you):
kubectl delete pod -n <namespace> \
  mstr-env-<id>-library-init-<pod> \
  mstr-env-<id>-mobile-init-<pod>
```

The Job has `backoffLimit=6`, so several retries are headroom for transient NFS issues.

Why naive "delete and retry" gotcha

The bootstrap script has `if [ ! -d /tmp/library/webapps/library-wa-default/images ]; then cp -a ... ; fi`. It looks idempotent — but isn't. The init container chain (`migrate-web-applications`) wipes the target directory each time the Job pod starts, so the `[ ! -d images ]` test always passes on retry and `cp` always runs from scratch. **Only delete when the cp is truly hung** — killing a SLOW cp costs you all the progress so far.

Verification

```bash
# After cp completes, the Job writes /tmp/library/init_job_finished and exits 0
kubectl get jobs -n <namespace> | grep -E '(library|mobile)-init'
# Expected: NAME ... COMPLETIONS=1/1

# library/mobile deployment pods leave Init:5/6 and start main containers
kubectl get pods -n <namespace> | grep -E '(library|mobile)-[a-z0-9]+-[a-z0-9]+$'
# Expected: READY moves from 1/2 to 2/2

# Env status flips back to RUNNING
kubectl get mstrenvironment <namespace> -n <namespace>
```

---

## Common failure: iserver `OUTAGE`, MSTRCtl "Load registry key failed"

Symptoms

- `MstrEnvironment` status: `OUTAGE`, message `iserver:ERROR`.
- iserver-0 pod: `1/2 Running`, high `RESTARTS` count, kubelet event
  `Container ... failed startup probe, will be restarted` and
  `Startup probe failed: HTTP probe failed with statuscode: 500`.
- iserver container logs (the `mstr-env-<id>-iserver` container, not istio-proxy)
  loop on:

```
/opt/mstr/MicroStrategy/install/bin/MSTRCtl Error : main() caught
  MBase::BaseException. Load registry key failed.
closing code: 255
IServer State: &ERROR&
Attempting to start IServer...
```

Root cause

`MSIReg.reg` (the iServer registry file) has been truncated mid-write during a
previous bootstrap merge — typically right after a build upgrade. The file
contains one or more orphan section headers that start with `[HKEY_…` but
never close with `]`, e.g.

```
[HKEY_LOCAL_MACHINE\SOFTWARE\MicroStr        <-- truncated, no closing ]

[HKEY_LOCAL_MACHINE\SOFTWARE\MicroStrategy\Gateway\aiservice]
```

MSTRCtl is strict about parsing the registry file and refuses to load when it
sees a malformed key. Two copies are corrupt and both must be repaired:

| Path | Role |
|---|---|
| `/opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg` | PVC source. Bootstrap copies this to the workdir on every container start. |
| `/opt/mstr/MicroStrategy/MSIReg.reg`                | Workdir. What MSTRCtl actually reads. |

`bootstrap` does call `validateMsiRegFiles()` before `mstrctl start`, but it
only **logs** the error — it doesn't block startup or auto-recover.

Manual diagnosis

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
POD=$(kubectl get pods -n <namespace> -o name | grep iserver-0 | sed 's|pod/||')
CTR=$(kubectl get pod "$POD" -n <namespace> -o jsonpath='{.spec.containers[0].name}')

# Count truncated section headers in both copies. 0 = healthy.
# Strip trailing \r before matching — .reg files are often CRLF.
kubectl exec -n <namespace> "$POD" -c "$CTR" -- bash -c '
  for F in "/opt/mstr/ContainerState/iServer/'"$POD"'/MSIReg.reg" \
           "/opt/mstr/MicroStrategy/MSIReg.reg"; do
    if [ -f "$F" ]; then
      n=$(awk "{ line=\$0; sub(/\r\$/, \"\", line); if (line ~ /^\[HKEY_/ && line !~ /\]\$/) c++ } END { print c+0 }" "$F")
      echo "$F: $n truncated"
    else
      echo "$F: MISSING"
    fi
  done'
```

Fix (preferred — script-driven)

```bash
# Diagnose only (safe, prints the truncated-line counts):
bash skills/eks-env/scripts/repair-msireg.sh <alias>

# Apply the repair (backup + drop truncated lines from both copies):
bash skills/eks-env/scripts/repair-msireg.sh <alias> --fix

# Env not in the alias map? Pass the kubeconfig directly:
bash skills/eks-env/scripts/repair-msireg.sh <namespace> --fix \
  --kubeconfig /Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
```

The script:

1. Locates `iserver-0` and its container.
2. Counts lines matching `^\[HKEY_.*[^]]$` in the PV per-pod copy and the
   workdir copy.
3. With `--fix`: backs up each corrupt file as `<name>.corrupt-<UTC-ts>`,
   then drops the offending lines using `awk`.

The bootstrap retry loop in the iserver container picks up the repaired
workdir file on its next iteration (~5s) — no `kubectl delete pod` needed.
After the fix, iserver logs should progress to `The IntelligenceServer is
starting` and the kubelet startup probe will succeed.

Why deleting the lines is safe: the truncated entries are *empty* section
headers (no `"key"=value` lines under them). They were placeholder lookup
paths that the bootstrap merge corrupted. Removing them does not lose any
real configuration values.

Verification

```bash
kubectl logs <pod> -n <ns> -c <iserver-container> -f --tail=20
# Look for: "The IntelligenceServer is starting"
# Eventually: "<state>running</state>"

# Env-level health:
kubectl get mstrenvironment -n <ns> -w
# Status should transition OUTAGE -> RUNNING.
```

---

## Common failure: `OPERATOR_ERROR` from FieldManagerConflict

Symptoms

- `MstrEnvironment` status shows `controllerState: OPERATOR_ERROR`.
- `.status.errorMessage` includes `Apply failed with 1 conflict` and names a
  manager such as `kubectl-patch` or `kubectl-edit`.
- Follow-up spec changes fail through the admission webhook with a message like
  `Illegal state, environment is not in real time monitoring`.
- The triggering edit often touched an operator-owned Secret such as
  `mstr-env-<id>-ai-service-config`, especially `data.aiConfig.json`.

Root cause

The operator reconciles generated objects with Server-Side Apply. Its normal
field manager is `fabric8`. A direct command such as `kubectl patch secret ...`
or `kubectl edit secret ...` writes the same field with a non-Apply manager
(`kubectl-patch` / `kubectl-edit`) in `metadata.managedFields`. On the next
operator SSA reconcile, Kubernetes refuses to let `fabric8` take the field and
returns `FieldManagerConflict`. The operator records that failure into the
environment status, and the admission webhook then blocks later spec applies
because the env is no longer in real-time monitoring.

Diagnose

```bash
bash skills/eks-env/scripts/eks-doctor.sh <alias>

# Optional low-level check for the ai-service config Secret:
kubectl get secret mstr-env-<id>-ai-service-config -n <namespace> \
  --show-managed-fields -o json \
  | jq -r '.metadata.managedFields[]?.manager' \
  | grep -E '^kubectl-(patch|edit)$'
```

`eks-doctor` has an `Operator-owned secret ownership` section. If it reports
stale `kubectl-patch` / `kubectl-edit` ownership on the ai-service config
Secret, recover before running another wrapper.

Fix

```bash
bash skills/eks-env/scripts/clear-operator-error.sh <alias>

# Then re-run the safe wrapper that performs the intended change:
bash skills/eks-env/scripts/set-aiconfig.sh <alias> /path/to/aiConfig.json
```

Prevention

- Do not use raw `kubectl patch` / `kubectl edit` on operator-owned Secrets.
- Use `eks-aiconfig` / `set-aiconfig.sh` for `aiConfig.json`; it preflights
  `managedFields`, refuses to proceed when stale `kubectl-patch` or
  `kubectl-edit` ownership is already present, and re-applies the Secret with
  `kubectl apply --server-side --field-manager=fabric8`.

---

## Operator stuck in unrecoverable cache

Symptoms

- Events from `cloud.microstrategy.com/mstr-operator` repeat:

```text
NoUpdate ... The CR was failed last time and can not be recovered.
```

- `metadata.generation` keeps increasing, but `.status.installedGeneration` or
  `.status.preCheckedGeneration` does not catch up.
- Pod images or other generated resources do not change even after successful
  `kubectl apply` calls.

Root cause

The mstr-operator pod keeps an unrecoverable verdict for the CR in memory,
keyed by the CR uid. CR-side patches, spec re-applies, and repeated
`eks-clear-err` runs do not clear that in-memory guard.

Diagnose

```bash
bash skills/eks-env/scripts/eks-doctor.sh <alias>
```

If the `Unrecoverable-cache check` section is red, stop patching the CR and
restart the operator instead.

Fix

This requires a cluster-admin kubeconfig and affects every environment managed
by that operator deployment.

```bash
kubectl get deploy -A | grep -i mstr-operator
kubectl rollout restart deploy/<mstr-operator-deploy> -n <operator-ns>
```

After the new operator pod is Ready, run `eks-doctor <alias>` again, then rerun
the wrapper that should reconcile the environment.

---

## Admission webhook blocks spec changes

Symptoms

- `kubectl apply -f <env>.yaml` is rejected with `Illegal state, environment is
  not in real time monitoring`.
- The operator may otherwise be healthy; the env can simply be in
  `SERVICE_DISRUPTION` because pods are CrashLooping.

Root cause

The `mstr-env-validate.v1beta1.k8s` admission webhook rejects spec mutations
unless both `controllerState` and `environmentStatus` are `RUNNING`.

Temporary unblock

Only use this when `eks-doctor` shows the operator itself is healthy and you
need one immediate spec apply. The operator will overwrite the status back to
the real service state on its next reconcile, so run your spec apply right after
the override.

```bash
kubectl patch mstrenvironment <namespace> -n <namespace> \
  --field-manager=fabric8-kubernetes-client \
  --type=merge --subresource status \
  --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'
```

This status-subresource patch is intentionally different from patching an
operator-owned Secret. The explicit `--field-manager=fabric8-kubernetes-client`
matches the operator's manager and avoids leaving stale `kubectl-patch`
ownership behind.
