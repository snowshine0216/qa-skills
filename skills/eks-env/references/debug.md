# Debug OUTAGE

## Triage order

Work top-down; do not skip to a fix until diagnosis points there.

1. `bash skills/eks-env/scripts/eks-doctor.sh <alias>` FIRST — one-shot health
   snapshot (controllerState/environmentStatus, generation alignment,
   unrecoverable-cache event counter, webhook readiness, service statuses).
2. If doctor is clean but an upgrade/build looks frozen, run
   `bash skills/eks-env/scripts/eks-operator-watch.sh` — it reads the operator's
   real last-reconcile time (via `--show-managed-fields`) and flags a WEDGED
   operator that a status snapshot hides.
3. Match the symptom in `references/known-issues.md` (symptom→section index) and
   follow that section. Most non-obvious OUTAGE/CrashLoop causes documented from
   field incidents live there; the sections below cover the recurring
   provisioning/data failures.

**Do NOT (learned the hard way — see known-issues.md for the full context):**

- Do NOT `rollout restart` the mstr-operator without first checking ACR
  blob-endpoint reachability (`nc -vz 20.49.102.149 443` or any cluster-wide
  `ImagePullBackOff`). Restarting during an ACR outage converts a recoverable
  single-pod wedge into a stuck-with-no-escape wedge (new pods can't pull).
- Do NOT keep restarting the operator to clear the boot informer race — cap at
  **~2 attempts**. 100+ `Couldn't start informer` boot lines then silence = a
  persistent race that blind restarts will not converge; escalate.
- Do NOT delete the repository pod on a transient post-upgrade "Database error"
  OUTAGE — it self-heals (PG-on-NFS startup fsync) and a delete re-triggers the
  slow window.
- Do NOT delete the USL Trino coordinator pod to fix a config-poison CrashLoop —
  fix the persisted `/etc/trino/config.properties` on the PVC in place.

See `references/known-issues.md` for the symptom-indexed runbook.

---

```bash
export KUBECONFIG=...

# Full status with error messages. No CR name: it is NOT reliably the namespace
# (45 of 76 envs) — listing the namespace sidesteps the question entirely.
kubectl get mstrenvironment -n <namespace> -o yaml | grep -A 10 "status:"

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
kubectl get mstrenvironment -n <namespace>
```

---

## Common failure: library-init / mobile-init `change-pv-owner` OOMKilled

Same downstream symptom as the cp-hang case above (`library-*` deployment pod
stuck at `Init:5/6` on `init-job-check`) but a completely different root cause
and a completely different recovery — `eks-init-status` will report
"no cp process running" and leave you stranded.

Symptoms

- Env is `OUTAGE`. `.status.errorMessage` lists `library:STARTING`.
- The library deployment pod (`mstr-env-<id>-library-<hash>-<pod>`) is at
  `Init:5/6` waiting on `init-job-check`.
- The `mstr-env-<id>-library-init` **Job** shows `Failed completions=0/1`
  (not Running) and its pods are at `Init:OOMKilled`:

```bash
kubectl get pods -n <ns> -l app=mstr-env-<id>-library-init
# Init:OOMKilled, restart count 0, several retries until backoffLimit hit
```

- The OOMed init container is `change-pv-owner` with `exitCode: 137`:

```bash
kubectl get pod -n <ns> mstr-env-<id>-library-init-<retry> -o json \
  | jq '.status.initContainerStatuses[] | select(.name=="change-pv-owner")'
# state.terminated.reason: "OOMKilled", exitCode: 137
```

Root cause

The bootstrap script in `change-pv-owner` runs:

```sh
find /tmp/library -path /tmp/library/storageService -prune -o -print0 \
  | xargs -0 -n1 -P0  chown 1000:1000
```

`xargs -P0` means **unlimited concurrent processes** and `-n1` means **one
file per chown invocation**. On a populated library PVC (~3500–4000 files)
xargs forks thousands of chown processes simultaneously. Each transient
chown is small (~2–3 MB resident) but the cgroup memory limit is **256 MiB**.
The kernel OOM-kills the container at ~50–80 concurrent children.

The work itself is trivial — when the files are already owned by `1000:1000`
each chown is a no-op syscall. But xargs spawns one process per file
**regardless of whether work is needed**, so pre-chowning the tree does NOT
help.

Why this is different from the cp-a hang flavor

| | cp-a hang | change-pv-owner OOM |
|---|---|---|
| Failing init container | `persistent-files-processor` | `change-pv-owner` |
| Job pod state | `Running 1/1` (hung) | `Init:OOMKilled` (failed) |
| Job status | `0/1` (active) | `Failed completions=0/1` |
| `eks-init-status` verdict | `HUNG` / `SLOW` / `PROGRESSING` | "no cp process running" — script can't help |
| Root cause | NFS RPC stall from prior fsGroup chown | xargs `-P0` blowing 256 MiB cgroup limit |
| Fix | Wait, or delete pod when truly hung | Stash + manual marker write (below) |

Why operator-side reconciliation doesn't recover

- The library-init Job is Helm-managed. The mstr-operator only recreates it
  on a helm upgrade (typically triggered by a CR generation change).
- Plain `kubectl delete job mstr-env-<id>-library-init` deletes the Job
  permanently; the operator does NOT auto-recreate it.
- Even if the Job were recreated with the same template, it would OOM again
  on the same data.
- Critically, the library **deployment** pod has its OWN `change-pv-owner`
  init container with the SAME 256 MiB limit. The fix below makes both the
  deployment's chown and the (would-be) Job's chown take the safe `else`
  branch.

Recovery — stash + marker write

This is a 5-step manual recovery. Total time ~5 minutes. Reversible:
nothing is deleted on the PVC.

1. **Spin up a debug pod with the library PVC mounted and 2 GiB memory**
   (uses the same image as the failing init container so seccomp/runAsUser
   work):

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
NS=<namespace>
# Find the env id (the prefix before -iserver-0):
ENV_ID=$(kubectl get pods -n $NS --no-headers \
  | awk '/iserver-0/{sub(/-iserver-0$/, "", $1); print $1; exit}')
# Read the utilbox image and library PVC from the failing Job spec:
JOB=${ENV_ID}-library-init
IMAGE=$(kubectl get job -n $NS $JOB \
  -o jsonpath='{.spec.template.spec.initContainers[?(@.name=="change-pv-owner")].image}')
PVC=$(kubectl get job -n $NS $JOB \
  -o jsonpath='{.spec.template.spec.volumes[?(@.name=="library")].persistentVolumeClaim.claimName}')
SUBPATH=$(kubectl get job -n $NS $JOB \
  -o jsonpath='{.spec.template.spec.initContainers[?(@.name=="change-pv-owner")].volumeMounts[?(@.name=="library")].subPath}')

cat <<YAML | kubectl apply -n $NS -f -
apiVersion: v1
kind: Pod
metadata:
  name: pvc-library-helper
spec:
  restartPolicy: Never
  containers:
  - name: shell
    image: $IMAGE
    command: ["sleep", "3600"]
    resources:
      limits: { memory: 2Gi }
      requests: { memory: 256Mi }
    securityContext:
      runAsUser: 0
      capabilities: { add: ["CHOWN"] }
    volumeMounts:
    - { mountPath: /tmp, name: library, subPath: $SUBPATH }
  imagePullSecrets:
  - name: jfrog-secret
  volumes:
  - name: library
    persistentVolumeClaim:
      claimName: $PVC
YAML

kubectl wait pod/pvc-library-helper -n $NS \
  --for=jsonpath='{.status.phase}'=Running --timeout=60s
```

2. **Stash `/tmp/library` so the bootstrap's `[ -d library ]` test returns
   false** — this short-circuits the chown branch in both the failed Job's
   pod template AND the library deployment's own change-pv-owner:

```bash
TS=$(date -u +%Y%m%dT%H%M%SZ)
kubectl exec -n $NS pvc-library-helper -- sh -c "mv /tmp/library /tmp/library-pre-fix-$TS"
# Note the new directory name — you'll restore from it in step 4.
echo "STASH=/tmp/library-pre-fix-$TS"
```

3. **Delete the failed Job.** The library deployment's chown step will
   re-evaluate and take the `else` branch on its next pod-init transition:

```bash
kubectl delete job -n $NS ${ENV_ID}-library-init
# Watch the library deployment pod progress through change-pv-owner -> file-initializer -> mstrbak-health-check
kubectl get pod -n $NS -l app=mstr-env-<id>-library -w
# Expected: pod reaches Init:5/6 (waiting on init-job-check)
```

4. **Restore content from the stash.** The deployment's `file-initializer`
   step created an empty `/tmp/library/auth` — overwrite it with the backup
   version:

```bash
STASH=/tmp/library-pre-fix-$TS    # from step 2
kubectl exec -n $NS pvc-library-helper -- sh -c "
  for entry in $STASH/* $STASH/.??*; do
    [ -e \"\$entry\" ] || continue
    name=\$(basename \"\$entry\")
    target=/tmp/library/\$name
    [ -e \"\$target\" ] && rm -rf \"\$target\"
    mv \"\$entry\" \"\$target\"
  done
  ls -la /tmp/library
"
```

5. **Compute and write the `init_job_finished` marker** that the deployment's
   `init-job-check` is polling for. The expected content is literally
   `${build_version}${image_name}${webapp_info_hash}` — extract from the
   deployment pod's init-container args (do NOT hand-construct):

```bash
LIB_POD=$(kubectl get pod -n $NS -l app=mstr-env-<id>-library --no-headers \
  | awk '{print $1; exit}')
# Pull the expect_status literal directly from the init-job-check args:
EXPECTED=$(kubectl get pod -n $NS $LIB_POD -o json \
  | jq -r '.spec.initContainers[] | select(.name=="init-job-check") | .args[0]' \
  | grep -oE 'expect_status="[^"]+"' \
  | sed 's/expect_status="//; s/"$//' \
  | sed 's/\${build_version}//; s/\${image_name}//; s/\${webapp_info}//')
# That's a 3-piece concatenation interpolated from the same args block; build it:
BV=$(kubectl get pod -n $NS $LIB_POD -o json \
  | jq -r '.spec.initContainers[] | select(.name=="init-job-check") | .args[0]' \
  | grep -oE 'build_version="[^"]+"' | sed 's/build_version="//; s/"$//')
IN=$(kubectl get pod -n $NS $LIB_POD -o json \
  | jq -r '.spec.initContainers[] | select(.name=="init-job-check") | .args[0]' \
  | grep -oE 'image_name="[^"]+"' | sed 's/image_name="//; s/"$//')
WI=$(kubectl get pod -n $NS $LIB_POD -o json \
  | jq -r '.spec.initContainers[] | select(.name=="init-job-check") | .args[0]' \
  | grep -oE 'webapp_info="[^"]+"' | sed 's/webapp_info="//; s/"$//')
EXPECTED="${BV}${IN}${WI}"
echo "marker contents: $EXPECTED"

kubectl exec -n $NS pvc-library-helper -- sh -c "
  printf '%s' '$EXPECTED' > /tmp/library/init_job_finished
  chown 1000:1000 /tmp/library/init_job_finished
  ls -la /tmp/library/init_job_finished
  cat /tmp/library/init_job_finished; echo
"
```

Within ~10 seconds the deployment pod's `init-job-check` reads the marker,
matches the expected string, exits 0, and the library main container
starts.

Verification

```bash
kubectl get pod -n $NS -l app=mstr-env-<id>-library
# Expected: 2/2 Running (istio-proxy + library main)

kubectl get mstrenvironment -n $NS
# Expected: library no longer in errorMessage. Status may still show
# SERVICE_DISRUPTION if other services (universalSemantic, coordinator, etc.)
# remain broken — those are independent failures.

# Clean up the debug pod:
kubectl delete pod pvc-library-helper -n $NS
# The stash directory /tmp/library-pre-fix-<TS> is now empty (contents moved
# back in step 4) — it persists on the PVC but takes ~0 bytes. Optionally
# clean it up via another exec.
```

Why this is safe

- `/tmp/library` content is preserved throughout (step 2 moves, step 4 moves
  back). At most ~10 seconds where the deployment's `file-initializer` sees
  an empty dir and mkdirs the skeleton.
- The marker contents come verbatim from the operator-generated init
  container spec — we are writing exactly what the Job would have written
  on success. No content drift.
- The library-init Job's actual side effects beyond chown are: ensuring
  certain subdirs exist (file-initializer — also done by the deployment's
  identical init step), and running `migrate-web-applications` (a PV layout
  migration that is a no-op when `pv_version.txt` already matches the
  current layout). So skipping the Job loses nothing meaningful for an
  env that previously ran on this version.

Why not bump the chown init container memory limit instead

The Job is Helm-managed. The resource limits live in the operator's chart
values. `MstrEnvironment.spec.serviceConfigOverrides` does not expose a
knob for init container resources on the library-init Job. Patching the
Job spec directly is rejected (pod templates are immutable), and
recreating the Job by hand races against the operator's next helm
upgrade. The upstream fix is for the bootstrap to use `chown -R`
(single process) or `xargs -P10` instead of `-P0`.

Discovered on 3mfe8 (2026-05-27) during a stale-PVC upgrade.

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

## Common failure: universal-semantic coordinator CrashLoop, poisoned persisted config

Symptoms

- `mstr-env-<id>-universal-semantic-coordinator-*` in `CrashLoopBackOff` with a
  very high restart count (e.g. 2891). The main container logs:

```text
ERROR  io.trino.server.Server - Configuration is invalid
Errors:
1) Invalid value '2.147483647e+09' for type int (property 'node-scheduler.max-splits-per-node') ...
2) Configuration property 'scheduler.http-client.max-requests-queued-per-destination' was not used.
   Did you mean to use 'exchange.http-client.max-requests-queued-per-destination'?
```

- Often the upstream cause of a stuck `0xxx → 0yyy` upgrade: the coordinator
  never goes Ready, helm `--wait` times out and leaves a `pending-upgrade`
  release secret, which then trips the [unrecoverable cache](#operator-stuck-in-unrecoverable-cache).

Root cause

Trino reads `/etc/trino/config.properties`, which is **persisted on the shared
PVC** (`mstr-env-<id>-persistent-storage`, subPath `<env>/unisemantic/config`),
NOT the configmap. On each pod **creation**, init container
`bootstrap-coordinator-config` runs `bootstrap-config.sh` → `merge_properties`
to merge the configmap (`mstr-env-<id>-universal-semantic-coordinator`, key
`config.properties`) into the persisted file. That merge **only overwrites keys
listed in `OVERRIDE_KEYS_ARRAY`, and never deletes persisted keys** — so a bad
value baked in by an earlier/half-finished USL version sticks forever. The
configmap can be perfectly correct (`node-scheduler.max-splits-per-node=8192`)
and the pod still crashes on the persisted poison
(`...=2.147483647e+09`, Integer.MAX_VALUE rendered in scientific notation, which
no Trino int parser accepts). Frequently paired with a frozen mid-upgrade
**version skew** — image from one branch (`m2021-.-...00142`, newer Trino) vs
config from another (`m2606`/older) → the renamed-property error. A coherent
upgrade (matching image+config, e.g. `m2606-.-...00241`) makes the renamed
property acceptable again; the scientific-notation `max-splits` is the part that
breaks **every** Trino version.

Diagnose / fix (in place — do NOT delete the pod)

The PVC is `ReadWriteMany` (NFS), so mount it in a debug pod alongside the live
(crashlooping) coordinator. Pull a small image through JFrog — anonymous
`aws-cli:latest` returns 401:

```bash
NS=env-<id>
cat <<'EOF' | kubectl apply -n $NS -f -
apiVersion: v1
kind: Pod
metadata:
  name: usl-config-inspect
  annotations: {sidecar.istio.io/inject: "false"}
spec:
  restartPolicy: Never
  imagePullSecrets: [{name: jfrog-secret}]
  containers:
  - name: shell
    image: jfrog.internal.microstrategy.com/dockerhub-docker-thirdparty-remote/busybox:latest
    command: ["sleep","3600"]
    volumeMounts: [{name: pv, mountPath: /pv}]
  volumes:
  - name: pv
    persistentVolumeClaim: {claimName: mstr-env-<id>-persistent-storage}
EOF
kubectl wait --for=condition=Ready pod/usl-config-inspect -n $NS --timeout=90s

CFG=/pv/mstr-env-<id>/unisemantic/config/config.properties
kubectl exec usl-config-inspect -n $NS -- sh -c "cp $CFG ${CFG}.poison-bak"
kubectl exec usl-config-inspect -n $NS -- sh -c "
  sed -i 's|^node-scheduler.max-splits-per-node=.*|node-scheduler.max-splits-per-node=8192|' $CFG
  sed -i '/^scheduler.http-client.max-requests-queued-per-destination=/d' $CFG"
```

Then **wait for the CrashLoopBackOff to cycle the main container (≤5 min)**. A
container restart re-reads the persisted file and does NOT re-run the bootstrap,
so the edit is picked up and Trino starts (the pod goes `2/2 Running`,
`ready=true`). **Do NOT `kubectl delete pod`** — pod recreation re-runs the
bootstrap merge from the still-stale configmap and re-adds the bad
`scheduler.http-client...` line, re-poisoning the file.

When the operator later completes a coherent upgrade it rolls a new versioned
deployment (`...-coordinator-v11-6-0600-<uslver>-N`) on the matching image; its
bootstrap merges the new configmap into your cleaned persisted base and starts
clean (0 restarts). The old USL-version deployment lingers at `1/1` and is
garbage-collected by the `usl-cleanup-orphans` cronjob. Delete the
`usl-config-inspect` debug pod when done. Discovered on jlonq (2026-06-01).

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
keyed by the CR uid. Plain spec re-applies, generation bumps, and repeated
`eks-clear-err` runs all flow past the cache check and do nothing.

Diagnose

```bash
bash skills/eks-env/scripts/eks-doctor.sh <alias>
```

If the `Unrecoverable-cache check` section is red, stop patching the CR and
use one of the recovery paths below.

### Fix — preferred: CR-side recovery via `env-resume-monitoring` (no admin)

The operator exposes `cloud.microstrategy.com/env-resume-monitoring` as a
CR-side recovery trigger. Webhook precondition: `status.environmentStatus`
must be `ERROR` (uppercase enum) — otherwise the webhook rejects the
annotation with `Illegal operation, recover environment can only be performed
when the environment is Error`.

```bash
eks-resume <alias>
```

That wraps the safe two-step sequence (status-patch to `ERROR` with
`--field-manager=fabric8-kubernetes-client` so no stale `kubectl-patch`
manager is left behind, then apply the annotation) and verifies for up to 90s
that the cache events stop firing. After it succeeds the env will likely
transition to `OPERATOR_ERROR` or another non-RUNNING state from whatever
helm failure was previously masked under the cache — re-run `eks-doctor` to
see the new top signal, fix it, then re-apply your spec change.

Discovered on 3mfe8 (2026-05-27). Some operator versions do not honor the
annotation at all — instead of the `Illegal operation` precondition rejection,
the `eks-resume` annotate step fails with

```text
Error from server (InternalError): Internal error occurred: failed calling
webhook "mstr-env-validate.v1beta1.k8s": ... an error on the server ("unknown")
```

This is the `mstr-validator` webhook erroring **specifically** on
`env-resume-monitoring` (ordinary annotations on the same CR still succeed) —
the wedged operator can't service its own resume. It is consistent, not a
blip: retrying never lands. When you see this webhook error (vs `Illegal
operation`), stop retrying path A and go to the fallback. Confirmed on jlonq
(2026-06-01, build 0187 / 26.06).

### Fix — fallback: clear the status, then restart the mstr-operator pod (cluster-admin)

Use when `eks-resume` reports the annotation didn't take or fails with the
webhook `InternalError` above. **A bare operator restart is NOT enough** — the
fresh operator re-derives the `ErrorState` from the CR's stale
`.status.errorMessage` (operator log: `Init a controller(state: ...ErrorState@xxxx)`
then `has same uuid, reuse`) and wedges again. You must clear the status first,
then restart so the fresh pod reads it clean.

The cluster-admin kubeconfig already exists: `~/.kube/config` context
**`sa-context-Cluster-CTC`** (user `sa-user` → EKS `https://10.16.34.50:6443`).
The operator deploy is `mstr-operator-deployment` in ns `mstr-operator`. This
affects every environment that operator manages — coordinate before running.

```bash
# 0) admin context (the per-env kubeconfigs are namespace-scoped and can't do this)
unset KUBECONFIG && kubectl config use-context sa-context-Cluster-CTC

# 1) clear the stale terminal status (status subresource — bypasses the webhook;
#    fabric8 manager so no stale kubectl-patch manager is left behind).
#    The CR name is NOT reliably the namespace (45 of 76 envs) — derive it.
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --subresource status --type=merge \
  -p '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'

# 2) restart the operator — clearing status alone won't evict the sticky in-memory state
kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator
kubectl rollout status  deploy/mstr-operator-deployment -n mstr-operator
```

The fresh operator reads `RUNNING` / empty error, sees
`installedBuildNumber < spec.buildNumber`, and re-runs `helm upgrade` on its
own (no generation bump needed) — `ErrorState → UPGRADING → RUNNING`. If a
helm lock is also present (an orphan `pending-upgrade` release secret →
`another operation in progress`), delete that secret first or the retry hits
the same lock:

```bash
kubectl get secret -n <ns> -l owner=helm \
  -o custom-columns=NAME:.metadata.name,STATUS:.metadata.labels.status | sort
# back up, then delete the lone pending-upgrade secret so helm reverts to the last 'deployed'
kubectl get secret sh.helm.release.v1.<release>.vN -n <ns> -o yaml > /tmp/helm-vN.bak.yaml
kubectl delete secret sh.helm.release.v1.<release>.vN -n <ns>
```

After the new operator pod is Ready, run `eks-doctor <alias>` again to confirm
the cache events stop and watch the env converge. On jlonq the underlying
blocker that originally failed the upgrade was a USL Trino config poison — see
[universal-semantic coordinator: poisoned persisted config](#common-failure-universal-semantic-coordinator-crashloop-poisoned-persisted-config).

### After recovery: pushing a follow-on spec change

The admission webhook still gates spec mutations on `controllerState=RUNNING`
and `environmentStatus=RUNNING`. Once the cache is cleared, status-patch to
`RUNNING` (see [Admission webhook blocks spec changes](#admission-webhook-blocks-spec-changes)
below) and immediately run your wrapper. The operator will overwrite the
status override on its next reconcile (~1 min), so the window is short.

If `eks-jfrog`'s whole-document `kubectl apply` fails with
`strict decoding error: unknown field "spec.serviceConfigOverrides[*].containerEnvs"`
(or another legacy field the current CRD rejects), fall back to a focused
merge-patch that carries only the JFrog-relevant fields:

```bash
# After eks-jfrog --no-apply has patched the local YAML, extract the four
# fields that matter and apply them directly:
python3 - <<'PY' > /tmp/jfrog-patch.json
import yaml, json
y = yaml.safe_load(open('/Users/xuyin/Documents/Repository/eks/<namespace>.yaml'))
s = y['spec']
print(json.dumps({"spec": {
    "buildNumber":      s["buildNumber"],
    "imageRegistry":    s["imageRegistry"],
    "imagePullSecrets": s["imagePullSecrets"],
    "imageTags":        s["imageTags"],
}}))
PY

source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client \
  --type=merge \
  --patch-file=/tmp/jfrog-patch.json
```

This bypasses CRD strict validation of the unrelated legacy fields while still
pinning the build via the same field-manager the operator uses.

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
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client \
  --type=merge --subresource status \
  --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'
```

This status-subresource patch is intentionally different from patching an
operator-owned Secret. The explicit `--field-manager=fabric8-kubernetes-client`
matches the operator's manager and avoids leaving stale `kubectl-patch`
ownership behind.

---

## Common failure: paconsumer CrashLoop, Platform Analytics warehouse migration aborts (upgrade frozen)

Symptoms

- An upgrade to a new build looks **stuck**: `eks-version <alias>` shows
  `spec.buildNumber` ahead of `status.installedBuildNumber`, and `eks-doctor`
  reports `controllerState=SERVICE_DISRUPTION` with
  `errorMessage: ... paconsumer:ERROR | paconsumer is CrashLoopBackOff`.
- The **operator is otherwise healthy and reconciling** (live
  `EnvironmentRealTimeMonitor` log lines for the env, `metadata.generation` and
  `.status.installedGeneration` differ by ≤1). This is **not** an operator fault
  or the [unrecoverable cache](#operator-stuck-in-unrecoverable-cache) — the
  upgrade is gated on env health.
- Pod `mstr-env-<id>-paconsumer-*` is in `CrashLoopBackOff`. Its container log is
  short and ends with:

```text
Restoring Platform Analytics Warehouse from CSV backup and upgrading the database
ERROR: Platform Analytics Data Migration Tool failed with exit code 1
```

The **detailed SQL error is NOT in the container log** — the Java migration tool
writes its detail to an emptyDir (`/opt/MicroStrategy/platform-analytics/log`)
that is lost on each pod recreation, so `kubectl logs` only shows the wrapper.

### Why the upgrade is frozen

The operator will not advance `installedBuildNumber` / finalize the helm upgrade
while a core service (`paconsumer`) is `ERROR`; the env stays
`SERVICE_DISRUPTION`. So a failing PA migration silently blocks the **entire**
version bump. **Fix the migration → paconsumer goes Ready → env returns to
RUNNING → the operator auto-finalizes the held upgrade** (rolls the remaining
images, reaches RUNNING). You do not separately re-trigger the upgrade.

### Diagnose — read the warehouse Postgres log on the PVC (the real error)

The PA warehouse is a database **inside the repository Postgres**
(`WHHOST=mstr-env-<id>-repository`, `WHPORT=5432`, `WHDB=platform_analytics_wh`),
whose server log is persisted on the shared PVC — so the exact failing
`STATEMENT` survives even though paconsumer is crashlooping. Mount the
persistent-storage PVC (RWX/NFS) in a debug pod:

```bash
NS=env-<id>
cat <<'EOF' | kubectl apply -n $NS -f -
apiVersion: v1
kind: Pod
metadata: {name: pa-log-reader, annotations: {sidecar.istio.io/inject: "false"}}
spec:
  restartPolicy: Never
  imagePullSecrets: [{name: jfrog-secret}]
  containers:
  - name: reader
    image: jfrog.internal.microstrategy.com/dockerhub-docker-thirdparty-remote/busybox:latest
    command: ["sleep","3600"]
    volumeMounts: [{name: pv, mountPath: /pv}]
  volumes:
  - name: pv
    persistentVolumeClaim: {claimName: mstr-env-<id>-persistent-storage}
EOF
kubectl wait --for=condition=Ready pod/pa-log-reader -n $NS --timeout=90s

# ContainerState is at subPath <env-id> on the PVC; PG logs rotate by weekday.
LOG=/pv/mstr-env-<id>/repository/log/postgresql-$(date +%a).log
kubectl exec pa-log-reader -n $NS -- sh -c "grep -nE 'ERROR:|STATEMENT:' $LOG | tail -40"
```

The blocking error **repeats at the paconsumer crashloop cadence (~every
5–6 min)** — that periodicity is how you separate the migration's DDL error from
one-off PA report/cube query noise (sporadic `column ... does not exist` bursts
from dashboards are **not** the blocker). The recurring `ERROR:` plus its
`STATEMENT:` is the migration's exact failing DDL. Match it to one of two
root causes.

### Variant A — stale `etl_pa_version` marker (migration re-applies an already-present DDL)

Signature: recurring `ERROR: column "<x>" of relation "<table>" already exists`
with `STATEMENT: ALTER TABLE <table> ADD COLUMN ...` and no `IF NOT EXISTS`
(seen on pqc3c: `custom_application_id` on `agg_fact_client_executions`).

Root cause: the migration decides which DDL files to run by checking
`platform_analytics_wh.etl_pa_version` (rows named `Platform_Analytics_DDL.<version>`,
filetype `DDL`). The CSV backup that seeded the warehouse carries an
`etl_pa_version.csv` that is **one (or more) revisions behind the actual restored
schema** — the schema already has that version's objects, but its marker row is
missing. The migration re-runs that version's DDL, the non-idempotent
`ADD COLUMN` collides, the whole tool aborts (exit 1), and it dies at the **same
statement on every restart** without ever advancing. `installedBuildNumber`
stays frozen.

Fix (non-destructive — record the missing marker; **do NOT drop columns**):

1. Find the exact marker filename the migration expects, from the paconsumer
   image's baked DDL scripts (run a throwaway pod on the paconsumer image):

```bash
PACIMG=$(kubectl get deploy mstr-env-<id>-paconsumer -n $NS -o jsonpath='{.spec.template.spec.containers[0].image}')
kubectl run pa-ddl-inspect -n $NS --restart=Never --image="$PACIMG" \
  --overrides='{"spec":{"imagePullSecrets":[{"name":"jfrog-secret"}]}}' --command -- sleep 3600
kubectl wait --for=condition=Ready pod/pa-ddl-inspect -n $NS --timeout=120s
# e.g. .../Platform_Analytics_DDL.11.3.9.2.sql  → marker "Platform_Analytics_DDL.11.3.9.2"
kubectl exec pa-ddl-inspect -n $NS -- sh -c 'grep -rl "ADD COLUMN custom_application_id" / 2>/dev/null | grep -i "\.sql"'
```

2. Verify **every** change in that DDL version is already present in the live
   schema (only then is skipping it safe). The repository Postgres superuser is
   **`mstr`** over the local socket — **not** `postgres`:

```bash
RP=$(kubectl get pod -n $NS -o name | grep -m1 'repository-' | sed 's#pod/##')
RC=$(kubectl get pod "$RP" -n $NS -o jsonpath='{.spec.containers[0].name}')
kubectl exec -n $NS "$RP" -c "$RC" -- psql -U mstr -d platform_analytics_wh -c \
  "select column_name from information_schema.columns
     where table_schema='platform_analytics_wh' and table_name='agg_fact_client_executions'
       and column_name in ('custom_application_id','client_cache_type_id','sum_client_view_time','sum_client_request_time');"
```

3. Insert the missing marker into **both** the live table **and** the backup CSV
   (or the next restore re-introduces the stale state). Match the CSV's existing
   column order/format:

```bash
# live table
kubectl exec -n $NS "$RP" -c "$RC" -- psql -U mstr -d platform_analytics_wh -c \
  "insert into platform_analytics_wh.etl_pa_version(filename,filetype,insert_ts)
     values ('Platform_Analytics_DDL.11.3.9.2','DDL', now());"
# backup CSV on the PVC
kubectl exec pa-log-reader -n $NS -- sh -c \
  "printf 'Platform_Analytics_DDL.11.3.9.2,DDL,%s\n' \"$(date -u +%FT%TZ)\" \
     >> /pv/mstr-env-<id>/dbs/platform_analytics/etl_pa_version.csv"
```

4. Restart paconsumer and let the migration work through the rest of the chain:

```bash
kubectl rollout restart deploy/mstr-env-<id>-paconsumer -n $NS
```

   With the one stale marker filled, the migration skips that DDL and proceeds;
   it then legitimately applies and marks every later version (on pqc3c:
   `11.3.9.1 → 11.6.5.1`, 54 → 126 markers). paconsumer goes `2/2` Ready, the env
   clears `SERVICE_DISRUPTION`, and the operator auto-rolls the held build to
   completion.

**Why insert the marker instead of dropping the column:** the DDL file is one
logical unit and a partial run can have applied several of its statements.
Dropping the single colliding column just moves the failure to the next
already-applied statement in the same file (whack-a-mole). Recording the version
marker skips the whole file in one shot and is data-safe.

### Variant B — guardless `DROP TABLE` on tables the restore never materialized

Signature: recurring `ERROR: relation "<table>" does not exist` with
`STATEMENT: DROP TABLE <table> CASCADE` and no `IF EXISTS` (e.g.
`lu_ai_question_type`, `fact_ai_subscription_info`). A newer migration step drops
tables this older CSV backup never created, and the bare `DROP TABLE ... CASCADE`
aborts the tool.

Fix: create an empty stub table so the `DROP` succeeds, **owned by the PA role**
(`mstr_pa`, not `mstr`/`postgres`) so later steps can manipulate it; then restart
paconsumer as in Variant A and iterate if the next restart surfaces another
missing table:

```bash
kubectl exec -n $NS "$RP" -c "$RC" -- psql -U mstr -d platform_analytics_wh -c \
  "create table if not exists platform_analytics_wh.lu_ai_question_type();
   alter table platform_analytics_wh.lu_ai_question_type owner to mstr_pa;"
```

### Verify / cleanup

```bash
kubectl get pod -n $NS | grep paconsumer     # 2/2 Running, restart count stops climbing
eks-version <alias>                          # installedBuildNumber catches up to spec
eks-doctor  <alias>                          # controllerState back to RUNNING
kubectl delete pod pa-log-reader pa-ddl-inspect -n $NS --ignore-not-found
```

Discovered on pqc3c (Variant A, stale marker, 2026-06-30); the guardless-DROP
(Variant B) was seen earlier on the same family of envs.

---

## Common failure: integrity-service CrashLoopBackOff (Test Center migrator skipped upgrade DDL)

Symptoms

- `actionStatus: UPGRADE FAILED ... integrityService is CrashLoopBackOff`, env in
  `SERVICE_DISRUPTION`. `eks-doctor` names the CrashLooping pod and routes here.
- Very high restart counts that keep climbing (419 on 54nav), and the **head** of the
  pod log looks completely healthy — Tomcat starts, `Successfully create tables`,
  `Database migration completed successfully`. Read the **tail**.

This is a **product-side defect and it is older than it looks**. It predates the
[26.09 version-ahead mistake](known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags)
(mtnd7 failing since 2026-07-25, 3mfe8 since 07-20, wix8a since 07-30) — that bump merely
hid it behind the `NOT_FOUND`-everything cascade, which is why it appears to *arrive*
when you roll a version back. It reproduces on **both** the `m2021` and `m2608`
integrity-service tags, so it is not an image-pin problem.

### Mechanism — an exclusive range that skips same-version DDL

Test Center has no Flyway/Liquibase. `test-center-service-bootstrap/main.js` runs
`test-center-service-migrator.jar` on every pod start, and the migrator picks upgrade
scripts by walking `upgrade/<4-part-version>/meta` for versions in the range
`(installed, target]`, where `installed` is `max(version)` from the
`mstr_test_center.meta` table. On an env already stamped `11.6.0800` you get, verbatim
from the pod log:

```
DatabaseUpdater - The upgrade meta files are:                      <- empty
DatabaseUpdater - Start to upgrade database from version 11.6.0800 to version 11.6.0800
Database migration completed successfully                          <- applied nothing
```

Because the range is **exclusive at the start**, any DDL added to `upgrade/11.6.0800/`
*after* the DB was first stamped `11.6.0800` never runs. 54nav was stamped on 2026-07-13,
when that folder held only `unit_test_baseline.sql`; later 11.6.0800.xxxx builds added two
more files to the *same* folder, and those were silently skipped forever:

| script in `upgrade/11.6.0800/meta` | state on 54nav |
|---|---|
| `unit_test_baseline.sql` | applied (stamped 07-13) |
| `baseline_execution_artifact.sql` | **never applied** — table absent |
| `integrity_test_comparison.sql` | **never applied** — `comparison_type` absent |

Nothing else heals it: `createTables.sql` does **not** contain `comparison_type` (the
column exists only via that upgrade script), `spring.jpa.hibernate.ddl-auto: none` so
Hibernate will not self-heal, and the reassuring `Successfully create tables` line is
`CREATE TABLE IF NOT EXISTS` — a no-op that never adds a column. Fresh envs are fine
(they walk the whole chain); envs stamped early at a version are permanently broken.

**Tell it is looping without progressing:** the `meta` table re-stamps the same version on
every pod start — 1599 rows for 11.6.0800 on 54nav.

**Crash path.** `ExecutionStatusMigrationService.migrateExecutionStatuses` (line 64 → 117)
is an `ApplicationReadyEvent` listener. Its `findByExecutionStatus` select names
`comparison_type` → `SQLGrammarException` → the transaction is marked rollback-only →
`UnexpectedRollbackException` → `Application run failed` → exit 1 → CrashLoop. It fails
*after* Tomcat is up, which is why the head of the log is clean.

### Fix — apply the skipped scripts by hand

Verified on 54nav, 2026-07-31. **Re-extract the DDL from the image before applying this
anywhere else** — copy `/TestCenterService/test-center-service-migrator.jar` out of a temp
pod running the integrity-service image and read `upgrade/<ver>/meta` plus the `.sql`
files it names, rather than guessing a column type from this page.

Run against `mstr_test_center_service` as superuser `mstr` in the repository pod. Both
statements are `IF NOT EXISTS`, so re-running is harmless; `integrity_test_comparison` was
empty (0 rows), so the ALTER is free:

```sql
set schema 'mstr_test_center';
ALTER TABLE integrity_test_comparison ADD COLUMN IF NOT EXISTS comparison_type INT DEFAULT 0;
CREATE TABLE IF NOT EXISTS baseline_execution_artifact ( ... );   -- + 4 idx_bea_* indexes
ALTER TABLE baseline_execution_artifact OWNER TO mstr_test_center;
```

The owner line matters: the migrator connects as `mstr_test_center`, so a table created by
`mstr` would not match the rest of the schema. After the DDL,
`kubectl delete pod <integrity pod> -n $NS` — on 54nav it came up `2/2 Running` in ~70 s
after 419 restarts.

**Do NOT.**
- Do NOT re-pin the integrity-service image. Both tag lines carry the defect.
- Do NOT read the head of the pod log and conclude the service is healthy.
- Do NOT expect a pod delete alone to help — every restart re-runs the same empty
  migration and adds another `meta` row.

**Candidate `eks-doctor` deep check (not implemented):** compare `max(version)` in
`mstr_test_center.meta` against the scripts listed in the image's
`upgrade/<that version>/meta`, and flag any named script whose objects are absent from the
schema. That is the generic form of this bug and it will recur on the next version line.
It needs repository-pod exec plus a DDL inventory, so it was deliberately left out of the
per-env `eks-doctor`, which only detects `integrityService:ERROR` + CrashLoop and routes
here.

---

## Common failure: chart-vs-out-of-band secret drift (`references non-existent secret key`)

Symptoms

- iserver stuck at `Init:0/6` with **0 restarts** — no crash, no application log, because
  the container never starts.
- Pod events show `MountVolume.SetUp failed ... references non-existent secret key:
  license-update-key`.

**Root cause.** A helm revision bump added a **required** projected key to the
`passwords` secret — the chart projects `passwords/license-update-key` →
`/opt/mstr/.credentials/LICENSE_CONTROLLER_JWT` but does **not** create the `passwords`
secret. That secret is provisioned out-of-band by the env tooling and carries no
`app.kubernetes.io/managed-by=Helm` label, so helm will never reconcile the new key into
it. A projected secret item without `optional: true` is hard-required, so the kubelet
refuses to build the **whole** `secret-volume` and the pod waits in Init forever.

Confirm the regression by diffing helm revisions — the key count goes 0 → 1:

```bash
helm -n <ns> get manifest <rel> --revision <N-1> | grep -c license-update-key   # 0
helm -n <ns> get manifest <rel> --revision <N>   | grep -c license-update-key   # 1
```

**Fix.** Create the key. Empty is correct here: no license-controller service is deployed
on-prem, so the JWT is unused — the key only has to *exist* to satisfy the kubelet.

```bash
kubectl -n <ns> patch secret passwords --type=merge \
  -p '{"stringData":{"license-update-key":""}}'
```

**Do NOT.**
- Do NOT delete the pod to hurry it along. The kubelet's `FailedMount` backoff caps around
  2 min and it recovers on its own once the key exists.
- Do NOT treat the secret as corrupt and recreate it.

**Generalization — triage any `references non-existent secret key` after an upgrade as
chart-vs-out-of-band-secret drift, not as a corrupt secret.** Check ownership first:

```bash
kubectl get secret <name> -n <ns> -o jsonpath='{.metadata.labels}'
```

Empty labels mean helm does not own that secret and will never reconcile new keys into
it, so every future required-key addition lands as this same Init hang.
