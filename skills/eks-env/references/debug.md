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

## Common failure: CrashLoopBackOff on podmanager / coordinator / packagemanager

These all depend on Redis. Fix Redis first (see `secret "passwords" not found` above), then re-apply the YAML — the operator will reconcile.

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
