---
name: eks-env
disable-model-invocation: true
description: Create, monitor, configure, and debug MicroStrategy environments on EKS Anywhere (CMC on-prem Kubernetes cluster).
version: 1.0.1
command: echo "doc-only skill — use an explicit eks-env script from SKILL.md"
---

# EKS Anywhere Environment Management

Manages `MstrEnvironment` Custom Resources on the internal EKS Anywhere cluster (`https://10.16.34.50:6443`).
Kubeconfigs live in `/Users/xuyin/Documents/Repository/eks/`. Each kubeconfig is scoped to its own namespace.

## Environment Inventory

| Alias | Namespace | Kubeconfig | DNS |
|---|---|---|---|
| `u6btx` | `env-ar1sr7v6ys5jhq96` | `env-ar1sr7v6ys5jhq96.kubeconfig` | `mci-u6btx-dev.hypernow.microstrategy.com` |
| `pq2sm` | `env-h3j8i7mvvjo85j7g` | `env-h3j8i7mvvjo85j7g.kubeconfig` | `mci-pq2sm-dev.hypernow.microstrategy.com` |
| `v85h4` | `env-mdhjqg9uxfde763c` | `env-mdhjqg9uxfde763c.kubeconfig` | `mci-v85h4-dev.hypernow.microstrategy.com` |
| `wix8a` | `env-6gkvdnj2qdswsvp4` | `env-6gkvdnj2qdswsvp4.kubeconfig` | `mci-wix8a-dev.hypernow.microstrategy.com` |
| `o2fz9` | `env-bbgp86oxt9myb7h9` | `env-bbgp86oxt9myb7h9.kubeconfig` | `mci-o2fz9-dev.hypernow.microstrategy.com` |
| `jlonq` | `env-o0glv9rywnajqv7i` | `env-o0glv9rywnajqv7i.kubeconfig` | `mci-jlonq-dev.hypernow.microstrategy.com` |
| `pkb3f` | `env-8s08da361qq2jqje` | `env-8s08da361qq2jqje.kubeconfig` | `mci-pkb3f-dev.hypernow.microstrategy.com` |
| `3mfe8` | `env-5lih6wl7pvpnrygl` | `env-5lih6wl7pvpnrygl.kubeconfig` | `mci-3mfe8-dev.hypernow.microstrategy.com` |
| `9ahb2` | `env-xt7onwm5e9yt8dwa` | `env-xt7onwm5e9yt8dwa.kubeconfig` | `mci-9ahb2-dev.hypernow.microstrategy.com` |
| `cainb` | `env-fa80od80v0elfksv` | `env-fa80od80v0elfksv.kubeconfig` | `mci-cainb-dev.hypernow.microstrategy.com` |
| `lod74` | `env-kozcqnp2we5nr1uk` | `env-kozcqnp2we5nr1uk.kubeconfig` | `mci-lod74-dev.hypernow.microstrategy.com` |
| `4stze` | `env-mpqydjxdyfe5wx7c` | `env-mpqydjxdyfe5wx7c.kubeconfig` | `mci-4stze-dev.hypernow.microstrategy.com` |
| `osk33` | `env-sjqgjxjkk9az583p` | `env-sjqgjxjkk9az583p.kubeconfig` | `mci-osk33-dev.hypernow.microstrategy.com` |
| `54nav` | `env-523sfnijw6d27c3c` | `env-523sfnijw6d27c3c.kubeconfig` | `mci-54nav-dev.hypernow.microstrategy.com` |
| `am299` | `env-68hgi1qx77vmlf38` | `env-68hgi1qx77vmlf38.kubeconfig` | `mci-am299-dev.hypernow.microstrategy.com` |
| `yga50` | `env-2ukq4dq8kj59x8fw` | `env-2ukq4dq8kj59x8fw.kubeconfig` | `mci-yga50-dev.hypernow.microstrategy.com` |
| `yfwtn` | `env-9u04tp2pe646y7ag` | `env-9u04tp2pe646y7ag.kubeconfig` | `mci-yfwtn-dev.hypernow.microstrategy.com` |
| `54kcg` | `env-smb00our579r08q9` | `env-smb00our579r08q9.kubeconfig` | `mci-54kcg-dev.hypernow.microstrategy.com` |
| `ac4b2` | `env-4ehx2ylx9ulp9co0` | `env-4ehx2ylx9ulp9co0.kubeconfig` | `mci-ac4b2-dev.hypernow.microstrategy.com` |
| `h7kzr` | `env-e45tfatj5belyziv` | `env-e45tfatj5belyziv.kubeconfig` | `mci-h7kzr-dev.hypernow.microstrategy.com` |
| `mtnd7` | `env-92ux75gfn2esv6zl` | `env-92ux75gfn2esv6zl.kubeconfig` | `mci-mtnd7-dev.hypernow.microstrategy.com` |
| `pqc3c` | `env-rbu1u1xg3lt4eqjv` | `env-rbu1u1xg3lt4eqjv.kubeconfig` | `mci-pqc3c-dev.hypernow.microstrategy.com` |
| `dgkcx` | `env-bt0pzi9c` | `env-bt0pzi9c.kubeconfig` | `mci-dgkcx-dev.hypernow.microstrategy.com` |

All scripts accept either the short alias (`u6btx`, `pq2sm`, `v85h4`, `wix8a`, `o2fz9`, `am299`, `mtnd7`, `pqc3c`, etc.) or the full namespace name.

---

## Shell setup (one-time)

Add to `~/.zshrc` then run `source ~/.zshrc`:

