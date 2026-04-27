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
```

Edits the YAML file in-place and runs `kubectl apply`. After applying, monitor with:

```bash
eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
kubectl get mstrenvironment <namespace> -n <namespace> -w
```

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
