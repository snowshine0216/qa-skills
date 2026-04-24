---
name: eks-env
description: Create, monitor, configure, and debug MicroStrategy environments on EKS Anywhere (CMC on-prem Kubernetes cluster).
version: 1.0.0
---

# EKS Anywhere Environment Management

Manages `MstrEnvironment` Custom Resources on the internal EKS Anywhere cluster (`https://10.16.34.50:6443`).
Kubeconfigs live in `/Users/xuyin/Documents/Repository/eks/`. Each kubeconfig is scoped to its own namespace.

## Environment Inventory

| Alias | Namespace | Kubeconfig | DNS |
|---|---|---|---|
| `u6btx` | `env-ar1sr7v6ys5jhq96` | `env-ar1sr7v6ys5jhq96.kubeconfig` | `mci-u6btx-dev.hypernow.microstrategy.com` |
| `pq2sm` | `env-h3j8i7mvvjo85j7g` | `env-h3j8i7mvvjo85j7g.kubeconfig` | `mci-pq2sm-dev.hypernow.microstrategy.com` |

All scripts accept either the short alias (`u6btx`, `pq2sm`) or the full namespace name.

---

## 0. Shell setup (one-time)

Add to `~/.zshrc` then run `source ~/.zshrc`:

```bash
cat >> ~/.zshrc << 'EOF'

# EKS env aliases
EKS_DIR="/Users/xuyin/Documents/Repository/eks"
EKS_SCRIPTS="/Users/xuyin/Documents/Repository/qa-skills/skills/eks-env/scripts"

eks-use()     { eval "$($EKS_SCRIPTS/use-ns.sh $1)"; }
eks-version() { bash $EKS_SCRIPTS/get-version.sh $1; }
eks-update()  { bash $EKS_SCRIPTS/update-env.sh "$@"; }

alias u6btx='eks-use u6btx'
alias pq2sm='eks-use pq2sm'
EOF

source ~/.zshrc
```

After setup, daily usage:

```bash
u6btx                          # switch KUBECONFIG to env-ar1sr7v6ys5jhq96
pq2sm                          # switch KUBECONFIG to env-h3j8i7mvvjo85j7g

eks-version u6btx              # check version of u6btx env
eks-version pq2sm              # check version of pq2sm env

eks-update u6btx --revision 2  # same-version upgrade on u6btx
eks-update pq2sm --version 26.06  # cross-version upgrade on pq2sm
```

---

## 1. Connect to a namespace

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl get pods -n <namespace>
```

---

## 2. Create an environment (YAML template)

Fill all `<placeholders>`. The `imageRegistry`, `imagePullSecrets`, `tlsSecretName`, and `storageClassName` are pre-provisioned — do not change them unless you know what you're doing.

```yaml
apiVersion: cloud.microstrategy.com/v1
kind: MstrEnvironment
metadata:
  name: <namespace>
  namespace: <namespace>
  labels:
    env-owner: <firstname_at_domain.com>   # @ not allowed in labels
spec:
  microstrategyVersion: "<version>"        # e.g. "26.05" — quotes required
  environmentType: sandbox
  environmentSize: 64
  persistentVolumeClaimSpecOverrides:
    resources:
      requests:
        storage: 100
    storageClassName: nfs-client-provisioner-storage-class
  imageRegistry: mstrcmcdev.azurecr.io
  imagePullSecrets:
    - image-pull-secret
  dnsEntry: <namespace>.hypernow.microstrategy.com
  networkPolicies:
    dnsPort: 53
  ingressController:
    type: istio
    tlsSecretName: hypernow-certificate-secret
    cloudLBConfiguration:
      service:
        type: LoadBalancer
  restoreFrom:
    preset: curl
    presetSettings:
      url: "<presigned-s3-url>"
  # Optional — remove if defaults are fine
  serviceConfigOverrides:
  - name: iserver
    replicas: 1
    resources:
      limits:
        memory: 32Gi
```

Generate a 7-day presigned URL from S3:

```bash
aws s3 presign "s3://<bucket>/<key>.tar.gz" --expires-in 604800
```

Apply:

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl apply -f <namespace>.yaml
```

---

## 3. Monitor status