```bash
cat >> ~/.zshrc << 'EOF'

# EKS env aliases
EKS_DIR="/Users/xuyin/Documents/Repository/eks"
EKS_SCRIPTS="/Users/xuyin/Documents/Repository/qa-skills/skills/eks-env/scripts"

eks-use()          { eval "$($EKS_SCRIPTS/use-ns.sh $1)"; }
eks-version()      { bash $EKS_SCRIPTS/get-version.sh $1; }
eks-update()       { bash $EKS_SCRIPTS/update-env.sh "$@"; }
eks-migrate()      { bash $EKS_SCRIPTS/migrate-from-tanzu.sh "$@"; }
eks-aiconfig()     { bash $EKS_SCRIPTS/set-aiconfig.sh "$@"; }
eks-aiconfig-v2()  { bash $EKS_SCRIPTS/set-aiconfig-v2.sh "$@"; }
set-strategy-license() { bash $EKS_SCRIPTS/set-strategy-license.sh "$@"; }
eks-sap()          { bash $EKS_SCRIPTS/restore-sap-bw.sh "$@"; }
eks-msireg()       { bash $EKS_SCRIPTS/repair-msireg.sh "$@"; }
eks-backup()       { bash $EKS_SCRIPTS/backup-to-s3.sh "$@"; }
eks-backup-sso()   { bash $EKS_SCRIPTS/backup-sso-s3.sh "$@"; }
eks-migrate-nfs()  { bash $EKS_SCRIPTS/migrate-nfs.sh "$@"; }
eks-jfrog()        { bash $EKS_SCRIPTS/apply-jfrog-images.sh "$@"; }
eks-clear-err()    { bash $EKS_SCRIPTS/clear-operator-error.sh "$@"; }
eks-resume()       { bash $EKS_SCRIPTS/resume-monitoring.sh "$@"; }
eks-doctor()       { bash $EKS_SCRIPTS/eks-doctor.sh "$@"; }
eks-operator-watch() { bash $EKS_SCRIPTS/eks-operator-watch.sh "$@"; }
eks-init-status()  { bash $EKS_SCRIPTS/eks-init-status.sh "$@"; }
eks-gen-kubeconfig() { bash $EKS_SCRIPTS/gen-kubeconfig.sh "$@"; }

alias u6btx='eks-use u6btx'
alias pq2sm='eks-use pq2sm'
alias v85h4='eks-use v85h4'
alias wix8a='eks-use wix8a'
alias o2fz9='eks-use o2fz9'
alias jlonq='eks-use jlonq'
alias pkb3f='eks-use pkb3f'
alias 3mfe8='eks-use 3mfe8'
alias 9ahb2='eks-use 9ahb2'
alias cainb='eks-use cainb'
alias lod74='eks-use lod74'
alias am299='eks-use am299'
alias yga50='eks-use yga50'
alias yfwtn='eks-use yfwtn'
alias 54kcg='eks-use 54kcg'
alias ac4b2='eks-use ac4b2'
alias h7kzr='eks-use h7kzr'
alias mtnd7='eks-use mtnd7'
alias pqc3c='eks-use pqc3c'
alias dgkcx='eks-use dgkcx'
EOF

source ~/.zshrc
```

Daily usage:

```bash
u6btx                          # switch KUBECONFIG to env-ar1sr7v6ys5jhq96
pq2sm                          # switch KUBECONFIG to env-h3j8i7mvvjo85j7g
v85h4                          # switch KUBECONFIG to env-mdhjqg9uxfde763c
wix8a                          # switch KUBECONFIG to env-6gkvdnj2qdswsvp4
o2fz9                          # switch KUBECONFIG to env-bbgp86oxt9myb7h9
3mfe8                          # switch KUBECONFIG to env-5lih6wl7pvpnrygl
9ahb2                          # switch KUBECONFIG to env-xt7onwm5e9yt8dwa
cainb                          # switch KUBECONFIG to env-fa80od80v0elfksv
lod74                          # switch KUBECONFIG to env-kozcqnp2we5nr1uk
am299                          # switch KUBECONFIG to env-68hgi1qx77vmlf38
mtnd7                          # switch KUBECONFIG to env-92ux75gfn2esv6zl
pqc3c                          # switch KUBECONFIG to env-rbu1u1xg3lt4eqjv

eks-version u6btx              # check version of u6btx env
eks-update u6btx --revision 2  # same-version upgrade on u6btx
eks-update pq2sm --version 26.06  # cross-version upgrade on pq2sm
eks-update pq2sm --revision 4 --restore-mysql  # upgrade + auto-restore MySQL ODBC after RUNNING
eks-update u6btx --revision 2 --restore-sap    # upgrade u6btx + auto-restore SAP BW after RUNNING
eks-sap u6btx                                  # manually restore SAP BW driver after pod restart
eks-msireg u6btx                               # diagnose corrupt MSIReg.reg (iserver "Load registry key failed")
eks-msireg u6btx --fix                         # repair: drop truncated [HKEY_ headers from PV + workdir copies
eks-aiconfig v85h4 /tmp/aiconfig.json  # legacy: update aiConfig.json in operator-owned AI secret (pre-26.05)
eks-aiconfig-v2 v85h4 /tmp/aiConfig.json /tmp/llm_cloud_config.json  # 26.05+: user-owned secret + spec.aiConfigSecret
set-strategy-license u6btx --dry-run               # preview a redacted Strategy-license rotation
eks-jfrog u6btx --branch m2605                 # pin to the latest container build from creation branch m2605
eks-jfrog u6btx --build 11.6.0600.0420         # pin to an exact container build version
eks-jfrog u6btx --branch m2605 --no-apply      # patch YAML only (no kubectl apply)
eks-clear-err u6btx                            # recover env from OPERATOR_ERROR (FieldManagerConflict)
eks-resume 3mfe8                               # CR-side recovery from operator unrecoverable cache (no admin)
eks-doctor u6btx                               # per-env at-a-glance health probe (operator-stuck / image drift / pod health)
eks-operator-watch                             # CLUSTER-WIDE operator reconcile-health probe (catches boot informer race); exit 0=healthy 1=wedged
eks-operator-watch --quiet --notify            # cron mode: silent unless WEDGED, then macOS notification (+ Teams if TEAMS_WEBHOOK_URL)
eks-operator-watch install-cron                # install a launchd LaunchAgent that runs the probe every 1 hr and alerts on WEDGED
eks-operator-watch uninstall-cron              # remove the launchd LaunchAgent
eks-init-status o2fz9                          # diagnose stuck library/mobile init Jobs (cp -a hung on NFS), interactive recovery
eks-init-status o2fz9 --no-prompt              # diagnose only (no deletion prompt)

# Generate a kubeconfig from a service-account token
eks-gen-kubeconfig --cluster Cluster-CTC --server https://10.16.34.50:6443 \
  --token "<sa-token>" --namespace env-yi0xg96n
# Output: /Users/xuyin/Documents/Repository/eks/env-yi0xg96n.kubeconfig

# Persistent-backup convention
#
# "Persist backup <alias>" means: create a verified backup with the local AWS SSO
# workflow and retain it in the permanent bucket under the environment alias:
# s3://mci-dev-mstrbak/<alias>/. This is the default durable destination; do not
# use the static-credential handler path for a persistent backup unless the user
# explicitly requests it or AWS SSO is unavailable.
#
# Backup to S3 (see references/backup.md for full documentation)
#
# Two paths — pick by how you authenticate to S3:
#
# (a) eks-backup — in-cluster handler ships the tarball using a STATIC
#     access-key/secret stored as a Kubernetes secret. Use when you have a
#     long-lived IAM key pair.
export BACKUP_ACCESS_KEY="YOUR_ACCESS_KEY"
export BACKUP_SECRET_KEY="YOUR_SECRET_KEY"
export BACKUP_S3_ENDPOINT="https://s3.us-east-1.amazonaws.com"
export BACKUP_S3_BUCKET="mci-dev-backups"
eks-backup o2fz9              # backup o2fz9 to S3 (requires kubeconfig + network access)

# (b) eks-backup-sso — uses your LOCAL aws session (after `aws sso login`).
#     No static secret. Submits a fileHandler-less MstrBackup (tarball made
#     in-cluster, no upload), spawns a read-only helper pod, gzip-verifies the
#     archive, then uploads pod->S3 via boto3 with your exported SSO creds
#     (kubectl-exec streaming truncates multi-GB files, so the transfer runs
#     cluster->S3, not through your laptop). Default bucket mci-dev-mstrbak,
#     folder defaults to env_name (e.g. mci-pq2sm-dev). Size verified end-to-end.
aws sso login                                  # establish the local session first
eks-backup-sso pq2sm                           # -> s3://mci-dev-mstrbak/mci-pq2sm-dev/mci-pq2sm-dev-iserver-0-<ts>.tar.gz
eks-backup-sso pq2sm --s3-url s3://mci-dev-mstrbak/mci-pq2sm-dev/   # explicit destination prefix
eks-backup-sso pq2sm --bucket my-bucket --keep-cr                  # override bucket, retain the CR
# Persisted backup (permanent convention):
eks-backup-sso u6btx --s3-url s3://mci-dev-mstrbak/u6btx/          # -> s3://mci-dev-mstrbak/u6btx/<object>.tar.gz

eks-migrate jlonq                 # config-only migration of jlonq from tanzu
eks-migrate jlonq --mode full     # full migration including biweb

eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 --backup --dry-run  # preview NFS move
eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 --backup            # backup, recreate on NFS-103, restore
eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 \
  --backup-s3 s3://mci-dev-mstrbak/mci-pq2sm-dev/<object>.tar.gz                            # reuse an existing backup
```

