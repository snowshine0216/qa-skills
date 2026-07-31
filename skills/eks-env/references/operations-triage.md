# EKS environment operations triage

Use this index before changing an environment or restarting the cluster-wide
operator. It routes to the existing detailed runbooks.

## 1. Prove the cluster type

`eks-env` applies only to the internal EKS Anywhere cluster that exposes
`MstrEnvironment` resources. A `tec-l-*` host may instead be a single-node
k3s installation.

Read-only checks:

```bash
printf '%s\n' "${KUBECONFIG:-<unset>}"
kubectl config current-context
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}{"\n"}'
kubectl api-resources | grep -i mstrenvironment
```

- EKS Anywhere with `MstrEnvironment` resources: continue here.
- A host-local k3s API or `k3s --version`: stop using EKS scripts and use the
  `k3s-env` skill.
- Unknown target: do not switch contexts or restart anything until the server
  and cluster type are identified.

An authentication error such as “the server asked for client credentials” is
not evidence that the EKS operator is wedged.

## 2. Select the exact environment

Resolve the alias with `scripts/resolve-ns.sh`, export its namespace-scoped
kubeconfig with `scripts/use-ns.sh`, and pass the selected context explicitly.
Do not hand-type the namespace or assume the CR name equals it.

If the server is not the expected EKS API, stop. A wrong context can produce
`CLUSTER_UNREACHABLE` or `namespaces "env-…" not found`; neither proves the
environment was deleted.

## 3. Start with the read-only doctor

```bash
bash skills/eks-env/scripts/eks-doctor.sh <alias>
```

Use its first failing signal:

| Signal | Next action |
|---|---|
| Missing `passwords` or configuration Secret | Follow [debug.md](debug.md#common-failure-secret-passwords-not-found), repair the prerequisite, then apply |
| Service `ERROR` / `SERVICE_DISRUPTION` | Fix that service; a healthy operator will resume the held upgrade |
| Library/mobile `Init:5/6` | Run `eks-init-status`; wait while NFS bytes move |
| Admission webhook rejects non-RUNNING state | Follow [debug.md](debug.md#admission-webhook-blocks-spec-changes) |
| Repeated `NoUpdate … can not be recovered` | Follow the cache recovery below |
| `OPERATOR_ERROR` / `FieldManagerConflict` | Run `clear-operator-error.sh`, then retry through the safe wrapper |

## 4. Distinguish service, storage, webhook, and operator failures

1. **Service-health gate:** inspect the named failing service before touching
   the operator. Platform Analytics `paconsumer` failures, for example, hold an
   upgrade until the warehouse migration is repaired.
2. **NFS/init work:** a slow but moving `cp` is progress. Deleting its pod
   restarts the copy from byte zero.
3. **Admission webhook:** a spec rejection while the environment is disrupted
   can coexist with a healthy operator. Use only the documented short-lived
   status procedure and its field manager.
4. **Unrecoverable operator cache:** prefer `eks-resume <alias>`. If its webhook
   returns the documented persistent internal error, clear stale status before
   a coordinated cluster-admin operator restart. A bare restart is insufficient.
5. **FieldManagerConflict:** never fight it with more raw Secret patches. Clear
   stale ownership, then use the wrapper that preserves the `fabric8` manager.

## 5. Verify after recovery

Run `eks-doctor <alias>` again and confirm the original top signal cleared.
Then verify generation alignment, service status, and the requested spec or
image change. A temporary `RUNNING` status override is not proof of recovery.

Detailed symptom lookup remains in
[known-issues.md](known-issues.md) and [debug.md](debug.md).
