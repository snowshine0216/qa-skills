# JFrog image override

Pivot an MstrEnvironment from the default Azure registry (`mstrcmcdev.azurecr.io`)
to the internal JFrog mirror (`jfrog.internal.microstrategy.com/mstr-docker-ci-virtual`)
with a fully-pinned `imageTags` block resolved from the official devops API.

Useful when:
- You want to test the latest container build from a creation branch (`m2605`,
  `m2606`, etc.) without waiting for the operator's default tag bump.
- You want to pin a specific container build number, e.g. `11.6.0600.0420`,
  across all service images.
- The Azure registry is throttled, unavailable, or out of sync with the latest CI
  pushes — the JFrog mirror has the canonical CI artifacts.
- You need build-level pinning across all 30+ container images for reproducible
  deploys.

## One-liners

```bash
# Latest container build from a creation branch
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx --branch m2605

# Exact container build version
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx --build 11.6.0600.0420
```

The `--branch` command:

1. Reads `JFROG_USER` and `JFROG_TOKEN` from
   `/Users/xuyin/Documents/Repository/quality-tool-suite/production/qanalyst/.env`
   (override with `--env-file`).
2. Creates / refreshes the `jfrog-secret` (`kubernetes.io/dockerconfigjson`)
   in the env's namespace.
3. `GET /api/version/official/latest?branch=<branch>` →
   `latest_container_version`.
4. `GET /api/docker/tags?query_version=<version>` → all 38+ image tags.
5. Backs up `$EKS_DIR/<ns>.yaml` to `<ns>.yaml.bak.<UTC-ts>` and rewrites:
   - `spec.imageRegistry` → `jfrog.internal.microstrategy.com/mstr-docker-ci-virtual`
   - `spec.imagePullSecrets` → `[jfrog-secret]`
   - `spec.buildNumber` → `<latest_container_version>`
   - `spec.imageTags` → every image returned by the API, plus four special cases
     (see below).
6. `kubectl apply -f <ns>.yaml`.

**Prerequisite:** the script patches a YAML on disk and exits
`Error: YAML not found: $EKS_DIR/<ns>.yaml` when only the kubeconfig exists (envs
created outside this skill). Dump the live CR to that path first — resolve the CR
name, it is often not the namespace:
`kubectl get mstrenvironment "$(resolve_cr_name "$NS")" -n "$NS" -o yaml > "$EKS_DIR/$NS.yaml"`
(strip `status` and server-set `metadata` fields before applying).

The `--build` command starts at step 4: it uses the exact value you pass as
`query_version`, writes that same value to `spec.buildNumber`, and never calls
the branch latest-version endpoint.

## Special-case tags

The devops-api `docker/tags` response covers all images built from the m26xx
source pipeline. A few entries don't come from that pipeline and are filled in
by the script:

| Key | Source | Notes |
|---|---|---|
| `mstr-mobile` | mirrors `biweb` | Mobile gateway always ships the same web build. |
| `aws-cli` | static `2.33.27` | Third-party tooling image. |
| `fluent-bit` | static `4.2.3` | Third-party log shipper. |
| `pause` | static `"3.2"` | Kubernetes infra container. |

Tweak the static versions in `scripts/lib/jfrog_yaml_patch.py` (`THIRD_PARTY_TAGS`).

## Common flags

```bash
# Dry run — patch the YAML but don't apply
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx --branch m2605 --no-apply

# Exact build dry run
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx \
  --build 11.6.0600.0420 --no-apply

# Custom registry (e.g. JFrog without the mstr-docker-ci-virtual path)
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx \
  --registry jfrog.internal.microstrategy.com/mstr-docker-virtual

# Different env file
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx \
  --env-file ~/.secrets/jfrog.env

# Skip secret creation (it already exists and is current)
bash skills/eks-env/scripts/apply-jfrog-images.sh u6btx --no-secret
```

## Recovering from `OPERATOR_ERROR` first

If the env is currently in `OPERATOR_ERROR` (often from a stale `kubectl-patch`
field manager on a sub-secret like `mstr-env-rtbin-ai-service-config`), the
admission webhook will block the spec apply with:

```
admission webhook "mstr-env-validate.v1beta1.k8s" denied the request:
Illegal state, environment is not in real time monitoring, can't perform the operation.
```

Run the recovery utility first:

```bash
bash skills/eks-env/scripts/clear-operator-error.sh u6btx
```

That:
1. Strips the offending field manager from the conflicting secret's
   `metadata.managedFields` (default secret: `mstr-env-rtbin-ai-service-config`,
   default manager: `kubectl-patch`).
2. Resets `.status.controllerState` / `.environmentStatus` /
   `.actionStatus.status` via the `/status` subresource so the webhook stops
   blocking spec edits. The operator overwrites this with real values on its
   next reconcile.
3. (Since 2026-05) Polls events for up to 90s after the reset and exits 2
   with a warning if the operator emits the
   `NoUpdate ... can not be recovered` pattern — that means the operator
   pod has cached an unrecoverable verdict for this CR and the script
   cannot fix it. See next section.

After that, re-run `apply-jfrog-images.sh`.

### When `clear-operator-error.sh` is not enough

If `clear-operator-error.sh` exits with the warning, or if you see recurring
events like:

```
Normal  NoUpdate  cloud.microstrategy.com/mstr-operator
  MstrEnvironment environment status is not updated as expected:
  The CR was failed last time and can not be recovered.
```

— the mstr-operator pod has cached an "unrecoverable" verdict for this CR
in memory. CR-side patches and re-applies will not clear it. Spec changes
will succeed at the API (generation will keep climbing) but the operator
will skip every reconcile, so no pods roll.

You need a **cluster-admin kubeconfig** and a global operator restart:

```bash
# From an admin context (NOT the per-namespace kubeconfig)
kubectl get deploy -A | grep -i mstr-operator
kubectl rollout restart deploy/<mstr-operator-deploy> -n <operator-ns>
```

Restart is global — affects every `MstrEnvironment` the operator manages.
After the new pod is Ready, run a quick health check and then re-run
`apply-jfrog-images.sh`:

```bash
export KUBECONFIG=$EKS_DIR/<ns>.kubeconfig
bash skills/eks-env/scripts/eks-doctor.sh <alias>
# When all signals are green, re-apply:
bash skills/eks-env/scripts/apply-jfrog-images.sh <alias> --branch <branch>
```

Full background and the prevention pattern (use the wrappers, never
`kubectl patch` an operator-owned secret) lives in
[debug.md](debug.md#operator-stuck-in-unrecoverable-cache).

## Verification after apply

```bash
export KUBECONFIG=$EKS_DIR/<ns>.kubeconfig
# No CR name — the namespace holds exactly one CR and it is usually NOT named
# after the namespace (45 of 76 envs); NAME below prints what it is really called.
kubectl get mstrenvironment -n <ns> \
  -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,\
CTRL:.status.controllerState,GEN:.metadata.generation,INSTGEN:.status.installedGeneration

# When INSTGEN catches up to GEN, the operator has applied your override:
kubectl get pods -n <ns> -o jsonpath='{range .items[*]}{.spec.containers[*].image}{"\n"}{end}' \
  | grep -c jfrog.internal.microstrategy.com
```