---

## Upgrade decision guide

Use `eks-version <alias>` before and after any upgrade to see `spec.microstrategyVersion`, `status.installedVersion`, `status.installedBuildNumber`, and `spec.internalRevision`.

| Goal | Command | What it changes |
|---|---|---|
| Upgrade to a product release version | `eks-update <alias> --version 26.06` | `spec.microstrategyVersion`; lets the operator choose the matching default images |
| Same-version operator/chart rebuild | `eks-update <alias> --revision 2` | `spec.internalRevision`; useful when the product version stays the same |
| Upgrade to latest container build from a creation branch | `eks-jfrog <alias> --branch m2605` | Resolves `latest_container_version` for the branch, then writes `spec.buildNumber` and full `spec.imageTags` |
| Upgrade to an exact container build version | `eks-jfrog <alias> --build 11.6.0600.0420` | Skips branch latest lookup and writes `spec.buildNumber=11.6.0600.0420` plus matching `spec.imageTags` |

`eks-update` and `eks-jfrog` are different upgrade paths. Use `eks-update` for product version/internal revision upgrades. Use `eks-jfrog` when the requested target is a creation branch such as `m2605` / `m2606` or a concrete container build number. Add `--restore-mysql` or `--restore-sap` to `eks-update` when the env depends on drivers that live on the image filesystem; after an `eks-jfrog` rollout, run `eks-sap` / `eks-msireg` / `eks-doctor` as needed based on the env state.

---

## Connect to a namespace

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl get pods -n <namespace>
```

## Monitor status

```bash
kubectl get mstrenvironment -n <namespace> -w
kubectl get pods -n <namespace> -w
```

Status lifecycle: `PROVISIONING` → `RUNNING` (healthy) or `OUTAGE` (degraded).

## Monitor the cluster-wide operator (catch the boot informer race)

`eks-doctor` is **per-env and reactive**. The failure that silently froze reconcile
for ~10h is **cluster-wide**: the single `mstr-operator` hits a boot-time informer
race (`DynamicNamespaceConfiguration - Informer not ready after 30 attempts, giving
up`). The pod stays `Running` (restarts=0) and the *timer* monitor keeps every env
looking `RUNNING`, but the *event-driven* reconcile is dead — a new build / generation
bump is never delivered. The fix is to **restart the operator**; the point of this
probe is to find out *before* it costs you 10 hours.

```bash
eks-operator-watch                 # one-shot probe; exit 0 = healthy, 1 = WEDGED, 2 = unreachable
eks-operator-watch --watch 300     # foreground loop every 5 min
eks-operator-watch --quiet --notify   # silent unless WEDGED, then a macOS notification
```

Two independent detectors (read-only, via the cluster-admin context
`sa-context-Cluster-CTC` in `~/.kube/config`):

1. **Boot-log classifier** — per operator pod, the most-recent boot marker must be
   `Operator is fully started and all event sources are healthy`, not an
   `Informer not ready ... giving up` / `informer manually stopped before starting`.
2. **Reconcile liveness** (log-independent) — across all envs, the newest operator
   *status-write* (`managedFields`) must be **newer** than the newest operator pod
   `startTime` (i.e. the running operator has reconciled since boot). Note:
   `observedGeneration` / `lastReconcileTime` are empty on every env on this operator
   build, so they are **not** used.

When `WEDGED`, the probe prints the exact remediation:
`kubectl --context sa-context-Cluster-CTC -n mstr-operator rollout restart deploy/mstr-operator-deployment`
— then re-run and confirm both pods log the healthy line. A bare restart can hit the
same race (restart again); expect an OOM (exit137) on the first new leader as the
backlog drains; envs still showing a build/gen gap afterward need a
`spec.internalRevision` (STRING) bump.

**Before you restart, two hard-won guards** (details in
[references/known-issues.md](references/known-issues.md)):

- **Check ACR reachability first** — `nc -vz 20.49.102.149 443` (or scan for any
  cluster-wide `ImagePullBackOff`). If the ACR blob endpoint is down, NO new operator
  pod can pull/boot, so a restart converts a recoverable single-pod wedge into a
  stuck-with-no-escape wedge. Hold all operator actions until ACR recovers, and do
  NOT `kubectl delete` the surviving leader (you'd drop to zero operator pods).
- **Cap at ~2 restarts.** If a fresh leader logs `Couldn't start informer` 100+ times
  then goes silent with zero `all event sources are healthy`, the informer race is
  **persistent** (namespace churn wins every boot), not stochastic — more restarts and
  leadership-failover roulette will not converge. Restart into a churn-quiet window or
  escalate to the platform/operator team.

**Run it automatically on your Mac** (launchd LaunchAgent — modern macOS "cron"; only
fires while the Mac is awake, so an overnight stall is caught on next wake):

```bash
eks-operator-watch install-cron               # every 1 hr; logs -> ~/Library/Logs/eks-operator-watch.log
eks-operator-watch install-cron --interval 300   # every 5 min instead
eks-operator-watch uninstall-cron             # remove it
export TEAMS_WEBHOOK_URL=...                   # (optional) also POST a Teams card on WEDGED
```