```bash
export KUBECONFIG=...
kubectl get mstrenvironment -n <namespace> -w
# or watch pods
kubectl get pods -n <namespace> -w
```

Status lifecycle: `PROVISIONING` → `RUNNING` (healthy) or `OUTAGE` (degraded).

The `MESSAGE` column shows current sub-state (e.g. `Waiting for downloading backup file...`, `MstrBak job is running`).

---

## 4. Apply config overrides (iserver memory, replicas)

**The admission webhook blocks updates while `STATUS=PROVISIONING`.** Wait for `RUNNING` first, then re-apply the YAML:

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl apply -f /Users/xuyin/Documents/Repository/eks/<namespace>.yaml
```

Supported `serviceConfigOverrides` fields: `replicas`, `resources.requests`, `resources.limits`, `enabled`. Full service list: https://cmc-portal.microstrategy.com/docs/User_Guide/Environment_Deploy/Customizations/Configure_Services.html#supported-services

---

## 5. Get passwords

The passwords secret name is `mstr-env-<short-id>-passwords`. Find it then decode:

```bash
export KUBECONFIG=...
# find the secret name
kubectl get secrets -n <namespace> | grep passwords

# decode all keys
kubectl get secret <secret-name> -n <namespace> -o jsonpath='{.data}' \
  | python3 -c "
import json, sys, base64
d = json.load(sys.stdin)
for k, v in d.items():
    print(f'{k}: {base64.b64decode(v).decode()}')
"
```

Keys returned: `dss-admin-password`, `md-password`, `md-username`, `unified-password`, `unified-username`.

---

## 6. Debug OUTAGE

```bash
export KUBECONFIG=...
# Get full status with error messages
kubectl get mstrenvironment <namespace> -n <namespace> -o yaml | grep -A 10 "status:"

# List non-running pods
kubectl get pods -n <namespace> --no-headers | grep -v Running | grep -v Completed

# Logs for a crashing pod
kubectl logs <pod-name> -n <namespace> --previous
```

### Common failure: `secret "passwords" not found`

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

### Common failure: CrashLoopBackOff on podmanager / coordinator / packagemanager

These all depend on Redis. Fix Redis first (see above), then re-apply the YAML — the operator will reconcile.

---

## 7. Delete an environment

```bash
export KUBECONFIG=...
kubectl delete mstrenvironment <namespace> -n <namespace>
```

---

## 8. DNS record

After the environment reaches `RUNNING`, contact the EKS cluster admin to add the DNS record for `<namespace>.hypernow.microstrategy.com`.

---

## Scripts

Reusable shell scripts live in `skills/eks-env/scripts/`.

### get-version.sh — check build/installed version

```bash
bash skills/eks-env/scripts/get-version.sh <namespace>
```

Prints `spec.microstrategyVersion`, `status.installedVersion`, and `spec.internalRevision`.

Example:
```
Namespace:         env-ar1sr7v6ys5jhq96
Desired version:   26.05
Installed version: 26.05
internalRevision:  1
```

---

### use-ns.sh — switch to a namespace

```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
```

Exports `KUBECONFIG` for the namespace into your current shell. Use `eval` so the export takes effect in your session.

---

### update-env.sh — upgrade an environment

```bash
# Cross-version upgrade (change microstrategyVersion):
bash skills/eks-env/scripts/update-env.sh <namespace> --version 26.06

# Same-version upgrade (new Operator build or Helm chart — bump internalRevision):
bash skills/eks-env/scripts/update-env.sh <namespace> --revision 2

# Both at once:
bash skills/eks-env/scripts/update-env.sh <namespace> --version 26.06 --revision 1
```

Edits the YAML file in-place and runs `kubectl apply`. After applying, monitor with:
```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
kubectl get mstrenvironment <namespace> -n <namespace> -w
```

---

## Notes

- Presigned URLs expire — use `--expires-in 604800` (7 days) and regenerate if the download pod shows a 403.
- `@` is not valid in Kubernetes label values — encode as `_at_` (e.g. `xuyin_at_strategy.com`).
- The admission webhook (`mstr-env-validate.v1beta1.k8s`) blocks spec changes while `PROVISIONING` — always wait for `RUNNING` before patching.
- `replica` (singular) is rejected by the CRD — use `replicas` (plural).
