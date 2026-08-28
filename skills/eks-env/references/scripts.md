# Scripts Reference

All scripts live in `skills/eks-env/scripts/` and accept either the short alias (`u6btx`, `pq2sm`) or the full namespace name.

---

## gen-kubeconfig.sh — generate a kubeconfig from a service-account token

```bash
bash skills/eks-env/scripts/gen-kubeconfig.sh \
  --cluster <name> \
  --server  <url> \
  --token   <sa-token> \
  --namespace <ns> \
  [--output <path>] \
  [--no-skip-tls-verify]
```

Generates a kubeconfig YAML and writes it to `$EKS_DIR/<namespace>.kubeconfig` (or `--output` path).

| Flag | Required | Description |
|---|---|---|
| `--cluster` | ✓ | Cluster name (e.g. `Cluster-CTC`) |
| `--server`  | ✓ | API server URL (e.g. `https://10.16.34.50:6443`) |
| `--token`   | ✓ | Service-account Bearer token (JWT) |
| `--namespace` | ✓ | Target namespace (e.g. `env-yi0xg96n`) |
| `--output`  |   | Custom output path; default `$EKS_DIR/<namespace>.kubeconfig` |
| `--no-skip-tls-verify` | | Enable TLS verification (default: skip) |

The generated context is named `sa-context-<cluster>` and uses credential name `sa-user`.

**Example — CTC cluster:**

```bash
eks-gen-kubeconfig \
  --cluster Cluster-CTC \
  --server  https://10.16.34.50:6443 \
  --token   "$(cat /tmp/sa-token.txt)" \
  --namespace env-yi0xg96n
# → writes /Users/xuyin/Documents/Repository/eks/env-yi0xg96n.kubeconfig

# Switch to it immediately:
eval "$(bash skills/eks-env/scripts/use-ns.sh env-yi0xg96n)"
kubectl get pods -n env-yi0xg96n
```

---

## use-ns.sh — switch to a namespace

```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
```

Exports `KUBECONFIG` for the namespace into your current shell. Use `eval` so the export takes effect in your session.

---

## get-version.sh — check build/installed version

```bash
bash skills/eks-env/scripts/get-version.sh <namespace>
```

Prints `spec.microstrategyVersion`, `status.installedVersion`, and `spec.internalRevision`.

Example output:
```
Namespace:         env-ar1sr7v6ys5jhq96
Desired version:   26.05
Installed version: 26.05
Build number:      11.6.0500.0153
internalRevision:  1
```

---

## update-env.sh — upgrade an environment

```bash
# Cross-version upgrade (change microstrategyVersion):
bash skills/eks-env/scripts/update-env.sh <namespace> --version 26.06

# Same-version upgrade (bump internalRevision for new Operator build or Helm chart):
bash skills/eks-env/scripts/update-env.sh <namespace> --revision 2

# Both at once:
bash skills/eks-env/scripts/update-env.sh <namespace> --version 26.06 --revision 1

# With automatic MySQL ODBC restore after upgrade (for envs using MySQL ODBC 8.0):
bash skills/eks-env/scripts/update-env.sh pq2sm --revision 4 --restore-mysql

# With automatic SAP BW driver restore after upgrade (for envs using SAP BW):
bash skills/eks-env/scripts/update-env.sh u6btx --revision 2 --restore-sap
```

`--restore-mysql`: waits for the environment to reach `RUNNING` (up to 10 min),
then automatically re-patches `odbcinst.ini` via `restore-mysql-odbc.sh`.
Use this flag whenever upgrading an environment that relies on MySQL ODBC 8.0 (e.g., `pq2sm`).

`--restore-sap`: waits for `RUNNING` (up to 10 min), then re-copies `libsapjco3.so`
and the SAP `/etc/services` entries via `restore-sap-bw.sh` and restarts the iserver
pod. Use this whenever upgrading an env that relies on SAP BW (e.g., `u6btx`) — the
driver lives on the image filesystem and is lost when the pod is replaced. Both flags
may be combined; each restore runs after the env reaches `RUNNING`.

Edits the YAML file in-place and runs `kubectl apply`. After applying, monitor with:

```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
kubectl get mstrenvironment -n <namespace> -w
```

For build-level image pinning, use `apply-jfrog-images.sh` instead of
`update-env.sh`:

```bash
# Latest container build from a creation branch:
bash skills/eks-env/scripts/apply-jfrog-images.sh <namespace> --branch m2605

# Exact container build version:
bash skills/eks-env/scripts/apply-jfrog-images.sh <namespace> --build 11.6.0600.0420
```

`--branch` resolves `latest_container_version` from the devops API. `--build`
skips that lookup and fetches docker tags directly for the supplied build.

---

## restore-mysql-odbc.sh — re-patch MySQL ODBC driver after pod restart

```bash
bash skills/eks-env/scripts/restore-mysql-odbc.sh <namespace>
```

Re-patches `odbcinst.ini` in the iserver container to redirect `[MySQL ODBC 8.0 Unicode Driver]`
to the PVC-backed driver at `/opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so`.

Must be run after every iserver pod restart or upgrade because `odbcinst.ini` lives on
the image filesystem (not PVC) and reverts to the default path after each pod replacement.

Idempotent — safe to run multiple times. Exits with error if the driver files are not yet
installed (see Step 1 in [mysql-odbc.md](mysql-odbc.md)).

---

## repair-msireg.sh — diagnose & repair corrupt MSIReg.reg

```bash
# Diagnose only — prints the truncated-line counts in both copies:
bash skills/eks-env/scripts/repair-msireg.sh <namespace>

# Apply the repair (backup + drop truncated lines):
bash skills/eks-env/scripts/repair-msireg.sh <namespace> --fix

# For envs not in the resolve-ns alias map:
bash skills/eks-env/scripts/repair-msireg.sh <namespace> --fix \
  --kubeconfig /Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
```

Use this when iserver loops with `MSTRCtl Error: Load registry key failed`
and the env is `OUTAGE`. The script:

1. Locates `iserver-0` and its container.
2. Counts lines starting with `[HKEY_` that don't end with `]` in:
   - `/opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg` (PVC source of truth)
   - `/opt/mstr/MicroStrategy/MSIReg.reg`               (workdir, what MSTRCtl reads)
3. With `--fix`: backs up each corrupt file as `<name>.corrupt-<UTC-ts>`
   and drops the truncated lines via `awk`.

Idempotent. The bootstrap retry loop picks up the fix on its next iteration
(~5s) — no `kubectl delete pod` required.

Exit codes: `0` healthy, `1` error, `2` corruption found in diagnose-only mode.

See [debug.md](debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed)
for the full failure analysis.

---

## eks-doctor.sh — read-only environment health probe

```bash
bash skills/eks-env/scripts/eks-doctor.sh <namespace>
```

Use this before retrying upgrades, JFrog pivots, or aiConfig changes on a stuck
environment. It reports:

- generation alignment between spec and installed status
- stale operator status writes
- admission webhook readiness (`controllerState` / `environmentStatus`)
- unrecoverable operator cache events
- pod image drift from `spec.imageRegistry`
- pod health summary
- stale `kubectl-patch` / `kubectl-edit` ownership on the ai-service config
   Secret