## Delete an environment

```bash
# The CR is NOT reliably named after its namespace — derive it, never assume
# (see the first bullet under Notes). resolve_cr_name refuses to guess when the
# namespace holds 0 or more than 1 CR, which matters here: the next line deletes.
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS") || exit 1
kubectl delete mstrenvironment "$CR" -n "$NS"
```

**Caveats — the finalizer does not clean up everything:**

- The shared `<release>-persistent-storage` PVC is **NOT** auto-deleted; the
  finalizer leaves it behind. Reusing the namespace keeps the old PVC (and its old
  NFS). Delete it explicitly if you want a clean recreate:
  `kubectl delete pvc <release>-persistent-storage -n <namespace>`.
- A `MstrEnvironmentRecord` CR **survives** the delete (its `TERMINATED` printer
  column is not a real deletion — `deletionTimestamp` stays empty). The admission
  webhook then blocks recreate with "Environment record already exists, clean it
  first" until you `kubectl delete mstrenvironmentrecord "$CR"` — the record carries the **CR's** name, not the namespace's (57 of 89 differ), so passing the namespace deletes nothing and says so silently.

See [references/migrate-nfs.md](references/migrate-nfs.md#gotchas) for the full
delete-and-recreate sequence (set the old PV to `Retain` first, DNS/LB-IP
re-assignment, post-recreate reapply of MySQL/SAP/configOverride).

## DNS record

After the environment reaches `RUNNING`, contact the EKS cluster admin to add the DNS record for `<namespace>.hypernow.microstrategy.com`.

---

## Reference

| Topic | File |
|---|---|
| Start here: EKS-vs-k3s scope, context preflight, `eks-doctor`, and ordered recovery | [references/operations-triage.md](references/operations-triage.md) |
| Create a new environment (YAML template, S3 presign) | [references/create.md](references/create.md) |
| Apply config overrides (replicas, memory) | [references/config.md](references/config.md) |
| Get passwords | [references/passwords.md](references/passwords.md) |
| Debug OUTAGE / common failures | [references/debug.md](references/debug.md) |
| Symptom-indexed runbook for field incidents (ACR-outage restart trap, collab CrashLoop triad, `collabServer` service-name/CRD validation gap, nightly-revert traps, NFS wedges, cgr-family image breaks, upgrade wedges, login-hang I/O starvation) | [references/known-issues.md](references/known-issues.md#collab-crashloopbackoff-triad) |
| Backup environment to S3 — static-secret handler (`eks-backup`) and local AWS-SSO upload (`eks-backup-sso`) | [references/backup.md](references/backup.md) |
| Script reference (get-version, use-ns, update-env, gen-kubeconfig) | [references/scripts.md](references/scripts.md) |
| Enable MySQL ODBC 8.0 driver (install + odbc.ini + odbcinst.ini) | [references/mysql-odbc.md](references/mysql-odbc.md) |
| Edit Library configOverride.properties (feature flags, service URLs) | [references/library-config-override.md](references/library-config-override.md) |
| Expose iserver & repository via NodePort + save to .env | [references/nodeport.md](references/nodeport.md) |
| Tanzu → EKS migration (`migrate-from-tanzu.sh`) | [references/migrate-from-tanzu.md](references/migrate-from-tanzu.md) |
| Migrate an env to a different NFS storage class (normalized recreate spec, state retention/readback, separate DNS handoff) | [references/migrate-nfs.md](references/migrate-nfs.md) — `scripts/migrate-nfs.sh` |
| Re-patch MySQL ODBC after pod restart/upgrade | `scripts/restore-mysql-odbc.sh` |
| Enable SAP BW (sapjco3 driver + services entries) | [references/sap-bw.md](references/sap-bw.md) |
| Re-patch SAP BW after pod restart/upgrade | `scripts/restore-sap-bw.sh` |
| Set AI config — legacy direct-edit and 26.05+ `spec.aiConfigSecret` flow | [references/aiconfig.md](references/aiconfig.md) |
| Repair corrupt MSIReg.reg (iserver "Load registry key failed") | `scripts/repair-msireg.sh` ([debug.md](references/debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed)) |
| Pivot env to JFrog registry with per-image build pins | [references/jfrog-images.md](references/jfrog-images.md) |
| Recover env from OPERATOR_ERROR (FieldManagerConflict on sub-secret) | `scripts/clear-operator-error.sh` ([debug.md](references/debug.md#common-failure-operator_error-from-fieldmanagerconflict)) |
| CR-side recovery from operator unrecoverable cache (env-resume-monitoring annotation, no admin) | `scripts/resume-monitoring.sh` ([debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache)) |
| At-a-glance env health probe (operator-stuck cache / image drift / stale ai-service Secret ownership) | `scripts/eks-doctor.sh` ([debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache)) |
| Cluster-wide operator reconcile-health probe (boot informer race / event-loop dead) — exit 0/1, launchd cron + notify | `scripts/eks-operator-watch.sh` (see "Monitor the cluster-wide operator" below) |
| Diagnose stuck library/mobile init Jobs (cp -a hung on NFS) with interactive recovery | `scripts/eks-init-status.sh` ([debug.md](references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs)) |
| library-init / mobile-init `change-pv-owner` OOMKilled (xargs -P0 vs 256 MiB) — manual stash + marker write | [debug.md](references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled) |
| Operator stuck in unrecoverable cache (NoUpdate / can not be recovered) — incl. env-resume webhook-reject + clear-status-then-restart fallback | [debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache) |
| universal-semantic coordinator CrashLoop ("Configuration is invalid") — poisoned persisted /etc/trino config on PVC; fix in place, don't delete pod | [debug.md](references/debug.md#common-failure-universal-semantic-coordinator-crashloop-poisoned-persisted-config) |
| Admission webhook blocks spec applies (controllerState != RUNNING) | [debug.md](references/debug.md#admission-webhook-blocks-spec-changes) |
| paconsumer CrashLoop freezes an upgrade — PA warehouse migration aborts (stale `etl_pa_version` marker → "column already exists"; or guardless `DROP` → "relation does not exist") — read warehouse PG log on PVC, INSERT missing marker / stub table, don't drop columns | [debug.md](references/debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen) |

---

## Expose iServer & Repository NodePorts

NodePort services let you reach iserver (34952) and the metadata repository
(PostgreSQL, 5432) directly from the cluster network without Istio.

Create or refresh both services and update `.env` in one command:

```bash
bash skills/eks-env/scripts/expose-nodeport.sh u6btx
bash skills/eks-env/scripts/expose-nodeport.sh pq2sm
bash skills/eks-env/scripts/expose-nodeport.sh lod74
```

Current NodePorts (written to `/Users/xuyin/Documents/Repository/eks/.env`):

| Alias | Node IP | iserver (client) | iserver (admin) | repository |
|---|---|---|---|---|
| `u6btx` | 10.16.34.103 | 31461 | 31925 | 30485 |
| `pq2sm` | 10.16.34.107 | 31122 | 30422 | 32159 |
| `lod74` | 10.16.34.112 | 30197 | 30297 | 31075 |

NodePorts survive upgrades but **not** environment recreation — re-run the
script after `kubectl delete mstrenvironment`. See
[references/nodeport.md](references/nodeport.md) for full details.

---

## SAP BW Connection

SAP BW requires two files in the iserver container plus sapms protocol entries in `/etc/services`.

**What persists (PVC — no action after upgrade):**
- `sapjco3.jar` → `/opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar`
- `MSIReg.reg` JCO Ver.3 classpath → set in the **per-pod** `…/iServer/<pod>/MSIReg.reg` **+** `…/iServer/MSIReg.reg.template` (NOT `…/iServer/MSIReg.reg` — the server doesn't read that one; the workdir copy `/opt/mstr/MicroStrategy/MSIReg.reg` that MSTRSvr loads regenerates from the per-pod + template on each start)

**What needs restoring after every pod restart/upgrade (image FS):**
- `libsapjco3.so` → `/opt/mstr/MicroStrategy/install/lib/`
- `/etc/services` sapms entries (ports 3625/3681)
- the JCO classpath reload — `restore-sap-bw.sh` restarts the iserver only if the loaded workdir copy is stale, then re-stages the image-FS bits **after** the restart

**Restore after pod restart (u6btx and any env with SAP BW):**

```bash
eks-sap u6btx
# or
bash skills/eks-env/scripts/restore-sap-bw.sh u6btx
```

**Auto-restore during upgrade:**

```bash
eks-update u6btx --revision 2 --restore-sap
```

SAP driver files live at `/Users/xuyin/Documents/Repository/sap-driver/` (`libsapjco3.so`, `sapjco3.jar`).

See [references/sap-bw.md](references/sap-bw.md) for one-time setup steps and verification commands.

**Envs with SAP BW enabled:** `u6btx` (configured 2026-05-06)

---

## Repair iserver MSIReg.reg corruption

If the env is `OUTAGE` with `iserver:ERROR` and the iserver container logs
loop on `MSTRCtl Error : main() caught MBase::BaseException. Load registry
key failed.`, the per-pod `MSIReg.reg` has truncated section headers (lines
starting with `[HKEY_…` but missing the closing `]`). The bootstrap merge
occasionally produces this after a build upgrade and the corruption then
sticks across pod restarts because the file is on the PVC.

```bash
eks-msireg u6btx                # diagnose only — prints truncated-line counts
eks-msireg u6btx --fix          # back up & drop truncated lines from both copies

# Env not in the alias map? Use the kubeconfig path directly:
bash skills/eks-env/scripts/repair-msireg.sh <namespace> --fix \
  --kubeconfig /Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
```

The script repairs both copies that matter:
- `/opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg` — PVC source of truth
- `/opt/mstr/MicroStrategy/MSIReg.reg` — workdir file MSTRCtl reads

It backs each up as `<name>.corrupt-<UTC-ts>` before mutating, and the iserver
bootstrap retry loop picks up the fix on its next iteration (~5s) — no pod
delete required.

See [references/debug.md](references/debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed)
for symptoms, root cause, and verification steps.

---

## Migrate to a different NFS storage class

Move an env off a crowded/slow NFS onto another `nfs-client-provisioner-storage-class-*`,
**keeping current settings** (version, JFrog images, build pin, DNS,
`serviceConfigOverrides`, `volumePermissions`). Because a PVC's `storageClassName`
is **immutable**, this is a delete + recreate restored from an S3 backup — old
and new can't coexist in one namespace, so there is a **downtime window**.

```bash
aws sso login
# Dry-run prints the plan + rendered manifest, touches nothing:
eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 --backup --dry-run
# Real run: backup -> set old PV Retain -> confirm -> delete CR/PVC/record -> recreate -> wait RUNNING:
eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 --backup
# Or reuse a verified backup object instead of making a new one:
eks-migrate-nfs pq2sm --to-sc nfs-client-provisioner-storage-class-103 \
  --backup-s3 s3://mci-dev-mstrbak/mci-pq2sm-dev/<object>.tar.gz
```

`migrate-nfs.sh` requires and captures the CR, Library config override, live
ODBC path and contents, named
secret-name references, canonical `/data/plugins`, and Library/BI Web/Mobile
webapp plugin roots to
`$EKS_DIR/<namespace>-nfs-migrate/`. It acquires both a local lock and an atomic
namespace-scoped Kubernetes Lease, flips the old PV to `Retain`, gates on a
typed confirmation, then revalidates the captured CR, PVC binding, ODBC,
Library/Mobile configuration, plugin manifests, and referenced Secrets before
deleting CR → PVC → leftover `MstrEnvironmentRecord`. It then
renders a normalized create manifest: desired spec retained, target
`storageClassName` and `restoreFrom` replaced, runtime/status and
`internalRevision` removed. Before deletion, immediately before apply, and
after recreate, it verifies every named Secret referenced by that manifest.
After `RUNNING/RUNNING`, it transactionally replaces and manifest-verifies all
four plugin roots (including explicitly empty roots), delta-merges Library and Mobile
configuration, restores ODBC state, rolls out all three web tiers, verifies
readback, then requires the environment to return to `RUNNING/RUNNING`.
`--no-wait` is rejected because retention
cannot be verified without `RUNNING`. **Two safety nets**: the verified S3
backup and the retained old PV. DNS is a separate authorized handoff: `dnsEntry`
is only a hostname, and MetalLB can race to a replacement IP; this script neither
changes DNS nor gates on its verification. Full playbook + gotchas:
[references/migrate-nfs.md](references/migrate-nfs.md).

ODBC capture is mandatory and fail-closed: a missing iServer pod, unresolved
live `ODBCINI`, or unreadable `odbc.ini` aborts before deletion. The migration
must never reinterpret an ambiguous capture failure as “no ODBC configuration.”

---

## Notes
- **The `MstrEnvironment` CR is NOT reliably named after its namespace — never assume it is.** **45 of 76 envs on this cluster** name the CR something else, and the names follow no pattern: namespace `env-sjqgjxjkk9az583p` (osk33) holds `mci-osk33-dev`, `env-yi0xg96n` holds `agent-mizhu`, and others are bare words like `source`, `backup`, `target`, `feature`, `test-env`. Every `kubectl get mstrenvironment <ns> -n <ns>` is therefore a latent bug — on those envs `eks-doctor` aborted with `cannot fetch mstrenvironment/...` and `get-version.sh` silently printed nothing at all. Resolve it instead: `source skills/eks-env/scripts/resolve-ns.sh` then `CR=$(resolve_cr_name "$NS")`, which fails loudly when the namespace holds no CR (or more than one) rather than guessing. Discovered on osk33 2026-07-27, fixed across all eight call sites 2026-07-31. Every `kubectl` recipe in this skill either resolves `"$CR"` first or omits the resource name entirely — a list or watch read scoped by `-n` does not need one. **The same is true of the `MstrEnvironmentRecord`**, which carries the CR's name, not the namespace's, on 57 of 89 records (measured 2026-07-31): `kubectl delete mstrenvironmentrecord <ns>` silently deletes nothing on those envs, and the recreate is then rejected with "Environment record already exists, clean it first". See [references/scripts.md](references/scripts.md#resolve_cr_name-namespace).
- **`spec.microstrategyVersion` ahead of the operator's shipped assets wedges the env and disguises itself as a total outage**: the operator image ships charts (`/home/mstr/operator/helm/microstrategy-<ver>.tgz`) and service tags (`/etc/config/tags-cmc-<ver>.json`) only up to its own version line — `mstr-operator:26.08.225` stops at 26.08. Set `26.09` and the helm upgrade fails on a missing chart *and* the operator cannot map any service, so `.status.errorMessage` lists **every** service as `NOT_FOUND` and the env flips to `OUTAGE` while all pods are `Running`. The `NOT_FOUND`-everything cascade is the tell — it is a version-label problem, not a service problem, and every other verdict derived from that service map is nonsense (this is why `eks-doctor` reports the version-ahead check **first** and suppresses the Platform Analytics FAIL in this state). Fix by putting the version back on a line the operator ships (`26.08` keeps the existing build pins), or have an admin upgrade the operator. Expect the rollback to expose the older integrity-service migrator defect the cascade was hiding. See [references/known-issues.md](references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags).
- **iserver deploy requirements**: always include `replicas: 1` and `memory: 32Gi` limit in `serviceConfigOverrides` when creating or recreating an environment — the cluster cannot sustain more than one iserver replica and needs the full 32 Gi to avoid OOM kills.
- **NFS storage-class migration** (`eks-migrate-nfs` / [references/migrate-nfs.md](references/migrate-nfs.md)): `storageClassName` is immutable, so moving NFS = delete + recreate restored from S3 (downtime; old+new cannot share a namespace). The retention contract is: hold a namespace-scoped Lease; capture the canonical `/data/plugins` archive plus Library/BI Web/Mobile webapp roots with archive-derived exact manifests (including empty directories); inventory referenced Secrets; and revalidate CR/PVC/ODBC/config/plugin/Secret source state immediately before deletion. Apply the normalized create spec, wait for `RUNNING/RUNNING`, transactionally restore exact plugin roots with an on-mount rollback copy, then delta-merge Library and Mobile configuration. **Never replace `configOverride.properties`, the Mobile `mobile/` directory, or an existing XML index wholesale.** An absent Mobile index may be added as a new captured configuration file; target-owned runtime values (including `identityToken.secretKey`) and target-only Mobile entries remain intact, while unequal Mobile collisions fail closed. Roll out and read back Library, BI Web, and Mobile, then require final `RUNNING/RUNNING`. `--no-wait` is invalid. `dnsEntry` retains only a hostname: MetalLB can assign a different IP, so DNS is a retrospective, separately authorized handoff/verifier—not a script mutation or runtime gate. Also delete the shared `-persistent-storage` PVC after the CR; delete the leftover `MstrEnvironmentRecord` by **CR name**; and set the old PV to `Retain` before deleting the PVC.
- `@` is not valid in Kubernetes label values — encode as `_at_` (e.g. `xuyin_at_strategy.com`).
- The admission webhook (`mstr-env-validate.v1beta1.k8s`) blocks spec changes while `PROVISIONING` — always wait for `RUNNING` before patching.
- `replica` (singular) is rejected by the CRD — use `replicas` (plural).
- The iserver container name is the pod name with the trailing `-0` removed (e.g., pod `mstr-env-0gcea-iserver-0` → container `mstr-env-0gcea-iserver`). Use `-c $(kubectl get pod <pod> -n <ns> -o jsonpath='{.spec.containers[0].name}')` to get it dynamically.
- The `env-mdhjqg9uxfde763c.kubeconfig` contains **multiple contexts** (tkgs stress-test clusters + the real EKS cluster). The default context may point to a wrong cluster. Always verify with `kubectl cluster-info` — the control plane must be `https://10.16.34.50:6443`. If not, run `kubectl config use-context ` to switch to the correct one.
- `odbcinst.ini` (`/opt/mstr/MicroStrategy/odbcinst.ini`) lives in the image FS and must be re-patched after every pod restart. `odbc.ini` is PVC-mounted and persists, but its path is **not fixed** — it can be `/opt/mstr/ContainerState/odbc.ini` or `/opt/mstr/ContainerState/iServer/odbc.ini` depending on env/build (found differing on `lod74`, 2026-07-08). Resolve the real path from the running MSTRSvr process's `ODBCINI` env var (`tr '\0' '\n' < /proc/<MSTRSvr-pid>/environ | grep ODBCINI`) rather than assuming — see [references/mysql-odbc.md](references/mysql-odbc.md#step-0b-resolve-the-real-odbcini--odbcinst-paths). Use `bash scripts/restore-mysql-odbc.sh <alias>` for the one-command odbcinst.ini restore, or pass `--restore-mysql` to `update-env.sh` to auto-restore after upgrade.
- **SAP BW**: `libsapjco3.so` and `/etc/services` sapms entries live on the image FS and are wiped on every pod restart/upgrade. Both `sapjco3.jar` and `libsapjco3.so` are stored in PVC (`ContainerState/customized_drivers`) and persist — `restore-sap-bw.sh` copies `libsapjco3.so` from PVC to image FS (no local driver files needed after initial setup). Use `bash scripts/restore-sap-bw.sh <alias>` after any restart, or pass `--restore-sap` to `update-env.sh` to auto-restore after upgrade. Envs with SAP BW enabled: **u6btx**. See [references/sap-bw.md](references/sap-bw.md).
- **SAP BW JCO classpath lives in the per-pod MSIReg.reg, not the shared one**: the iserver reads `/opt/mstr/MicroStrategy/MSIReg.reg` (workdir), which is regenerated on each pod start from the **per-pod** `/opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg` + `MSIReg.reg.template`. Editing the shared `/opt/mstr/ContainerState/iServer/MSIReg.reg` (what the old one-time setup did) silently does nothing — the JCO bridge keeps loading the image's bundled `install/jar/sapjco3.jar`. When that bundled jar is a newer JCo build than your `libsapjco3.so`, you get `Native library sapjco3 is too old. Found library ... version "720.38", but required is at least "720.612"`. Fix: re-point **every** `install/jar/sapjco3.jar` ref (the JCO `Additional ClassPath` **and** the `JDBCBridge` base classpath) → `customized_drivers/sapjco3.jar` in the per-pod copy + template, then restart so MSTRSvr reloads. `restore-sap-bw.sh` now does this. Ref: [How to Connect to SAP BW in Container (TPAC 5365923851)](https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/5365923851).
- Library `configOverride.properties` (`/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties`) lives in the container FS — **always restart the deployment after editing**: `kubectl rollout restart deployment/mstr-env-rtbin-library -n <namespace>`. Changes are lost on pod replacement (upgrades, node recycling).
- **MSIReg.reg can become corrupt during bootstrap merge** (typically after an upgrade), producing truncated section headers like `[HKEY_LOCAL_MACHINE\SOFTWARE\MicroStr` with no closing `]`. iserver fails with `MSTRCtl Error: Load registry key failed`, env enters `OUTAGE`, pod loops at `1/2 Running` with kubelet startup-probe restarts. The bug is in the bootstrap's `validateMsiRegFiles()` — it logs the error but doesn't block startup or auto-recover. Fix with `eks-msireg <alias> --fix` (or `bash scripts/repair-msireg.sh <ns> --fix --kubeconfig <path>` for ad-hoc envs). See [references/debug.md](references/debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed).
- **`OPERATOR_ERROR` from FieldManagerConflict**: ad-hoc `kubectl patch`/`kubectl edit` of an operator-owned secret (e.g. `mstr-env-rtbin-ai-service-config`) creates a non-Apply field manager that conflicts with the operator's next Server-Side Apply. The env's `.status.errorMessage` shows `Apply failed with 1 conflict: conflict with "kubectl-patch" using v1: .data.<field>`, the admission webhook then blocks every spec change with "Illegal state, environment is not in real time monitoring", and the env is wedged. Fix with `eks-clear-err <alias>` — strips the stale field manager and resets `.status` so the next reconcile (or your next `apply`) succeeds. Use `eks-aiconfig` for aiConfig.json edits going forward: it preflights `managedFields`, refuses to proceed when stale `kubectl-patch` / `kubectl-edit` ownership is still present, then re-applies the secret with `kubectl apply --server-side --field-manager=fabric8` so the operator keeps the same SSA manager. If the env is already stuck, run `eks-clear-err` first. See [references/debug.md](references/debug.md#common-failure-operator_error-from-fieldmanagerconflict).
- **JFrog image override** (`eks-jfrog <alias> --branch <m2605>` or `eks-jfrog <alias> --build <container-version>`): pivots `spec.imageRegistry` to `jfrog.internal.microstrategy.com/mstr-docker-ci-virtual`, creates `jfrog-secret` from the qanalyst `.env` (`JFROG_USER`/`JFROG_TOKEN`), resolves all 38+ image tags from the official `devops-api` `version`/`docker/tags` endpoints, and writes a fully-pinned `spec.imageTags` block plus `spec.buildNumber`. `--branch` asks `devops-api` for that branch's `latest_container_version`; `--build` skips the branch lookup and pins the exact container build. Special-cased: `mstr-mobile` mirrors `biweb`; `aws-cli`/`fluent-bit`/`pause` are static third-party tags. See [references/jfrog-images.md](references/jfrog-images.md). **Envs pivoted to JFrog:** `u6btx` (configured 2026-05-09), `wix8a` (configured 2026-05-11).
- **`kubectl apply` resource-version conflict when pivoting to JFrog**: `eks-jfrog` patches the YAML on disk and calls `kubectl apply`, but if the operator updates the CR in the same instant the apply lands, Kubernetes rejects it with `the object has been modified; please apply your changes to the latest version and try again`. The YAML is correct — the apply just lost the race. Workaround: patch only the two fields that matter directly, bypassing the stale annotation: `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --type=merge --patch '{"spec":{"imageRegistry":"jfrog.internal.microstrategy.com/mstr-docker-ci-virtual","imagePullSecrets":["jfrog-secret"]}}'`. The operator picks up the change on its next reconcile and starts the rollout.
- **Operator stuck in unrecoverable in-memory cache**: signature is recurring `NoUpdate ... can not be recovered` events from `cloud.microstrategy.com/mstr-operator`, growing gap between `metadata.generation` and `.status.installedGeneration`, and pod images that don't match `spec.imageRegistry` despite successful applies. The verdict lives in the mstr-operator pod's memory keyed by CR uid — `eks-clear-err`, generation bumps, and spec re-applies all flow past the cache check and do nothing. **Preferred fix (no admin):** `eks-resume <alias>` — wraps the safe two-step CR-side recovery (status-patch to `ERROR` with `--field-manager=fabric8-kubernetes-client`, then apply `cloud.microstrategy.com/env-resume-monitoring=""`), then verifies the cache events stop firing within 90s. After it clears, the env usually surfaces a different underlying failure (e.g. `OPERATOR_ERROR` from a helm flake) — re-run `eks-doctor` to see the new top signal. **Fallback (cluster-admin):** if the annotation is rejected — including a consistent `mstr-validator` webhook `InternalError ... an error on the server ("unknown")` fired specifically on `env-resume-monitoring` while ordinary annotations still pass (jlonq 2026-06-01) — you must **clear the stale status, THEN restart the operator**. A bare restart is not enough: the fresh operator re-derives `ErrorState` from `.status.errorMessage` and re-wedges. Cluster-admin already exists as `~/.kube/config` context `sa-context-Cluster-CTC`. `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --subresource status --type=merge -p '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'` then `kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator` (affects all envs). Delete any orphan `pending-upgrade` helm release secret first (the `another operation in progress` lock). The fresh operator then re-runs the upgrade on its own (`ErrorState → UPGRADING → RUNNING`). **Prevention:** never `kubectl patch` / `kubectl edit` an operator-owned secret directly; always use the wrappers (`eks-aiconfig`, `eks-jfrog`, `eks-update`) — those are the entry points that don't trip the cascade. **eks-jfrog strict-decoding fallback:** if `eks-jfrog`'s `kubectl apply` fails with `strict decoding error: unknown field "spec.serviceConfigOverrides[*].containerEnvs"` (legacy field the current CRD rejects), use `--no-apply` and follow with a focused `kubectl patch --type=merge --field-manager=fabric8-kubernetes-client` carrying only `{spec: {buildNumber, imageRegistry, imagePullSecrets, imageTags}}` — bypasses CRD strict validation of unrelated legacy fields. See [references/debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache).
- **Admission webhook blocks spec applies when `controllerState != RUNNING`**: the `mstr-env-validate.v1beta1.k8s` webhook gates every spec mutation on the env being in real-time monitoring (`controllerState=RUNNING` and `environmentStatus=RUNNING`). When pods are in CrashLoopBackOff and the operator legitimately writes `SERVICE_DISRUPTION`, your `kubectl apply` is rejected with "Illegal state, environment is not in real time monitoring". This is independent of the operator's reconcile health — the operator can be working perfectly while the env is in disruption. Override with a status patch that **must** carry `--field-manager=fabric8-kubernetes-client` so it reuses the operator's manager and doesn't litter `managedFields` with stale `kubectl-patch` entries: `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --type=merge --subresource status --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'`. The operator overwrites the override on its next reconcile (~1 min), so apply your spec change immediately after. **This is safe** for the CR's own status subresource — unlike `kubectl patch` on operator-owned secrets, which triggers the FieldManagerConflict cascade. `eks-doctor <alias>` prints the exact override command for the env when it detects this state. See [references/debug.md](references/debug.md#admission-webhook-blocks-spec-changes).
- **library/mobile stuck at `Init:5/6` waiting on `init-job-check` after upgrade**: the bootstrap `persistent-files-processor` in the `*-library-init` / `*-mobile-init` Jobs runs `cp -a images/.` onto the NFS PVC. If `iserver-post-upgrade-work` just spent 30–60 min doing a recursive fsGroup ownership change on the same PVC (event log shows `Setting volume ownership ... processed NNN files` with the `consider using OnRootMismatch` warning), the NFS server is saturated and the `cp` crawls at <100 KB/s with `wchan` showing `rpc_wait_bit_killable` / `nfs_wait_bit_killable` / `wait_on_page_bit_common`. Dependent library / mobile deployment pods stay at `Init:5/6` while `init-job-check` polls for `init_job_finished`. Diagnose throughput, ETA, src-vs-dst byte diff, and verdict (`PROGRESSING` / `SLOW` / `HUNG_ON_METADATA` / `HUNG`) with `eks-init-status <alias>`. **Gotcha:** the bootstrap's `[ ! -d images ]` guard looks idempotent but `migrate-web-applications` wipes the dir on every Job retry, so deleting a pod re-runs the cp from byte 0 — **only delete when `HUNG` (write_bytes flat over 5s); never kill a `SLOW` cp**. `eks-doctor` flags the symptom and routes to `eks-init-status`. See [references/debug.md](references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs).
- **library-init / mobile-init `change-pv-owner` OOMKilled — different beast, same downstream symptom**: same `library-*` pod at `Init:5/6` but the root cause is in a different init container of the Job. The bootstrap runs `find /tmp/library -path /tmp/library/storageService -prune -o -print0 | xargs -0 -n1 -P0 chown 1000:1000` — `-P0` means **unlimited concurrent processes**, `-n1` means one file per chown. On a populated library PVC (~3500–4000 files) xargs forks thousands of chown processes simultaneously and the container OOMs at the 256 MiB cgroup limit. Signature: Job pods at `Init:OOMKilled` (not `Running 1/1`), Job `Failed completions=0/1`, exit code 137 on container `change-pv-owner`. **Pre-chowning does not help** — the process count is what OOMs, not the work; xargs spawns one process per file regardless of whether ownership needs updating. `eks-init-status` cannot recover this (no cp process to sample) — it now detects the case and points at the debug.md recovery. **Fix is manual** (~5 min, fully reversible): from a debug pod with 2 GiB memory, stash `/tmp/library` aside so the bootstrap takes the `else` branch, delete the failed Job, restore the stash, then write the `init_job_finished` marker (`${build_version}${image_name}${webapp_info_hash}` extracted verbatim from the deployment pod's `init-job-check` args). The library deployment's own `change-pv-owner` init container has the same 256 MiB limit and benefits from the same stash, so it progresses on its own. Discovered on 3mfe8 (2026-05-27). See [references/debug.md](references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled).
- **paconsumer CrashLoop freezes an upgrade — Platform Analytics warehouse migration aborts**: an upgrade looks stuck (`spec.buildNumber` ahead of `status.installedBuildNumber`, `controllerState=SERVICE_DISRUPTION`, `errorMessage: ... paconsumer:ERROR`) while the operator is otherwise healthy. The operator won't finalize the build while `paconsumer` is `ERROR`, so a failing PA migration silently blocks the whole version bump — fix the migration and the operator auto-rolls the held upgrade to RUNNING (no separate re-trigger). The `paconsumer` container log only shows the wrapper (`Platform Analytics Data Migration Tool failed with exit code 1`); the **real SQL error is in the repository Postgres server log on the PVC** (`/pv/mstr-env-<id>/repository/log/postgresql-<Day>.log`, warehouse db `platform_analytics_wh`, superuser **`mstr`** — not `postgres`), where the blocking `ERROR:`/`STATEMENT:` repeats at the ~5–6 min crashloop cadence. Two variants: **(A) stale `etl_pa_version` marker** — backup's `etl_pa_version.csv` is a rev behind the actual schema, so the migration re-applies an already-present `ALTER ... ADD COLUMN` → `column "..." already exists` → abort. Fix = verify the DDL version's changes are all present, then **INSERT the missing `Platform_Analytics_DDL.<ver>` marker into both the live table and the backup CSV**, restart paconsumer (it then sails through the rest, e.g. pqc3c `11.3.9.1→11.6.5.1`). **Do NOT drop columns** (whack-a-mole within a multi-statement DDL file). **(B) guardless `DROP TABLE ... CASCADE`** (no `IF EXISTS`) on tables the restore never materialized → `relation does not exist` → abort. Fix = create an empty stub table owned by **`mstr_pa`**. See [references/debug.md](references/debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen).
- **Elasticsearch `CrashLoopBackOff` (corrupt/incompatible data after upgrade)**: signature is `mstr-env-<id>-elasticsearch-service-0` at `1/2 CrashLoopBackOff` with high restart count — the `1/2` indicates istio-proxy is alive but the ES container keeps dying. Direct `kubectl exec` fails because the container exits before exec can attach. Root cause is on-disk index data incompatible with the new ES version after an upgrade. Fix: mount the shared PVC in a busybox pod, delete everything under `mstr-env-<id>/elasticsearch/mstr-env-<id>-elasticsearch-service-0/data/*`, then `kubectl delete pod` to let the StatefulSet recreate it cleanly. **Key gotcha:** the `$(node.name)` subPathExpr in the pod spec resolves to the **pod name** (`mstr-env-<id>-elasticsearch-service-0`), not the Kubernetes node hostname — don't mistake the two. See [references/debug.md](references/debug.md#common-failure-elasticsearch-crashloopbackoff-corrupt-or-incompatible-data).
