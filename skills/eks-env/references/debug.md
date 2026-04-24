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
