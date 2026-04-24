# Get Passwords

The passwords secret name is `mstr-env-<short-id>-passwords`. Find it then decode:

```bash
export KUBECONFIG=...

# Find the secret name
kubectl get secrets -n <namespace> | grep passwords

# Decode all keys
kubectl get secret <secret-name> -n <namespace> -o jsonpath='{.data}' \
  | python3 -c "
import json, sys, base64
d = json.load(sys.stdin)
for k, v in d.items():
    print(f'{k}: {base64.b64decode(v).decode()}')
"
```

Keys returned: `dss-admin-password`, `md-password`, `md-username`, `unified-password`, `unified-username`.
