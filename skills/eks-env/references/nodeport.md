# Expose iServer & Repository via NodePort

NodePort services let you connect to IServer (port 34952) and the metadata
repository (PostgreSQL, port 5432) directly from the EKS cluster network
(10.16.34.0/24) without going through Istio or a LoadBalancer.

---

## Quick reference — current NodePorts

| Alias | Service | Node IP | NodePort | Connect string |
|---|---|---|---|---|
| `u6btx` | iserver (client) | 10.16.34.103 | 31461 | `10.16.34.103:31461` |
| `u6btx` | iserver (admin) | 10.16.34.103 | 31925 | `10.16.34.103:31925` |
| `u6btx` | repository | 10.16.34.103 | 30485 | `psql -h 10.16.34.103 -p 30485` |
| `pq2sm` | iserver (client) | 10.16.34.107 | 31122 | `10.16.34.107:31122` |
| `pq2sm` | iserver (admin) | 10.16.34.107 | 30422 | `10.16.34.107:30422` |
| `pq2sm` | repository | 10.16.34.107 | 32159 | `psql -h 10.16.34.107 -p 32159` |

NodePort assignments are stored in `/Users/xuyin/Documents/Repository/eks/.env`:

```bash
source /Users/xuyin/Documents/Repository/eks/.env

# u6btx
echo "$ENV_AR1_NODE_IP:$ENV_AR1_ISERVER_NODEPORT"            # iserver client
echo "$ENV_AR1_NODE_IP:$ENV_AR1_ISERVER_ADMIN_NODEPORT"      # iserver admin
echo "$ENV_AR1_NODE_IP:$ENV_AR1_REPOSITORY_NODEPORT"         # postgres

# pq2sm
echo "$ENV_H3J_NODE_IP:$ENV_H3J_ISERVER_NODEPORT"            # iserver client
echo "$ENV_H3J_NODE_IP:$ENV_H3J_ISERVER_ADMIN_NODEPORT"      # iserver admin
echo "$ENV_H3J_NODE_IP:$ENV_H3J_REPOSITORY_NODEPORT"         # postgres
```

---

## NodePort service names

| Alias | iserver NodePort svc | repository NodePort svc |
|---|---|---|
| `u6btx` | `mstr-env-rtbin-iserver-nodeport` | `mstr-env-rtbin-repository-nodeport` |
| `pq2sm` | `mstr-env-0gcea-iserver-nodeport` | `mstr-env-0gcea-repository-nodeport` |

---

## Create / re-create NodePort services

Use the helper script (idempotent — uses `kubectl apply`):

```bash
bash skills/eks-env/scripts/expose-nodeport.sh u6btx
bash skills/eks-env/scripts/expose-nodeport.sh pq2sm
```

Or apply manually:

```bash
# iserver NodePort — u6btx
cat <<EOF | KUBECONFIG=/Users/xuyin/Documents/Repository/eks/env-ar1sr7v6ys5jhq96.kubeconfig kubectl apply -f -
apiVersion: v1
kind: Service
metadata:
  name: mstr-env-rtbin-iserver-nodeport
  namespace: env-ar1sr7v6ys5jhq96
spec:
  type: NodePort
  selector:
    statefulset.kubernetes.io/pod-name: mstr-env-rtbin-iserver-0
  ports:
    - name: iserver
      port: 34952
      targetPort: 34952
---
apiVersion: v1
kind: Service
metadata:
  name: mstr-env-rtbin-repository-nodeport
  namespace: env-ar1sr7v6ys5jhq96
spec:
  type: NodePort
  selector:
    app: mstr-env-rtbin-repository
  ports:
    - name: postgres
      port: 5432
      targetPort: 5432
EOF
```

```bash
# iserver NodePort — pq2sm
cat <<EOF | KUBECONFIG=/Users/xuyin/Documents/Repository/eks/env-h3j8i7mvvjo85j7g.kubeconfig kubectl apply -f -
apiVersion: v1
kind: Service
metadata:
  name: mstr-env-0gcea-iserver-nodeport
  namespace: env-h3j8i7mvvjo85j7g
spec:
  type: NodePort
  selector:
    statefulset.kubernetes.io/pod-name: mstr-env-0gcea-iserver-0
  ports:
    - name: iserver
      port: 34952
      targetPort: 34952
---
apiVersion: v1
kind: Service
metadata:
  name: mstr-env-0gcea-repository-nodeport
  namespace: env-h3j8i7mvvjo85j7g
spec:
  type: NodePort
  selector:
    app: mstr-env-0gcea-repository
  ports:
    - name: postgres
      port: 5432
      targetPort: 5432
EOF
```

---

## Verify NodePort is reachable

```bash
# Check the service exists and note the NodePort column
KUBECONFIG=/Users/xuyin/Documents/Repository/eks/env-ar1sr7v6ys5jhq96.kubeconfig \
  kubectl get svc -n env-ar1sr7v6ys5jhq96 --field-selector spec.type=NodePort

# Test TCP connectivity to iserver
nc -zv 10.16.34.103 31461

# Test PostgreSQL connection
psql -h 10.16.34.103 -p 30485 -U mstr -d <dbname>
```

---

## Update .env after NodePort changes

NodePorts are re-assigned by Kubernetes when services are deleted and recreated
(e.g. after an environment upgrade). After running `expose-nodeport.sh`, it
automatically writes the new values back to `/Users/xuyin/Documents/Repository/eks/.env`.

To update manually:

```bash
AR1_ISERVER_NP=$(KUBECONFIG=.../env-ar1sr7v6ys5jhq96.kubeconfig \
  kubectl get svc mstr-env-rtbin-iserver-nodeport -n env-ar1sr7v6ys5jhq96 \
  -o jsonpath='{.spec.ports[0].nodePort}')
# then edit .env with the new value
```

---

## Notes

- NodePort services are **not** created by the operator — they are manual and
  survive environment upgrades, but **not** environment recreation
  (`kubectl delete mstrenvironment`). Re-run `expose-nodeport.sh` after
  recreating an environment.
- The node IP comes from `pod.status.hostIP` of the iserver pod. It can change
  if the pod is rescheduled to a different node. Re-run `expose-nodeport.sh` to
  refresh it in `.env`.
- IServer listens on 34952 (client API) and 34962 (admin port). Both are exposed
  by the NodePort service. Other iserver ports (34962 = admin, 3333 = cluster,
  30241 = HTTPS) can be added by appending extra port entries to the NodePort
  service spec if needed.
