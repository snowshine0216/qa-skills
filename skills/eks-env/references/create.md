# Create Environment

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

## Generate a presigned S3 URL (7-day)

```bash
aws s3 presign "s3://<bucket>/<key>.tar.gz" --expires-in 604800
```

Presigned URLs expire — regenerate if the download pod shows a 403.

## Apply

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl apply -f <namespace>.yaml
```

After applying, monitor with:

```bash
kubectl get mstrenvironment <namespace> -n <namespace> -w
```

Status lifecycle: `PROVISIONING` → `RUNNING` (healthy) or `OUTAGE` (degraded).
