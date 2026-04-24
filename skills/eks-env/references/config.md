# Apply Config Overrides

**The admission webhook blocks updates while `STATUS=PROVISIONING`.** Wait for `RUNNING` first, then re-apply the YAML:

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl apply -f /Users/xuyin/Documents/Repository/eks/<namespace>.yaml
```

## Supported `serviceConfigOverrides` fields

- `replicas` (use plural — `replica` is rejected by the CRD)
- `resources.requests`
- `resources.limits`
- `enabled`

Full service list: https://cmc-portal.microstrategy.com/docs/User_Guide/Environment_Deploy/Customizations/Configure_Services.html#supported-services

## Example: iserver memory + replicas

```yaml
serviceConfigOverrides:
- name: iserver
  replicas: 1
  resources:
    limits:
      memory: 32Gi
```
