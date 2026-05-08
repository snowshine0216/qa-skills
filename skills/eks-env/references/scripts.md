# Scripts Reference

All scripts live in `skills/eks-env/scripts/` and accept either the short alias (`u6btx`, `pq2sm`) or the full namespace name.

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
```

`--restore-mysql`: waits for the environment to reach `RUNNING` (up to 10 min),
then automatically re-patches `odbcinst.ini` via `restore-mysql-odbc.sh`.
Use this flag whenever upgrading an environment that relies on MySQL ODBC 8.0 (e.g., `pq2sm`).

Edits the YAML file in-place and runs `kubectl apply`. After applying, monitor with:

```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
kubectl get mstrenvironment <namespace> -n <namespace> -w
```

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

## resolve-ns.sh — resolve alias to full namespace

```bash
bash skills/eks-env/scripts/resolve-ns.sh <alias-or-namespace>
```

Prints the full namespace name for a given short alias. Used internally by other scripts.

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