If the `Operator-owned secret ownership` section is red, recover with
`clear-operator-error.sh` before running `set-aiconfig.sh` again. See
[debug.md](debug.md#common-failure-operator_error-from-fieldmanagerconflict).

---

## clear-operator-error.sh — recover FieldManagerConflict OPERATOR_ERROR

```bash
bash skills/eks-env/scripts/clear-operator-error.sh <namespace>
```

Use this when an env is stuck in `OPERATOR_ERROR` after someone directly patched
or edited an operator-owned Secret. It removes stale `kubectl-patch` /
`kubectl-edit` managedFields ownership and resets the env status so the next
operator reconcile or wrapper apply can proceed. The status reset uses
`--field-manager=fabric8-kubernetes-client` so it does not leave a new
`kubectl-patch` manager on the status subresource.

After recovery, re-run the safe wrapper for the intended change. For aiConfig,
that wrapper is `set-aiconfig.sh`; do not retry a raw `kubectl patch secret`.

---

## set-aiconfig.sh — safely update aiConfig.json

```bash
bash skills/eks-env/scripts/set-aiconfig.sh <namespace> /path/to/aiConfig.json
```

Updates `data.aiConfig.json` in the operator-owned ai-service config Secret and
restarts the collaboration pod. The script avoids raw `kubectl patch secret`:
it reads the existing Secret, replaces only `aiConfig.json`, strips generated
metadata, then applies with Server-Side Apply as `fabric8`.

The script preflights `metadata.managedFields`. If stale `kubectl-patch` or
`kubectl-edit` ownership already exists, it stops and tells you to run
`clear-operator-error.sh` first. See [aiconfig.md](aiconfig.md).

---

## set-strategy-license.sh — rotate the Strategy license safely

```bash
bash skills/eks-env/scripts/set-strategy-license.sh <alias> [--dry-run] [--verify-only] [--allow-status-override]
```

Reads `STRATEGY_LIC` from the environment or the primary checkout's `.env`; the
environment value wins. The value is never printed or passed in a command
argument. The script creates a user-owned content-addressed Secret named
`strategy-license-<sha256-prefix>`, with data key `license`, then sets
`spec.licenseSecret` to that name and clears `spec.license`. It never changes a
controller-owned `mstr-env-*-license` Secret.

`--dry-run` prints the resolved CR and a redacted plan without mutations.
`--verify-only` performs the complete read-only generation, StatefulSet-volume,
rollout, and mounted-fingerprint verification; it does not require the CR to be
`RUNNING`. A normal apply requires `RUNNING`. With `--allow-status-override`,
the spec and transient `RUNNING` status are submitted in one merge patch, which
avoids the webhook status/spec race. A failed rollout verification restores the
prior `spec.licenseSecret` and `spec.license` through stdin-only patch data.

The operator copies the source key into its controller-owned runtime Secret's
`licensekey`; the iserver StatefulSet continues to mount that runtime Secret.
The apply waits for installed generation convergence, the unique iserver
runtime Secret fingerprint, rollout success, and the mounted license
fingerprint. It does not require the whole environment to become `RUNNING`
afterward. On **u6btx**,
run `bash skills/eks-env/scripts/restore-sap-bw.sh u6btx` after the iserver
rollout because the SAP BW image-filesystem components are recreated.

---

## resolve-ns.sh — resolve alias to namespace, and namespace to CR name

Sourced, not executed. Provides two functions used by every other script.

```bash
source skills/eks-env/scripts/resolve-ns.sh
ns=$(resolve_ns u6btx)                 # -> env-ar1sr7v6ys5jhq96
cr=$(resolve_cr_name "$ns")            # -> the CR's real metadata.name
```

### `resolve_ns <alias|namespace>`

Prints the full namespace for a short alias, or echoes back a namespace already
in the alias table. **Deliberately strict:** anything not in the table is
rejected with a non-zero exit, before any caller touches a kubeconfig or the
cluster. That is a safety guard, not an oversight — `migrate-nfs.sh` deletes an
entire environment, so a mistyped alias has to fail at this point. Adding an env
means adding it to the table *and* generating `$EKS_DIR/<ns>.kubeconfig` (see
[gen-kubeconfig.sh](#gen-kubeconfigsh--generate-a-kubeconfig-from-a-service-account-token)).

### `resolve_cr_name <namespace>`

Prints the `MstrEnvironment` CR's real `metadata.name` for a namespace. Requires
`KUBECONFIG` to already point at the right cluster. Non-zero (with a message
naming the namespace) when the namespace holds no CR.

**Always use this instead of assuming the CR is named after its namespace.**
It usually is — but **45 of 76 envs on this cluster are named something else**,
and the names follow no pattern:

| Namespace | CR name |
|---|---|
| `env-sjqgjxjkk9az583p` (osk33) | `mci-osk33-dev` |
| `env-yi0xg96n` | `agent-mizhu` |
| `env-3z781ckg` | `source` |
| `env-9ov42y4b` | `backup` |
| `env-guz7gw9m` | `target` |

Before this function existed, `kubectl get mstrenvironment <ns> -n <ns>` was
wired into eight scripts, so on those envs `eks-doctor` aborted with
`cannot fetch mstrenvironment/...` and `get-version.sh` silently printed nothing
at all. Discovered on osk33 (2026-07-27), fixed 2026-07-31.

---

## migrate-from-tanzu.sh — migrate an env from tanzu to EKS

```bash
# config-only (default)
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias>

# whole-environment migration
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --mode full

# preview only
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --dry-run

# unattended
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --yes
```

Reads `migration-config.json` to resolve tanzu and EKS coordinates by alias.
Writes a stage-level `progress.md` to
`output/eks-env/migration-tanzu-to-eks/<alias>/progress.md`. See
[migrate-from-tanzu.md](migrate-from-tanzu.md) for the full operator guide.
