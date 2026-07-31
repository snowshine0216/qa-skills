# Stage 3 evidence — E3: the promoted sections read as runbooks, not pasted notes

Captured 2026-07-31 14:23 at the /stage-done gate, HEAD 92c5792b, branch eks-env-inbox-promotion-s3.
Diff is `git diff eks-env-inbox-promotion...eks-env-inbox-promotion-s3 -- skills/eks-env/` — scoped to Stage 3,
so Stage 1's and Stage 2's changes do not muddy the review, and three-dot against the
merge base so newly-added files are included (an earlier capture of this artifact missed
them: plain `git diff` does not show untracked files).

Each promoted entry landed with the shape its destination file already uses:
known-issues.md sections open `**Symptom.**` / `**Root cause.**` / `**Fix.**` /
`**Do NOT.**`; debug.md sections open with a `Symptoms` list and `###` Mechanism
and Fix subsections. Every one is reachable from the symptom index.

## New section headings (Stage 3 only)

+## Common failure: integrity-service CrashLoopBackOff (Test Center migrator skipped upgrade DDL)
+### Mechanism — an exclusive range that skips same-version DDL
+### Fix — apply the skipped scripts by hand
+## Common failure: chart-vs-out-of-band secret drift (`references non-existent secret key`)
+## microstrategyVersion ahead of the operator's shipped charts and tags
+## `cannot re-use a name that is still in use` — operator took the install branch

## Files changed under skills/eks-env/

 skills/eks-env/SKILL.md                            |  24 ++-
 skills/eks-env/references/aiconfig.md              |   6 +-
 skills/eks-env/references/create.md                |   2 +-
 skills/eks-env/references/debug.md                 | 173 ++++++++++++++++++++-
 skills/eks-env/references/jfrog-images.md          |   4 +-
 skills/eks-env/references/known-issues.md          | 140 ++++++++++++++++-
 skills/eks-env/references/migrate-nfs.md           |  31 +++-
 skills/eks-env/references/scripts.md               |   2 +-
 skills/eks-env/scripts/eks-doctor.sh               |   4 +-
 skills/eks-env/scripts/eks-init-status.sh          |   4 +-
 skills/eks-env/scripts/migrate-nfs.sh              |  14 +-
 .../scripts/test/known_issues_links_test.sh        | 136 ++++++++++++++++
 .../scripts/test/migrate_nfs_record_name_test.sh   | 158 +++++++++++++++++++
 13 files changed, 659 insertions(+), 39 deletions(-)

## A11 — every index row and every script-emitted anchor resolves

```
PASS aiconfig.md link -> debug.md#common-failure-operator_error-from-fieldmanagerconflict
PASS debug.md link -> debug.md#admission-webhook-blocks-spec-changes
PASS debug.md link -> debug.md#common-failure-universal-semantic-coordinator-crashloop-poisoned-persisted-config
PASS debug.md link -> debug.md#operator-stuck-in-unrecoverable-cache
PASS debug.md link -> known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags
PASS jfrog-images.md link -> debug.md#operator-stuck-in-unrecoverable-cache
PASS known-issues.md link -> known-issues.md#02020217-upgrade-requests-over-limits-wedge
PASS known-issues.md link -> known-issues.md#a-node-v8-gc-death-spiral
PASS known-issues.md link -> known-issues.md#cannot-re-use-a-name-that-is-still-in-use--operator-took-the-install-branch
PASS known-issues.md link -> known-issues.md#cgr-chainguard-upgrade-deadlock
PASS known-issues.md link -> known-issues.md#cloud-connector-0039-corrupt-jar
PASS known-issues.md link -> known-issues.md#collab-crashloopbackoff-triad
PASS known-issues.md link -> known-issues.md#iserver-outage-from-a-node-local-wedged-nfs-mount
PASS known-issues.md link -> known-issues.md#iserver-restart-nfs-metadata-migration-kill-loop
PASS known-issues.md link -> known-issues.md#library-login-hangs--pa-etl-io-starves-the-metadata-db
PASS known-issues.md link -> known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags
PASS known-issues.md link -> known-issues.md#nightly-2233-revert-traps
PASS known-issues.md link -> known-issues.md#operator-restart-during-an-acr-outage
PASS known-issues.md link -> known-issues.md#persistent-boot-informer-race-stop-loss
PASS known-issues.md link -> known-issues.md#pk_jrninfo-duplicate-key-during-distribution
PASS known-issues.md link -> known-issues.md#repository-pg-on-nfs-startup-race
PASS known-issues.md link -> known-issues.md#universal-semantic-byob-coordinator-secret-bug
PASS known-issues.md link -> known-issues.md#universalsemanticstopped--orphan-coordinator-rollup
PASS known-issues.md link -> known-issues.md#upgrade-in-progress-409--rejected-resume
PASS known-issues.md link -> known-issues.md#webhook-admission-race-when-forcing-status
PASS known-issues.md link -> known-issues.md#wedged-operator-pod-vs-service-blocks-finalization
PASS known-issues.md link -> debug.md#common-failure-chart-vs-out-of-band-secret-drift-references-non-existent-secret-key
PASS known-issues.md link -> debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl
PASS known-issues.md link -> debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen
PASS known-issues.md link -> debug.md#fix--fallback-clear-the-status-then-restart-the-mstr-operator-pod-cluster-admin
PASS known-issues.md link -> debug.md#operator-stuck-in-unrecoverable-cache
PASS migrate-nfs.md link -> mysql-odbc.md#step-0b-resolve-the-real-odbcini--odbcinst-paths
PASS sap-bw.md link -> sap-bw.md#which-msiregreg-the-server-actually-reads
PASS scripts.md link -> scripts.md#gen-kubeconfigsh--generate-a-kubeconfig-from-a-service-account-token
PASS scripts.md link -> debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed
PASS scripts.md link -> debug.md#common-failure-operator_error-from-fieldmanagerconflict
PASS SKILL.md link -> debug.md#admission-webhook-blocks-spec-changes
PASS SKILL.md link -> debug.md#common-failure-elasticsearch-crashloopbackoff-corrupt-or-incompatible-data
PASS SKILL.md link -> debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed
PASS SKILL.md link -> debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs
PASS SKILL.md link -> debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled
PASS SKILL.md link -> debug.md#common-failure-operator_error-from-fieldmanagerconflict
PASS SKILL.md link -> debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen
PASS SKILL.md link -> debug.md#common-failure-universal-semantic-coordinator-crashloop-poisoned-persisted-config
PASS SKILL.md link -> debug.md#operator-stuck-in-unrecoverable-cache
PASS SKILL.md link -> known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags
PASS SKILL.md link -> migrate-nfs.md#gotchas
PASS SKILL.md link -> mysql-odbc.md#step-0b-resolve-the-real-odbcini--odbcinst-paths
PASS SKILL.md link -> scripts.md#resolve_cr_name-namespace
PASS script-emitted -> debug.md#admission-webhook-blocks-spec-changes
PASS script-emitted -> debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl
PASS script-emitted -> debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs
PASS script-emitted -> debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled
PASS script-emitted -> debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen
PASS script-emitted -> debug.md#operator-stuck-in-unrecoverable-cache
PASS script-emitted -> known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags
PASS symptom index still yields anchored links (34)
PASS scripts still emit runbook anchors (7 distinct)
PASS heading index built from the markdown files

passed: 59  failed: 0
```

## migrate_nfs_record_name_test.sh — the MstrEnvironmentRecord bug found at this gate

```
PASS run reached the MstrEnvironmentRecord cleanup
PASS deletes mstrenvironmentrecord by its real name (mci-pq2sm-dev)
PASS never addresses mstrenvironmentrecord by the namespace
PASS verifies the record is gone under its real name
PASS destructive run exits 0 once the record is cleared

summary: 5 passed, 0 failed
```

## Live measurement behind that fix

```
$ kubectl --context sa-context-Cluster-CTC get mstrenvironment/mstrenvironmentrecord -A ...
namespaces holding both CR and record: 78; record name == CR name: 78; differ: 0
records whose name != namespace: 57 of 89
osk33 (env-sjqgjxjkk9az583p) -> CR mci-osk33-dev / record mci-osk33-dev
```

## Full Stage 3 diff under skills/eks-env/

```diff
diff --git a/skills/eks-env/SKILL.md b/skills/eks-env/SKILL.md
index 33542c66..5c416e01 100644
--- a/skills/eks-env/SKILL.md
+++ b/skills/eks-env/SKILL.md
@@ -267,7 +267,13 @@ export TEAMS_WEBHOOK_URL=...                   # (optional) also POST a Teams ca
 ## Delete an environment
 
 ```bash
-kubectl delete mstrenvironment <namespace> -n <namespace>
+# The CR is NOT reliably named after its namespace — derive it, never assume
+# (see the first bullet under Notes). resolve_cr_name refuses to guess when the
+# namespace holds 0 or more than 1 CR, which matters here: the next line deletes.
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS") || exit 1
+kubectl delete mstrenvironment "$CR" -n "$NS"
 ```
 
 **Caveats — the finalizer does not clean up everything:**
@@ -279,7 +285,7 @@ kubectl delete mstrenvironment <namespace> -n <namespace>
 - A `MstrEnvironmentRecord` CR **survives** the delete (its `TERMINATED` printer
   column is not a real deletion — `deletionTimestamp` stays empty). The admission
   webhook then blocks recreate with "Environment record already exists, clean it
-  first" until you `kubectl delete mstrenvironmentrecord <namespace>`.
+  first" until you `kubectl delete mstrenvironmentrecord "$CR"` — the record carries the **CR's** name, not the namespace's (57 of 89 differ), so passing the namespace deletes nothing and says so silently.
 
 See [references/migrate-nfs.md](references/migrate-nfs.md#gotchas) for the full
 delete-and-recreate sequence (set the old PV to `Retain` first, DNS/LB-IP
@@ -317,7 +323,7 @@ After the environment reaches `RUNNING`, contact the EKS cluster admin to add th
 | CR-side recovery from operator unrecoverable cache (env-resume-monitoring annotation, no admin) | `scripts/resume-monitoring.sh` ([debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache)) |
 | At-a-glance env health probe (operator-stuck cache / image drift / stale ai-service Secret ownership) | `scripts/eks-doctor.sh` ([debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache)) |
 | Cluster-wide operator reconcile-health probe (boot informer race / event-loop dead) — exit 0/1, launchd cron + notify | `scripts/eks-operator-watch.sh` (see "Monitor the cluster-wide operator" below) |
-| Diagnose stuck library/mobile init Jobs (cp -a hung on NFS) with interactive recovery | `scripts/eks-init-status.sh` ([debug.md](references/debug.md#common-failure-library-mobile-stuck-on-init-job-check)) |
+| Diagnose stuck library/mobile init Jobs (cp -a hung on NFS) with interactive recovery | `scripts/eks-init-status.sh` ([debug.md](references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs)) |
 | library-init / mobile-init `change-pv-owner` OOMKilled (xargs -P0 vs 256 MiB) — manual stash + marker write | [debug.md](references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled) |
 | Operator stuck in unrecoverable cache (NoUpdate / can not be recovered) — incl. env-resume webhook-reject + clear-status-then-restart fallback | [debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache) |
 | universal-semantic coordinator CrashLoop ("Configuration is invalid") — poisoned persisted /etc/trino config on PVC; fix in place, don't delete pod | [debug.md](references/debug.md#common-failure-universal-semantic-coordinator-crashloop-poisoned-persisted-config) |
@@ -452,8 +458,10 @@ reclaim space. Full playbook + gotchas: [references/migrate-nfs.md](references/m
 ---
 
 ## Notes
+- **The `MstrEnvironment` CR is NOT reliably named after its namespace — never assume it is.** **45 of 76 envs on this cluster** name the CR something else, and the names follow no pattern: namespace `env-sjqgjxjkk9az583p` (osk33) holds `mci-osk33-dev`, `env-yi0xg96n` holds `agent-mizhu`, and others are bare words like `source`, `backup`, `target`, `feature`, `test-env`. Every `kubectl get mstrenvironment <ns> -n <ns>` is therefore a latent bug — on those envs `eks-doctor` aborted with `cannot fetch mstrenvironment/...` and `get-version.sh` silently printed nothing at all. Resolve it instead: `source skills/eks-env/scripts/resolve-ns.sh` then `CR=$(resolve_cr_name "$NS")`, which fails loudly when the namespace holds no CR (or more than one) rather than guessing. Discovered on osk33 2026-07-27, fixed across all eight call sites 2026-07-31. Every `kubectl` recipe in this skill either resolves `"$CR"` first or omits the resource name entirely — a list or watch read scoped by `-n` does not need one. **The same is true of the `MstrEnvironmentRecord`**, which carries the CR's name, not the namespace's, on 57 of 89 records (measured 2026-07-31): `kubectl delete mstrenvironmentrecord <ns>` silently deletes nothing on those envs, and the recreate is then rejected with "Environment record already exists, clean it first". See [references/scripts.md](references/scripts.md#resolve_cr_name-namespace).
+- **`spec.microstrategyVersion` ahead of the operator's shipped assets wedges the env and disguises itself as a total outage**: the operator image ships charts (`/home/mstr/operator/helm/microstrategy-<ver>.tgz`) and service tags (`/etc/config/tags-cmc-<ver>.json`) only up to its own version line — `mstr-operator:26.08.225` stops at 26.08. Set `26.09` and the helm upgrade fails on a missing chart *and* the operator cannot map any service, so `.status.errorMessage` lists **every** service as `NOT_FOUND` and the env flips to `OUTAGE` while all pods are `Running`. The `NOT_FOUND`-everything cascade is the tell — it is a version-label problem, not a service problem, and every other verdict derived from that service map is nonsense (this is why `eks-doctor` reports the version-ahead check **first** and suppresses the Platform Analytics FAIL in this state). Fix by putting the version back on a line the operator ships (`26.08` keeps the existing build pins), or have an admin upgrade the operator. Expect the rollback to expose the older integrity-service migrator defect the cascade was hiding. See [references/known-issues.md](references/known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags).
 - **iserver deploy requirements**: always include `replicas: 1` and `memory: 32Gi` limit in `serviceConfigOverrides` when creating or recreating an environment — the cluster cannot sustain more than one iserver replica and needs the full 32 Gi to avoid OOM kills.
-- **NFS storage-class migration** (`eks-migrate-nfs` / [references/migrate-nfs.md](references/migrate-nfs.md)): `storageClassName` is immutable, so moving NFS = delete + recreate restored from S3 (downtime; old+new can't share a namespace). Key gotchas: (1) **delete the shared `-persistent-storage` PVC** after deleting the CR — the operator finalizer leaves it, and reusing it keeps the old NFS; (2) **"Environment record already exists, clean it first"** — a persistent `MstrEnvironmentRecord` CR (empty `deletionTimestamp`; `TERMINATED` is a printer-column, not a real delete) survives CR deletion and the webhook blocks recreate until you `kubectl delete mstrenvironmentrecord <ns>`; (3) **DNS is preserved** — MetalLB (pool `10.16.35.0/23`) allocates lowest-free, so the freed LB IP is almost always re-assigned to the recreate; the CRD has no `loadBalancerIP` to pin it, so verify after and ask admin to re-point only if it raced; (4) set the **old PV to `Retain` before** deleting the PVC so its data survives as a rollback source; (5) **back up in-cluster** (`eks-backup-sso` boto3 pod) — `kubectl exec cat`/`kubectl cp` of a multi-GB tarball off NFS is apiserver-throttled and silently truncates (rc=0, short file); (6) the backup does NOT restore the custom MySQL driver dir, warehouse DSN, or Library `configOverride.properties` — reapply those after RUNNING.
+- **NFS storage-class migration** (`eks-migrate-nfs` / [references/migrate-nfs.md](references/migrate-nfs.md)): `storageClassName` is immutable, so moving NFS = delete + recreate restored from S3 (downtime; old+new can't share a namespace). Key gotchas: (1) **delete the shared `-persistent-storage` PVC** after deleting the CR — the operator finalizer leaves it, and reusing it keeps the old NFS; (2) **"Environment record already exists, clean it first"** — a persistent `MstrEnvironmentRecord` CR (empty `deletionTimestamp`; `TERMINATED` is a printer-column, not a real delete) survives CR deletion and the webhook blocks recreate until you `kubectl delete mstrenvironmentrecord "$CR"` — the record is named after the **CR**, not the namespace (57 of 89 records differ), so deleting by namespace silently no-ops; (3) **DNS is preserved** — MetalLB (pool `10.16.35.0/23`) allocates lowest-free, so the freed LB IP is almost always re-assigned to the recreate; the CRD has no `loadBalancerIP` to pin it, so verify after and ask admin to re-point only if it raced; (4) set the **old PV to `Retain` before** deleting the PVC so its data survives as a rollback source; (5) **back up in-cluster** (`eks-backup-sso` boto3 pod) — `kubectl exec cat`/`kubectl cp` of a multi-GB tarball off NFS is apiserver-throttled and silently truncates (rc=0, short file); (6) the backup does NOT restore the custom MySQL driver dir, warehouse DSN, or Library `configOverride.properties` — reapply those after RUNNING.
 - `@` is not valid in Kubernetes label values — encode as `_at_` (e.g. `xuyin_at_strategy.com`).
 - The admission webhook (`mstr-env-validate.v1beta1.k8s`) blocks spec changes while `PROVISIONING` — always wait for `RUNNING` before patching.
 - `replica` (singular) is rejected by the CRD — use `replicas` (plural).
@@ -466,10 +474,10 @@ reclaim space. Full playbook + gotchas: [references/migrate-nfs.md](references/m
 - **MSIReg.reg can become corrupt during bootstrap merge** (typically after an upgrade), producing truncated section headers like `[HKEY_LOCAL_MACHINE\SOFTWARE\MicroStr` with no closing `]`. iserver fails with `MSTRCtl Error: Load registry key failed`, env enters `OUTAGE`, pod loops at `1/2 Running` with kubelet startup-probe restarts. The bug is in the bootstrap's `validateMsiRegFiles()` — it logs the error but doesn't block startup or auto-recover. Fix with `eks-msireg <alias> --fix` (or `bash scripts/repair-msireg.sh <ns> --fix --kubeconfig <path>` for ad-hoc envs). See [references/debug.md](references/debug.md#common-failure-iserver-outage-mstrctl-load-registry-key-failed).
 - **`OPERATOR_ERROR` from FieldManagerConflict**: ad-hoc `kubectl patch`/`kubectl edit` of an operator-owned secret (e.g. `mstr-env-rtbin-ai-service-config`) creates a non-Apply field manager that conflicts with the operator's next Server-Side Apply. The env's `.status.errorMessage` shows `Apply failed with 1 conflict: conflict with "kubectl-patch" using v1: .data.<field>`, the admission webhook then blocks every spec change with "Illegal state, environment is not in real time monitoring", and the env is wedged. Fix with `eks-clear-err <alias>` — strips the stale field manager and resets `.status` so the next reconcile (or your next `apply`) succeeds. Use `eks-aiconfig` for aiConfig.json edits going forward: it preflights `managedFields`, refuses to proceed when stale `kubectl-patch` / `kubectl-edit` ownership is still present, then re-applies the secret with `kubectl apply --server-side --field-manager=fabric8` so the operator keeps the same SSA manager. If the env is already stuck, run `eks-clear-err` first. See [references/debug.md](references/debug.md#common-failure-operator_error-from-fieldmanagerconflict).
 - **JFrog image override** (`eks-jfrog <alias> --branch <m2605>` or `eks-jfrog <alias> --build <container-version>`): pivots `spec.imageRegistry` to `jfrog.internal.microstrategy.com/mstr-docker-ci-virtual`, creates `jfrog-secret` from the qanalyst `.env` (`JFROG_USER`/`JFROG_TOKEN`), resolves all 38+ image tags from the official `devops-api` `version`/`docker/tags` endpoints, and writes a fully-pinned `spec.imageTags` block plus `spec.buildNumber`. `--branch` asks `devops-api` for that branch's `latest_container_version`; `--build` skips the branch lookup and pins the exact container build. Special-cased: `mstr-mobile` mirrors `biweb`; `aws-cli`/`fluent-bit`/`pause` are static third-party tags. See [references/jfrog-images.md](references/jfrog-images.md). **Envs pivoted to JFrog:** `u6btx` (configured 2026-05-09), `wix8a` (configured 2026-05-11).
-- **`kubectl apply` resource-version conflict when pivoting to JFrog**: `eks-jfrog` patches the YAML on disk and calls `kubectl apply`, but if the operator updates the CR in the same instant the apply lands, Kubernetes rejects it with `the object has been modified; please apply your changes to the latest version and try again`. The YAML is correct — the apply just lost the race. Workaround: patch only the two fields that matter directly, bypassing the stale annotation: `kubectl patch mstrenvironment <ns> -n <ns> --field-manager=fabric8-kubernetes-client --type=merge --patch '{"spec":{"imageRegistry":"jfrog.internal.microstrategy.com/mstr-docker-ci-virtual","imagePullSecrets":["jfrog-secret"]}}'`. The operator picks up the change on its next reconcile and starts the rollout.
-- **Operator stuck in unrecoverable in-memory cache**: signature is recurring `NoUpdate ... can not be recovered` events from `cloud.microstrategy.com/mstr-operator`, growing gap between `metadata.generation` and `.status.installedGeneration`, and pod images that don't match `spec.imageRegistry` despite successful applies. The verdict lives in the mstr-operator pod's memory keyed by CR uid — `eks-clear-err`, generation bumps, and spec re-applies all flow past the cache check and do nothing. **Preferred fix (no admin):** `eks-resume <alias>` — wraps the safe two-step CR-side recovery (status-patch to `ERROR` with `--field-manager=fabric8-kubernetes-client`, then apply `cloud.microstrategy.com/env-resume-monitoring=""`), then verifies the cache events stop firing within 90s. After it clears, the env usually surfaces a different underlying failure (e.g. `OPERATOR_ERROR` from a helm flake) — re-run `eks-doctor` to see the new top signal. **Fallback (cluster-admin):** if the annotation is rejected — including a consistent `mstr-validator` webhook `InternalError ... an error on the server ("unknown")` fired specifically on `env-resume-monitoring` while ordinary annotations still pass (jlonq 2026-06-01) — you must **clear the stale status, THEN restart the operator**. A bare restart is not enough: the fresh operator re-derives `ErrorState` from `.status.errorMessage` and re-wedges. Cluster-admin already exists as `~/.kube/config` context `sa-context-Cluster-CTC`. `kubectl patch mstrenvironment <ns> -n <ns> --field-manager=fabric8-kubernetes-client --subresource status --type=merge -p '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'` then `kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator` (affects all envs). Delete any orphan `pending-upgrade` helm release secret first (the `another operation in progress` lock). The fresh operator then re-runs the upgrade on its own (`ErrorState → UPGRADING → RUNNING`). **Prevention:** never `kubectl patch` / `kubectl edit` an operator-owned secret directly; always use the wrappers (`eks-aiconfig`, `eks-jfrog`, `eks-update`) — those are the entry points that don't trip the cascade. **eks-jfrog strict-decoding fallback:** if `eks-jfrog`'s `kubectl apply` fails with `strict decoding error: unknown field "spec.serviceConfigOverrides[*].containerEnvs"` (legacy field the current CRD rejects), use `--no-apply` and follow with a focused `kubectl patch --type=merge --field-manager=fabric8-kubernetes-client` carrying only `{spec: {buildNumber, imageRegistry, imagePullSecrets, imageTags}}` — bypasses CRD strict validation of unrelated legacy fields. See [references/debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache).
-- **Admission webhook blocks spec applies when `controllerState != RUNNING`**: the `mstr-env-validate.v1beta1.k8s` webhook gates every spec mutation on the env being in real-time monitoring (`controllerState=RUNNING` and `environmentStatus=RUNNING`). When pods are in CrashLoopBackOff and the operator legitimately writes `SERVICE_DISRUPTION`, your `kubectl apply` is rejected with "Illegal state, environment is not in real time monitoring". This is independent of the operator's reconcile health — the operator can be working perfectly while the env is in disruption. Override with a status patch that **must** carry `--field-manager=fabric8-kubernetes-client` so it reuses the operator's manager and doesn't litter `managedFields` with stale `kubectl-patch` entries: `kubectl patch mstrenvironment <ns> -n <ns> --field-manager=fabric8-kubernetes-client --type=merge --subresource status --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'`. The operator overwrites the override on its next reconcile (~1 min), so apply your spec change immediately after. **This is safe** for the CR's own status subresource — unlike `kubectl patch` on operator-owned secrets, which triggers the FieldManagerConflict cascade. `eks-doctor <alias>` prints the exact override command for the env when it detects this state. See [references/debug.md](references/debug.md#admission-webhook-blocks-spec-changes).
-- **library/mobile stuck at `Init:5/6` waiting on `init-job-check` after upgrade**: the bootstrap `persistent-files-processor` in the `*-library-init` / `*-mobile-init` Jobs runs `cp -a images/.` onto the NFS PVC. If `iserver-post-upgrade-work` just spent 30–60 min doing a recursive fsGroup ownership change on the same PVC (event log shows `Setting volume ownership ... processed NNN files` with the `consider using OnRootMismatch` warning), the NFS server is saturated and the `cp` crawls at <100 KB/s with `wchan` showing `rpc_wait_bit_killable` / `nfs_wait_bit_killable` / `wait_on_page_bit_common`. Dependent library / mobile deployment pods stay at `Init:5/6` while `init-job-check` polls for `init_job_finished`. Diagnose throughput, ETA, src-vs-dst byte diff, and verdict (`PROGRESSING` / `SLOW` / `HUNG_ON_METADATA` / `HUNG`) with `eks-init-status <alias>`. **Gotcha:** the bootstrap's `[ ! -d images ]` guard looks idempotent but `migrate-web-applications` wipes the dir on every Job retry, so deleting a pod re-runs the cp from byte 0 — **only delete when `HUNG` (write_bytes flat over 5s); never kill a `SLOW` cp**. `eks-doctor` flags the symptom and routes to `eks-init-status`. See [references/debug.md](references/debug.md#common-failure-library-mobile-stuck-on-init-job-check).
+- **`kubectl apply` resource-version conflict when pivoting to JFrog**: `eks-jfrog` patches the YAML on disk and calls `kubectl apply`, but if the operator updates the CR in the same instant the apply lands, Kubernetes rejects it with `the object has been modified; please apply your changes to the latest version and try again`. The YAML is correct — the apply just lost the race. Workaround: patch only the two fields that matter directly, bypassing the stale annotation: `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --type=merge --patch '{"spec":{"imageRegistry":"jfrog.internal.microstrategy.com/mstr-docker-ci-virtual","imagePullSecrets":["jfrog-secret"]}}'`. The operator picks up the change on its next reconcile and starts the rollout.
+- **Operator stuck in unrecoverable in-memory cache**: signature is recurring `NoUpdate ... can not be recovered` events from `cloud.microstrategy.com/mstr-operator`, growing gap between `metadata.generation` and `.status.installedGeneration`, and pod images that don't match `spec.imageRegistry` despite successful applies. The verdict lives in the mstr-operator pod's memory keyed by CR uid — `eks-clear-err`, generation bumps, and spec re-applies all flow past the cache check and do nothing. **Preferred fix (no admin):** `eks-resume <alias>` — wraps the safe two-step CR-side recovery (status-patch to `ERROR` with `--field-manager=fabric8-kubernetes-client`, then apply `cloud.microstrategy.com/env-resume-monitoring=""`), then verifies the cache events stop firing within 90s. After it clears, the env usually surfaces a different underlying failure (e.g. `OPERATOR_ERROR` from a helm flake) — re-run `eks-doctor` to see the new top signal. **Fallback (cluster-admin):** if the annotation is rejected — including a consistent `mstr-validator` webhook `InternalError ... an error on the server ("unknown")` fired specifically on `env-resume-monitoring` while ordinary annotations still pass (jlonq 2026-06-01) — you must **clear the stale status, THEN restart the operator**. A bare restart is not enough: the fresh operator re-derives `ErrorState` from `.status.errorMessage` and re-wedges. Cluster-admin already exists as `~/.kube/config` context `sa-context-Cluster-CTC`. `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --subresource status --type=merge -p '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'` then `kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator` (affects all envs). Delete any orphan `pending-upgrade` helm release secret first (the `another operation in progress` lock). The fresh operator then re-runs the upgrade on its own (`ErrorState → UPGRADING → RUNNING`). **Prevention:** never `kubectl patch` / `kubectl edit` an operator-owned secret directly; always use the wrappers (`eks-aiconfig`, `eks-jfrog`, `eks-update`) — those are the entry points that don't trip the cascade. **eks-jfrog strict-decoding fallback:** if `eks-jfrog`'s `kubectl apply` fails with `strict decoding error: unknown field "spec.serviceConfigOverrides[*].containerEnvs"` (legacy field the current CRD rejects), use `--no-apply` and follow with a focused `kubectl patch --type=merge --field-manager=fabric8-kubernetes-client` carrying only `{spec: {buildNumber, imageRegistry, imagePullSecrets, imageTags}}` — bypasses CRD strict validation of unrelated legacy fields. See [references/debug.md](references/debug.md#operator-stuck-in-unrecoverable-cache).
+- **Admission webhook blocks spec applies when `controllerState != RUNNING`**: the `mstr-env-validate.v1beta1.k8s` webhook gates every spec mutation on the env being in real-time monitoring (`controllerState=RUNNING` and `environmentStatus=RUNNING`). When pods are in CrashLoopBackOff and the operator legitimately writes `SERVICE_DISRUPTION`, your `kubectl apply` is rejected with "Illegal state, environment is not in real time monitoring". This is independent of the operator's reconcile health — the operator can be working perfectly while the env is in disruption. Override with a status patch that **must** carry `--field-manager=fabric8-kubernetes-client` so it reuses the operator's manager and doesn't litter `managedFields` with stale `kubectl-patch` entries: `kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client --type=merge --subresource status --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'`. The operator overwrites the override on its next reconcile (~1 min), so apply your spec change immediately after. **This is safe** for the CR's own status subresource — unlike `kubectl patch` on operator-owned secrets, which triggers the FieldManagerConflict cascade. `eks-doctor <alias>` prints the exact override command for the env when it detects this state. See [references/debug.md](references/debug.md#admission-webhook-blocks-spec-changes).
+- **library/mobile stuck at `Init:5/6` waiting on `init-job-check` after upgrade**: the bootstrap `persistent-files-processor` in the `*-library-init` / `*-mobile-init` Jobs runs `cp -a images/.` onto the NFS PVC. If `iserver-post-upgrade-work` just spent 30–60 min doing a recursive fsGroup ownership change on the same PVC (event log shows `Setting volume ownership ... processed NNN files` with the `consider using OnRootMismatch` warning), the NFS server is saturated and the `cp` crawls at <100 KB/s with `wchan` showing `rpc_wait_bit_killable` / `nfs_wait_bit_killable` / `wait_on_page_bit_common`. Dependent library / mobile deployment pods stay at `Init:5/6` while `init-job-check` polls for `init_job_finished`. Diagnose throughput, ETA, src-vs-dst byte diff, and verdict (`PROGRESSING` / `SLOW` / `HUNG_ON_METADATA` / `HUNG`) with `eks-init-status <alias>`. **Gotcha:** the bootstrap's `[ ! -d images ]` guard looks idempotent but `migrate-web-applications` wipes the dir on every Job retry, so deleting a pod re-runs the cp from byte 0 — **only delete when `HUNG` (write_bytes flat over 5s); never kill a `SLOW` cp**. `eks-doctor` flags the symptom and routes to `eks-init-status`. See [references/debug.md](references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs).
 - **library-init / mobile-init `change-pv-owner` OOMKilled — different beast, same downstream symptom**: same `library-*` pod at `Init:5/6` but the root cause is in a different init container of the Job. The bootstrap runs `find /tmp/library -path /tmp/library/storageService -prune -o -print0 | xargs -0 -n1 -P0 chown 1000:1000` — `-P0` means **unlimited concurrent processes**, `-n1` means one file per chown. On a populated library PVC (~3500–4000 files) xargs forks thousands of chown processes simultaneously and the container OOMs at the 256 MiB cgroup limit. Signature: Job pods at `Init:OOMKilled` (not `Running 1/1`), Job `Failed completions=0/1`, exit code 137 on container `change-pv-owner`. **Pre-chowning does not help** — the process count is what OOMs, not the work; xargs spawns one process per file regardless of whether ownership needs updating. `eks-init-status` cannot recover this (no cp process to sample) — it now detects the case and points at the debug.md recovery. **Fix is manual** (~5 min, fully reversible): from a debug pod with 2 GiB memory, stash `/tmp/library` aside so the bootstrap takes the `else` branch, delete the failed Job, restore the stash, then write the `init_job_finished` marker (`${build_version}${image_name}${webapp_info_hash}` extracted verbatim from the deployment pod's `init-job-check` args). The library deployment's own `change-pv-owner` init container has the same 256 MiB limit and benefits from the same stash, so it progresses on its own. Discovered on 3mfe8 (2026-05-27). See [references/debug.md](references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled).
 - **paconsumer CrashLoop freezes an upgrade — Platform Analytics warehouse migration aborts**: an upgrade looks stuck (`spec.buildNumber` ahead of `status.installedBuildNumber`, `controllerState=SERVICE_DISRUPTION`, `errorMessage: ... paconsumer:ERROR`) while the operator is otherwise healthy. The operator won't finalize the build while `paconsumer` is `ERROR`, so a failing PA migration silently blocks the whole version bump — fix the migration and the operator auto-rolls the held upgrade to RUNNING (no separate re-trigger). The `paconsumer` container log only shows the wrapper (`Platform Analytics Data Migration Tool failed with exit code 1`); the **real SQL error is in the repository Postgres server log on the PVC** (`/pv/mstr-env-<id>/repository/log/postgresql-<Day>.log`, warehouse db `platform_analytics_wh`, superuser **`mstr`** — not `postgres`), where the blocking `ERROR:`/`STATEMENT:` repeats at the ~5–6 min crashloop cadence. Two variants: **(A) stale `etl_pa_version` marker** — backup's `etl_pa_version.csv` is a rev behind the actual schema, so the migration re-applies an already-present `ALTER ... ADD COLUMN` → `column "..." already exists` → abort. Fix = verify the DDL version's changes are all present, then **INSERT the missing `Platform_Analytics_DDL.<ver>` marker into both the live table and the backup CSV**, restart paconsumer (it then sails through the rest, e.g. pqc3c `11.3.9.1→11.6.5.1`). **Do NOT drop columns** (whack-a-mole within a multi-statement DDL file). **(B) guardless `DROP TABLE ... CASCADE`** (no `IF EXISTS`) on tables the restore never materialized → `relation does not exist` → abort. Fix = create an empty stub table owned by **`mstr_pa`**. See [references/debug.md](references/debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen).
 - **Elasticsearch `CrashLoopBackOff` (corrupt/incompatible data after upgrade)**: signature is `mstr-env-<id>-elasticsearch-service-0` at `1/2 CrashLoopBackOff` with high restart count — the `1/2` indicates istio-proxy is alive but the ES container keeps dying. Direct `kubectl exec` fails because the container exits before exec can attach. Root cause is on-disk index data incompatible with the new ES version after an upgrade. Fix: mount the shared PVC in a busybox pod, delete everything under `mstr-env-<id>/elasticsearch/mstr-env-<id>-elasticsearch-service-0/data/*`, then `kubectl delete pod` to let the StatefulSet recreate it cleanly. **Key gotcha:** the `$(node.name)` subPathExpr in the pod spec resolves to the **pod name** (`mstr-env-<id>-elasticsearch-service-0`), not the Kubernetes node hostname — don't mistake the two. See [references/debug.md](references/debug.md#common-failure-elasticsearch-crashloopbackoff-corrupt-or-incompatible-data).
diff --git a/skills/eks-env/references/aiconfig.md b/skills/eks-env/references/aiconfig.md
index 46e15a95..056616b3 100644
--- a/skills/eks-env/references/aiconfig.md
+++ b/skills/eks-env/references/aiconfig.md
@@ -108,7 +108,8 @@ immediately:
 ```bash
 KC=/Users/xuyin/Documents/Repository/eks/$(resolve_ns v85h4).kubeconfig
 NS=$(resolve_ns v85h4)
-kubectl --kubeconfig "$KC" patch mstrenvironment "$NS" -n "$NS" \
+CR=$(KUBECONFIG="$KC" resolve_cr_name "$NS")   # the CR is often NOT named after the namespace
+kubectl --kubeconfig "$KC" patch mstrenvironment "$CR" -n "$NS" \
   --field-manager=fabric8-kubernetes-client \
   --type=merge --subresource status \
   --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'
@@ -124,9 +125,10 @@ patch has to come immediately after.
 ```bash
 KC=/Users/xuyin/Documents/Repository/eks/$(resolve_ns v85h4).kubeconfig
 NS=$(resolve_ns v85h4)
+CR=$(KUBECONFIG="$KC" resolve_cr_name "$NS")
 
 # CR points at user-owned secret
-kubectl --kubeconfig "$KC" get mstrenvironment "$NS" -n "$NS" \
+kubectl --kubeconfig "$KC" get mstrenvironment "$CR" -n "$NS" \
   -o jsonpath='{.spec.aiConfigSecret}{"\n"}'
 
 # Operator translated both keys
diff --git a/skills/eks-env/references/create.md b/skills/eks-env/references/create.md
index 964f1575..accc8837 100644
--- a/skills/eks-env/references/create.md
+++ b/skills/eks-env/references/create.md
@@ -62,7 +62,7 @@ kubectl apply -f <namespace>.yaml
 After applying, monitor with:
 
 ```bash
-kubectl get mstrenvironment <namespace> -n <namespace> -w
+kubectl get mstrenvironment -n <namespace> -w
 ```
 
 Status lifecycle: `PROVISIONING` → `RUNNING` (healthy) or `OUTAGE` (degraded).
diff --git a/skills/eks-env/references/debug.md b/skills/eks-env/references/debug.md
index 3fe4f520..fc42be8c 100644
--- a/skills/eks-env/references/debug.md
+++ b/skills/eks-env/references/debug.md
@@ -38,8 +38,9 @@ See `references/known-issues.md` for the symptom-indexed runbook.
 ```bash
 export KUBECONFIG=...
 
-# Full status with error messages
-kubectl get mstrenvironment <namespace> -n <namespace> -o yaml | grep -A 10 "status:"
+# Full status with error messages. No CR name: it is NOT reliably the namespace
+# (45 of 76 envs) — listing the namespace sidesteps the question entirely.
+kubectl get mstrenvironment -n <namespace> -o yaml | grep -A 10 "status:"
 
 # List non-running pods
 kubectl get pods -n <namespace> --no-headers | grep -v Running | grep -v Completed
@@ -249,7 +250,7 @@ kubectl get pods -n <namespace> | grep -E '(library|mobile)-[a-z0-9]+-[a-z0-9]+$
 # Expected: READY moves from 1/2 to 2/2
 
 # Env status flips back to RUNNING
-kubectl get mstrenvironment <namespace> -n <namespace>
+kubectl get mstrenvironment -n <namespace>
 ```
 
 ---
@@ -465,7 +466,7 @@ Verification
 kubectl get pod -n $NS -l app=mstr-env-<id>-library
 # Expected: 2/2 Running (istio-proxy + library main)
 
-kubectl get mstrenvironment $NS -n $NS
+kubectl get mstrenvironment -n $NS
 # Expected: library no longer in errorMessage. Status may still show
 # SERVICE_DISRUPTION if other services (universalSemantic, coordinator, etc.)
 # remain broken — those are independent failures.
@@ -849,8 +850,12 @@ affects every environment that operator manages — coordinate before running.
 unset KUBECONFIG && kubectl config use-context sa-context-Cluster-CTC
 
 # 1) clear the stale terminal status (status subresource — bypasses the webhook;
-#    fabric8 manager so no stale kubectl-patch manager is left behind)
-kubectl patch mstrenvironment <ns> -n <ns> \
+#    fabric8 manager so no stale kubectl-patch manager is left behind).
+#    The CR name is NOT reliably the namespace (45 of 76 envs) — derive it.
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+kubectl patch mstrenvironment "$CR" -n "$NS" \
   --field-manager=fabric8-kubernetes-client --subresource status --type=merge \
   -p '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'
 
@@ -907,7 +912,10 @@ print(json.dumps({"spec": {
 }}))
 PY
 
-kubectl patch mstrenvironment <namespace> -n <namespace> \
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+kubectl patch mstrenvironment "$CR" -n "$NS" \
   --field-manager=fabric8-kubernetes-client \
   --type=merge \
   --patch-file=/tmp/jfrog-patch.json
@@ -940,7 +948,10 @@ the real service state on its next reconcile, so run your spec apply right after
 the override.
 
 ```bash
-kubectl patch mstrenvironment <namespace> -n <namespace> \
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+kubectl patch mstrenvironment "$CR" -n "$NS" \
   --field-manager=fabric8-kubernetes-client \
   --type=merge --subresource status \
   --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'
@@ -1133,3 +1144,149 @@ kubectl delete pod pa-log-reader pa-ddl-inspect -n $NS --ignore-not-found
 
 Discovered on pqc3c (Variant A, stale marker, 2026-06-30); the guardless-DROP
 (Variant B) was seen earlier on the same family of envs.
+
+---
+
+## Common failure: integrity-service CrashLoopBackOff (Test Center migrator skipped upgrade DDL)
+
+Symptoms
+
+- `actionStatus: UPGRADE FAILED ... integrityService is CrashLoopBackOff`, env in
+  `SERVICE_DISRUPTION`. `eks-doctor` names the CrashLooping pod and routes here.
+- Very high restart counts that keep climbing (419 on 54nav), and the **head** of the
+  pod log looks completely healthy — Tomcat starts, `Successfully create tables`,
+  `Database migration completed successfully`. Read the **tail**.
+
+This is a **product-side defect and it is older than it looks**. It predates the
+[26.09 version-ahead mistake](known-issues.md#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags)
+(mtnd7 failing since 2026-07-25, 3mfe8 since 07-20, wix8a since 07-30) — that bump merely
+hid it behind the `NOT_FOUND`-everything cascade, which is why it appears to *arrive*
+when you roll a version back. It reproduces on **both** the `m2021` and `m2608`
+integrity-service tags, so it is not an image-pin problem.
+
+### Mechanism — an exclusive range that skips same-version DDL
+
+Test Center has no Flyway/Liquibase. `test-center-service-bootstrap/main.js` runs
+`test-center-service-migrator.jar` on every pod start, and the migrator picks upgrade
+scripts by walking `upgrade/<4-part-version>/meta` for versions in the range
+`(installed, target]`, where `installed` is `max(version)` from the
+`mstr_test_center.meta` table. On an env already stamped `11.6.0800` you get, verbatim
+from the pod log:
+
+```
+DatabaseUpdater - The upgrade meta files are:                      <- empty
+DatabaseUpdater - Start to upgrade database from version 11.6.0800 to version 11.6.0800
+Database migration completed successfully                          <- applied nothing
+```
+
+Because the range is **exclusive at the start**, any DDL added to `upgrade/11.6.0800/`
+*after* the DB was first stamped `11.6.0800` never runs. 54nav was stamped on 2026-07-13,
+when that folder held only `unit_test_baseline.sql`; later 11.6.0800.xxxx builds added two
+more files to the *same* folder, and those were silently skipped forever:
+
+| script in `upgrade/11.6.0800/meta` | state on 54nav |
+|---|---|
+| `unit_test_baseline.sql` | applied (stamped 07-13) |
+| `baseline_execution_artifact.sql` | **never applied** — table absent |
+| `integrity_test_comparison.sql` | **never applied** — `comparison_type` absent |
+
+Nothing else heals it: `createTables.sql` does **not** contain `comparison_type` (the
+column exists only via that upgrade script), `spring.jpa.hibernate.ddl-auto: none` so
+Hibernate will not self-heal, and the reassuring `Successfully create tables` line is
+`CREATE TABLE IF NOT EXISTS` — a no-op that never adds a column. Fresh envs are fine
+(they walk the whole chain); envs stamped early at a version are permanently broken.
+
+**Tell it is looping without progressing:** the `meta` table re-stamps the same version on
+every pod start — 1599 rows for 11.6.0800 on 54nav.
+
+**Crash path.** `ExecutionStatusMigrationService.migrateExecutionStatuses` (line 64 → 117)
+is an `ApplicationReadyEvent` listener. Its `findByExecutionStatus` select names
+`comparison_type` → `SQLGrammarException` → the transaction is marked rollback-only →
+`UnexpectedRollbackException` → `Application run failed` → exit 1 → CrashLoop. It fails
+*after* Tomcat is up, which is why the head of the log is clean.
+
+### Fix — apply the skipped scripts by hand
+
+Verified on 54nav, 2026-07-31. **Re-extract the DDL from the image before applying this
+anywhere else** — copy `/TestCenterService/test-center-service-migrator.jar` out of a temp
+pod running the integrity-service image and read `upgrade/<ver>/meta` plus the `.sql`
+files it names, rather than guessing a column type from this page.
+
+Run against `mstr_test_center_service` as superuser `mstr` in the repository pod. Both
+statements are `IF NOT EXISTS`, so re-running is harmless; `integrity_test_comparison` was
+empty (0 rows), so the ALTER is free:
+
+```sql
+set schema 'mstr_test_center';
+ALTER TABLE integrity_test_comparison ADD COLUMN IF NOT EXISTS comparison_type INT DEFAULT 0;
+CREATE TABLE IF NOT EXISTS baseline_execution_artifact ( ... );   -- + 4 idx_bea_* indexes
+ALTER TABLE baseline_execution_artifact OWNER TO mstr_test_center;
+```
+
+The owner line matters: the migrator connects as `mstr_test_center`, so a table created by
+`mstr` would not match the rest of the schema. After the DDL,
+`kubectl delete pod <integrity pod> -n $NS` — on 54nav it came up `2/2 Running` in ~70 s
+after 419 restarts.
+
+**Do NOT.**
+- Do NOT re-pin the integrity-service image. Both tag lines carry the defect.
+- Do NOT read the head of the pod log and conclude the service is healthy.
+- Do NOT expect a pod delete alone to help — every restart re-runs the same empty
+  migration and adds another `meta` row.
+
+**Candidate `eks-doctor` deep check (not implemented):** compare `max(version)` in
+`mstr_test_center.meta` against the scripts listed in the image's
+`upgrade/<that version>/meta`, and flag any named script whose objects are absent from the
+schema. That is the generic form of this bug and it will recur on the next version line.
+It needs repository-pod exec plus a DDL inventory, so it was deliberately left out of the
+per-env `eks-doctor`, which only detects `integrityService:ERROR` + CrashLoop and routes
+here.
+
+---
+
+## Common failure: chart-vs-out-of-band secret drift (`references non-existent secret key`)
+
+Symptoms
+
+- iserver stuck at `Init:0/6` with **0 restarts** — no crash, no application log, because
+  the container never starts.
+- Pod events show `MountVolume.SetUp failed ... references non-existent secret key:
+  license-update-key`.
+
+**Root cause.** A helm revision bump added a **required** projected key to the
+`passwords` secret — the chart projects `passwords/license-update-key` →
+`/opt/mstr/.credentials/LICENSE_CONTROLLER_JWT` but does **not** create the `passwords`
+secret. That secret is provisioned out-of-band by the env tooling and carries no
+`app.kubernetes.io/managed-by=Helm` label, so helm will never reconcile the new key into
+it. A projected secret item without `optional: true` is hard-required, so the kubelet
+refuses to build the **whole** `secret-volume` and the pod waits in Init forever.
+
+Confirm the regression by diffing helm revisions — the key count goes 0 → 1:
+
+```bash
+helm -n <ns> get manifest <rel> --revision <N-1> | grep -c license-update-key   # 0
+helm -n <ns> get manifest <rel> --revision <N>   | grep -c license-update-key   # 1
+```
+
+**Fix.** Create the key. Empty is correct here: no license-controller service is deployed
+on-prem, so the JWT is unused — the key only has to *exist* to satisfy the kubelet.
+
+```bash
+kubectl -n <ns> patch secret passwords --type=merge \
+  -p '{"stringData":{"license-update-key":""}}'
+```
+
+**Do NOT.**
+- Do NOT delete the pod to hurry it along. The kubelet's `FailedMount` backoff caps around
+  2 min and it recovers on its own once the key exists.
+- Do NOT treat the secret as corrupt and recreate it.
+
+**Generalization — triage any `references non-existent secret key` after an upgrade as
+chart-vs-out-of-band-secret drift, not as a corrupt secret.** Check ownership first:
+
+```bash
+kubectl get secret <name> -n <ns> -o jsonpath='{.metadata.labels}'
+```
+
+Empty labels mean helm does not own that secret and will never reconcile new keys into
+it, so every future required-key addition lands as this same Init hang.
diff --git a/skills/eks-env/references/jfrog-images.md b/skills/eks-env/references/jfrog-images.md
index 2e5dfe70..2b058139 100644
--- a/skills/eks-env/references/jfrog-images.md
+++ b/skills/eks-env/references/jfrog-images.md
@@ -159,7 +159,9 @@ Full background and the prevention pattern (use the wrappers, never
 
 ```bash
 export KUBECONFIG=$EKS_DIR/<ns>.kubeconfig
-kubectl get mstrenvironment <ns> -n <ns> \
+# No CR name — the namespace holds exactly one CR and it is usually NOT named
+# after the namespace (45 of 76 envs); NAME below prints what it is really called.
+kubectl get mstrenvironment -n <ns> \
   -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,\
 CTRL:.status.controllerState,GEN:.metadata.generation,INSTGEN:.status.installedGeneration
 
diff --git a/skills/eks-env/references/known-issues.md b/skills/eks-env/references/known-issues.md
index 5df54149..f71cc635 100644
--- a/skills/eks-env/references/known-issues.md
+++ b/skills/eks-env/references/known-issues.md
@@ -32,6 +32,10 @@ FieldManagerConflict, PA warehouse migration, MSIReg corruption) see
 | Library login "keeps loading" (identityToken pending) while env RUNNING | [PA ETL I/O-starves metadata DB](#library-login-hangs--pa-etl-io-starves-the-metadata-db) |
 | Webhook blocks a spec patch during OUTAGE; two-step status→spec loses the race | [Webhook admission race](#webhook-admission-race-when-forcing-status) |
 | Upgrade frozen, gen gap, NO `can not be recovered` events, services CrashLooping | [Wedged operator pod](#wedged-operator-pod-vs-service-blocks-finalization) |
+| `.status.errorMessage` lists **every** service `NOT_FOUND`, env `OUTAGE`, all pods Running | [microstrategyVersion ahead of the operator](#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags) |
+| `UPGRADE`/`FAILED` `cannot re-use a name that is still in use`, env stays RUNNING on the old version, no orphan helm lock | [Operator took the install branch](#cannot-re-use-a-name-that-is-still-in-use--operator-took-the-install-branch) |
+| `integrityService is CrashLoopBackOff` / `SERVICE_DISRUPTION`, often right after a version rollback | [Test Center migrator skipped upgrade DDL](debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl) |
+| iserver `Init:0/6` with **0 restarts**, `references non-existent secret key: license-update-key` | [Chart-vs-out-of-band secret drift](debug.md#common-failure-chart-vs-out-of-band-secret-drift-references-non-existent-secret-key) |
 
 ---
 
@@ -368,7 +372,10 @@ current pods** fails → the operator never rolls the new images and **parks** t
 2. Pods now healthy but the operator is still parked. Clear stale status + restart the
    operator (cluster-admin):
    ```bash
-   kubectl patch mstrenvironment <ns> -n <ns> --field-manager=fabric8-kubernetes-client \
+   source skills/eks-env/scripts/resolve-ns.sh
+   NS=<namespace>
+   CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+   kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client \
      --type=merge --subresource status \
      --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'
    kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator
@@ -420,7 +427,10 @@ the exploded Spring Boot layout of the last-good `.00023` to a malformed single
 exploded `.00023` works as-is):
 
 ```bash
-kubectl patch mstrenvironment <ns> -n <ns> --field-manager=fabric8-kubernetes-client \
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client \
   --type=merge --patch '{"spec":{"imageTags":{"cloud-connector-server":"m2021-.-11.6.0700.00023"}}}'
 ```
 
@@ -579,7 +589,10 @@ commands.
 `--subresource`):
 
 ```bash
-kubectl patch mstrenvironment <ns> -n <ns> \
+source skills/eks-env/scripts/resolve-ns.sh
+NS=<namespace>
+CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
+kubectl patch mstrenvironment "$CR" -n "$NS" \
   --field-manager=fabric8-kubernetes-client --type=merge \
   --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null},"spec":{ ...your spec change... }}'
 ```
@@ -627,3 +640,124 @@ cleanup phase, not a stall; confirm by tailing operator logs filtered to the env
 - **unrecoverable cache** ([debug.md](debug.md#operator-stuck-in-unrecoverable-cache)):
   recurring `NoUpdate ... can not be recovered` events + `errorMessage` set — a bare
   restart is not enough (clear status first, or use `eks-resume`).
+
+---
+
+## microstrategyVersion ahead of the operator's shipped charts and tags
+
+**Symptom.** `.status.errorMessage` lists **every** service as `NOT_FOUND`
+(`paconsumer:NOT_FOUND`, `collabServer:NOT_FOUND`, `iserver:NOT_FOUND`, …), the env flips
+to `OUTAGE`, and the upgrade never finalizes — while every pod in the namespace is
+`Running` and healthy. The `NOT_FOUND`-**everything** cascade is the tell. Measured on
+`54nav` (`env-523sfnijw6d27c3c`) 2026-07-31 while diagnosing a failed
+`11.6.0800.0158 → 0162` upgrade; confirmed on `54kcg`, `am299`, `lod74`, `yfwtn`,
+`u6btx`, `pq2sm`.
+
+**Root cause.** The operator ships **per-version assets that stop at the operator's own
+version line** — the running `mstr-operator:26.08.225` image carries charts
+`/home/mstr/operator/helm/microstrategy-<ver>.tgz` for 25.09 … 26.08, and its
+`mstr-operator/mstr-env-config` ConfigMap carries service tags
+`/etc/config/tags-cmc-<ver>.json` for 24.09 … 26.08. A CR carrying
+`spec.microstrategyVersion: 26.09` breaks two independent things at once, which is why
+it does not look like a version problem:
+
+1. `helm upgrade ... microstrategy-26.09.tgz` → `Error: path "…/microstrategy-26.09.tgz"
+   not found` → `actionStatus.status=FAILED`, the build never finalizes.
+2. `ServiceStatusesHolder — Failed to load build for version 26.09` /
+   `java.io.FileNotFoundException: /etc/config/tags-cmc-26.09.json` → the operator cannot
+   map **any** service, so every one of them is reported `NOT_FOUND` and the rollup goes
+   to `OUTAGE`.
+
+On 54nav the requested build `11.6.0800.0162` had **all 42 image tags on branch
+`m2608`**, and the CR's `last-applied-configuration` still said
+`microstrategyVersion: 26.07` — so `26.09` was a **mislabel of an m2608 build**: the
+version field was bumped past what the operator supports while the image set stayed on
+26.08.
+
+**Fix.** Put the version back on a line the operator actually ships, which keeps the
+existing build pins:
+
+```bash
+source skills/eks-env/scripts/resolve-ns.sh
+NS=$(resolve_ns <alias>)
+export KUBECONFIG="$EKS_DIR/$NS.kubeconfig"
+CR=$(resolve_cr_name "$NS")          # NOT the namespace on 45 of 76 envs
+
+kubectl patch mstrenvironment "$CR" -n "$NS" \
+  --field-manager=fabric8-kubernetes-client --type=merge \
+  --patch '{"spec":{"microstrategyVersion":"26.08"}}'
+```
+
+Confirm the operator's real inventory before picking the value if you are unsure:
+`kubectl --context sa-context-Cluster-CTC exec -n mstr-operator deploy/mstr-operator-deployment
+-- ls /home/mstr/operator/helm`. The alternative is an admin upgrade of the operator to a
+26.09-capable build.
+
+**Do NOT.**
+- Do NOT chase the individual `NOT_FOUND` services. It is a version-label problem; the
+  services are fine and the list is an artifact of the tags file failing to load.
+- Do NOT trust any other `eks-doctor` verdict while this one is red — every check below
+  it reads the same unreadable service map and reports derived nonsense. `eks-doctor`
+  therefore reports this check **first** and suppresses the Platform Analytics verdict
+  when *every* service is `NOT_FOUND` (before that fix it raised a false
+  `paconsumer` / PA-warehouse-migration FAIL against a pod that was `2/2 Running` with 0
+  restarts — observed on u6btx and pq2sm).
+- Do NOT expect the rollback to leave the env healthy. Clearing the chart/tags wedge
+  frequently exposes the older
+  [integrity-service migrator defect](debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl),
+  which the cascade had been hiding.
+
+---
+
+## `cannot re-use a name that is still in use` — operator took the install branch
+
+**Symptom.** `status.actionStatus` = `UPGRADE` / `FAILED` with
+`Exec helm install <release>-autobot2 …/autobot-<ver>.tgz … failed: [Error: INSTALLATION
+FAILED: cannot re-use a name that is still in use]`, while the env itself stays `RUNNING`
+on the **old** version and never retries.
+
+**Distinguish from the helm `pending-upgrade` lock.** This is a *different* failure with
+a similar shape: here there is **no** orphan lock — every helm release in the namespace is
+`deployed`/`superseded` (`helm -n <ns> list -a`). The orphan `pending-upgrade` release
+secret and its `another operation in progress` message are handled in
+[debug.md](debug.md#fix--fallback-clear-the-status-then-restart-the-mstr-operator-pod-cluster-admin);
+deleting a secret here would be deleting nothing.
+
+**Root cause.** During the upgrade the operator logs
+`AbstractHelm - Checking helm exists for <ns>`. A healthy check returns an `Exec result:`
+line in under a second. Under API-server connection starvation the check hangs ~10 s
+(matching the fabric8 `timeout of 10000 ms … getting a connection to 10.96.0.1:443`),
+emits **no** `Exec result:` line at all, and the operator then takes the **install**
+branch for a release that already exists — which helm rejects. Corroborating evidence in
+the same window: 206 of those 10 s timeouts in ~100 min of leader-pod logs, one landing on
+the failing env's own resource 2 s before the wrong branch was taken. The operator's CPU
+limit is only `500m` for ~77 envs, which is the plausible driver.
+
+**Why it then sits forever.** The operator sets `installedGeneration ==
+metadata.generation` even though the action FAILED, and returns to `MonitoringState`.
+`ReconcileFilter` only re-fires when the generation differs, so **the upgrade is never
+retried on its own**.
+
+**Fix.** Re-trigger reconcile with a `spec.internalRevision` bump (the CRD type is
+**string**, nullable):
+
+```bash
+source skills/eks-env/scripts/resolve-ns.sh
+NS=$(resolve_ns <alias>)
+export KUBECONFIG="$EKS_DIR/$NS.kubeconfig"
+CR=$(resolve_cr_name "$NS")
+
+kubectl patch mstrenvironment "$CR" -n "$NS" \
+  --field-manager=fabric8-kubernetes-client --type=merge \
+  --patch '{"spec":{"internalRevision":"2"}}'
+```
+
+`eks-update <alias> --revision N` wraps the same bump.
+
+**Do NOT.**
+- Do NOT restart the operator on the strength of one env. Check the blast radius first —
+  compare `spec.microstrategyVersion` against `status.installedVersion` across every env
+  (`kubectl get mstrenvironment -A -o json | …`). If ~55 envs reached the target version
+  and one did not, the operator is healthy, this env was simply unlucky, and a restart is
+  the wrong lever (and carries the ACR and informer-race risks above).
+- Do NOT hunt for a stuck helm release to delete — there isn't one.
diff --git a/skills/eks-env/references/migrate-nfs.md b/skills/eks-env/references/migrate-nfs.md
index 45bdb56e..88fd7dca 100644
--- a/skills/eks-env/references/migrate-nfs.md
+++ b/skills/eks-env/references/migrate-nfs.md
@@ -43,6 +43,17 @@ visualization plugins**. Capture these first:
 ```bash
 export KUBECONFIG=$EKS_DIR/<namespace>.kubeconfig
 NS=<namespace>; REL=<mstr-env-xxxx>   # internal release name (PVC prefix)
+# The MstrEnvironment CR is NOT reliably named after its namespace — 45 of 76
+# envs on this cluster name it something else, with no pattern. Resolve it once
+# here, BEFORE anything is deleted: steps 3 and 4 both need it, and by step 4 the
+# CR is gone. resolve_cr_name refuses to guess when the namespace holds 0 or more
+# than 1 CR — which matters, because step 3 feeds this into `kubectl delete`.
+source skills/eks-env/scripts/resolve-ns.sh
+CR=$(resolve_cr_name "$NS") || exit 1
+# Snapshot the live spec now; step 4 renders the recreate manifest from it. The
+# MstrEnvironmentRecord carries the CR's name too (57 of 89 records are not named
+# after their namespace), so $CR is what step 3 must delete there as well.
+kubectl get mstrenvironment "$CR" -n "$NS" -o json > cr.current.json
 # Library configOverride (image FS — regenerated on recreate, custom deltas lost)
 kubectl exec deploy/${REL}-library -n $NS -- \
   cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties > configOverride.current
@@ -112,13 +123,16 @@ hard-deleted even without Retain — but Retain is cleaner for rollback.)
 ### 3. Delete the env, the PVC, and the leftover record (in this order)
 
 ```bash
-kubectl delete mstrenvironment $NS -n $NS            # finalizer drains workloads
+kubectl delete mstrenvironment "$CR" -n $NS          # finalizer drains workloads
 # The shared PVC is NOT auto-deleted by the finalizer — delete it so the new env
 # provisions a fresh PVC on the target class (PV is Retain -> data preserved):
 kubectl delete pvc ${REL}-persistent-storage -n $NS
 # "Environment record already exists, clean it first": a MstrEnvironmentRecord
-# CR persists as the operator's registry. Delete it or the recreate is rejected:
-kubectl delete mstrenvironmentrecord $NS -n $NS
+# CR persists as the operator's registry. Delete it or the recreate is rejected.
+# It is named after the CR, NOT the namespace — passing $NS deletes nothing on
+# the 57 of 89 envs where the two differ, and the miss is silent.
+kubectl delete mstrenvironmentrecord "$CR" -n $NS
+kubectl get mstrenvironmentrecord "$CR" -n $NS   # must be NotFound before step 4
 ```
 
 ### 4. Render + apply the recreate manifest on the new class
@@ -128,17 +142,20 @@ kubectl delete mstrenvironmentrecord $NS -n $NS
 URL=$(aws s3 presign "s3://mci-dev-mstrbak/<env_name>/<object>.tar.gz" --expires-in 604800)
 curl -s -o /dev/null -w '%{http_code}' --range 0-1 "$URL"   # expect 206/200
 
-# Clean create manifest from the live spec (keeps everything, swaps SC + restoreFrom):
-kubectl get mstrenvironment $NS -n $NS -o json \
- | python3 scripts/lib/render-recreate-yaml.py \
+# Clean create manifest from the SNAPSHOT taken in the prep block above — the CR
+# itself was deleted in step 3, so re-reading it here returns nothing and pipes an
+# empty manifest into `kubectl apply` with the environment already gone.
+# (`migrate-nfs.sh` does the same: it writes cr.current.json before deleting.)
+python3 scripts/lib/render-recreate-yaml.py \
      --storage-class nfs-client-provisioner-storage-class-103 --restore-url "$URL" \
+     < cr.current.json \
  | kubectl apply -f -
 ```
 
 Monitor to RUNNING:
 
 ```bash
-kubectl get mstrenvironment $NS -n $NS -w
+kubectl get mstrenvironment -n $NS -w
 kubectl get pvc -n $NS          # confirm new PVC bound to the target storage class
 ```
 
diff --git a/skills/eks-env/references/scripts.md b/skills/eks-env/references/scripts.md
index 9d12f141..9d5f5e8d 100644
--- a/skills/eks-env/references/scripts.md
+++ b/skills/eks-env/references/scripts.md
@@ -108,7 +108,7 @@ Edits the YAML file in-place and runs `kubectl apply`. After applying, monitor w
 
 ```bash
 eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
-kubectl get mstrenvironment <namespace> -n <namespace> -w
+kubectl get mstrenvironment -n <namespace> -w
 ```
 
 For build-level image pinning, use `apply-jfrog-images.sh` instead of
diff --git a/skills/eks-env/scripts/eks-doctor.sh b/skills/eks-env/scripts/eks-doctor.sh
index 95bd912b..f7bd094e 100755
--- a/skills/eks-env/scripts/eks-doctor.sh
+++ b/skills/eks-env/scripts/eks-doctor.sh
@@ -344,12 +344,12 @@ else
       info "  Cause: xargs -P0 chown blew the 256 MiB cgroup limit on the library PVC."
       info "  eks-init-status cannot recover this (no cp process to sample)."
       info "  Manual recovery (stash + marker write, ~5 min, reversible):"
-      info "    See: references/debug.md#common-failure-library-init-mobile-init-change-pv-owner-oomkilled"
+      info "    See: references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled"
       OVERALL_OK=0
     else
       info "  Likely cause: bootstrap cp -a hung on slow NFS (post-upgrade fsGroup chown leftover)."
       info "  Run: eks-init-status $NS_INPUT       (throughput, ETA, interactive recovery)"
-      info "  See: references/debug.md#common-failure-library-mobile-stuck-on-init-job-check"
+      info "  See: references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs"
       # Not red — slow progress is normal; eks-init-status decides if intervention is warranted.
     fi
   fi
diff --git a/skills/eks-env/scripts/eks-init-status.sh b/skills/eks-env/scripts/eks-init-status.sh
index 9a7dfdde..73d6c390 100755
--- a/skills/eks-env/scripts/eks-init-status.sh
+++ b/skills/eks-env/scripts/eks-init-status.sh
@@ -25,7 +25,7 @@
 # PROGRESSING throws away work — only delete when truly hung and the
 # original NFS load source is gone.
 #
-# See: references/debug.md#common-failure-library-mobile-stuck-on-init-job-check
+# See: references/debug.md#common-failure-library--mobile-stuck-on-init-job-check-cp--a-hung-on-nfs
 set -euo pipefail
 
 SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
@@ -141,7 +141,7 @@ for JOB in $JOBS_RAW; do
       info "  Cause: xargs -P0 chown spawns ~thousands of concurrent processes,"
       info "         each ~2-3 MiB resident — blows the 256 MiB cgroup limit."
       info "  Pre-chowning does NOT help (process count is what OOMs, not the work)."
-      info "  Recovery: see references/debug.md#common-failure-library-init-mobile-init-change-pv-owner-oomkilled"
+      info "  Recovery: see references/debug.md#common-failure-library-init--mobile-init-change-pv-owner-oomkilled"
       info "    (5-step manual stash + marker write, ~5 min, fully reversible)"
     fi
     continue
diff --git a/skills/eks-env/scripts/migrate-nfs.sh b/skills/eks-env/scripts/migrate-nfs.sh
index 9f2a8e8f..f1128fea 100755
--- a/skills/eks-env/scripts/migrate-nfs.sh
+++ b/skills/eks-env/scripts/migrate-nfs.sh
@@ -309,14 +309,20 @@ done
 log "Deleting PVC $PVC_CLAIM (old PV stays Released/Retain) ..."
 kc delete pvc "$PVC_CLAIM" --wait=true --timeout=120s >/dev/null 2>&1 || true
 # "Environment record already exists, clean it first" — remove the leftover registry CR.
-if kc get mstrenvironmentrecord "$NS" >/dev/null 2>&1; then
-  log "Clearing leftover MstrEnvironmentRecord ..."
+# Addressed by $CR_NAME, NOT $NS: measured 2026-07-31, the record's metadata.name
+# equals the MstrEnvironment CR's name on all 78 namespaces holding both, and 57 of
+# 89 records are not named after their namespace. Using $NS made both the delete AND
+# the guard below look up a name that does not exist — so the guard read "not found"
+# as "cleared" and let the run proceed to an apply that the webhook then rejected,
+# with the environment already deleted.
+if kc get mstrenvironmentrecord "$CR_NAME" >/dev/null 2>&1; then
+  log "Clearing leftover MstrEnvironmentRecord $CR_NAME ..."
   for t in 1 2 3 4 5; do
-    kc delete mstrenvironmentrecord "$NS" --wait=true --timeout=60s >/dev/null 2>&1 && break
+    kc delete mstrenvironmentrecord "$CR_NAME" --wait=true --timeout=60s >/dev/null 2>&1 && break
     sleep 5
   done
 fi
-kc get mstrenvironmentrecord "$NS" >/dev/null 2>&1 \
+kc get mstrenvironmentrecord "$CR_NAME" >/dev/null 2>&1 \
   && die "MstrEnvironmentRecord still present; clear it before applying (see references/migrate-nfs.md)."
 
 # ----- 5) apply recreate ----------------------------------------------------
diff --git a/skills/eks-env/scripts/test/known_issues_links_test.sh b/skills/eks-env/scripts/test/known_issues_links_test.sh
new file mode 100755
index 00000000..d40d3d64
--- /dev/null
+++ b/skills/eks-env/scripts/test/known_issues_links_test.sh
@@ -0,0 +1,136 @@
+#!/usr/bin/env bash
+# Link-integrity tests for the eks-env runbooks.
+#
+# Two independent sets of pointers have to resolve, and only one of them lives
+# in a markdown file:
+#
+#   1. every `#anchor` link in `references/known-issues.md` (the symptom index
+#      is the documented entry point — a row that lands nowhere is worse than a
+#      missing row, because the operator stops looking);
+#   2. every `references/<file>.md#<anchor>` string that a *script* prints. When
+#      `eks-doctor` names a runbook it is telling an operator mid-incident where
+#      to go; those anchors are invisible to any markdown link checker, so a
+#      heading rename here silently breaks the tool's own advice.
+#
+# Anchors are matched against GitHub's slug algorithm, which is what renders
+# these files on the intranet wiki.
+set -uo pipefail
+
+HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
+SKILL_ROOT="$(cd "$HERE/../.." && pwd)"
+REFS="$SKILL_ROOT/references"
+SCRIPTS="$SKILL_ROOT/scripts"
+
+pass=0
+fail=0
+note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }
+
+# GitHub heading -> anchor: lowercase, drop everything that is not
+# [a-z0-9 _-], then spaces to hyphens. Consecutive hyphens are KEPT (which is
+# why `A — B` slugs as `a--b`).
+# Emits a trailing newline: heading_slugs feeds a `while read` loop, which drops
+# an unterminated final line.
+slugify() {
+  printf '%s\n' "$1" \
+    | LC_ALL=C tr '[:upper:]' '[:lower:]' \
+    | LC_ALL=C sed -E 's/[^a-z0-9 _-]//g; s/ /-/g'
+}
+
+# All heading slugs in one markdown file, one per line. Skips fenced code
+# blocks so a `## step two` bash comment inside an example cannot masquerade as
+# a heading. Both CommonMark fence characters count: a `~~~` block was invisible
+# to an earlier version of this loop, which let a phantom heading inside one
+# satisfy a link that GitHub would render as dangling.
+heading_slugs() {
+  local file="$1" line in_fence=0 text
+  while IFS= read -r line; do
+    if [[ "$line" == '```'* || "$line" == '~~~'* ]]; then
+      in_fence=$((1 - in_fence)); continue
+    fi
+    [[ $in_fence -eq 1 ]] && continue
+    [[ "$line" =~ ^#{1,6}[[:space:]]+ ]] || continue
+    text="$(printf '%s' "$line" | sed -E 's/^#+[[:space:]]+//')"
+    slugify "$text"
+  done < "$file"
+}
+
+# Cache of "<file>\t<slug>" pairs so each markdown file is parsed once.
+SLUG_INDEX="$(mktemp)"
+trap 'rm -f "$SLUG_INDEX"' EXIT
+for f in "$REFS"/*.md "$SKILL_ROOT/SKILL.md"; do
+  base="$(basename "$f")"
+  while IFS= read -r s; do
+    [[ -n "$s" ]] && printf '%s\t%s\n' "$base" "$s" >> "$SLUG_INDEX"
+  done < <(heading_slugs "$f")
+done
+
+anchor_resolves() {
+  local file="$1" anchor="$2"
+  grep -qxF "$(printf '%s\t%s' "$file" "$anchor")" "$SLUG_INDEX"
+}
+
+check_anchor() {
+  local file="$1" anchor="$2" origin="$3"
+  if [[ ! -f "$REFS/$file" && ! -f "$SKILL_ROOT/$file" ]]; then
+    note "FAIL $origin -> target file '$file' does not exist"
+    return
+  fi
+  if anchor_resolves "$file" "$anchor"; then
+    note "PASS $origin -> $file#$anchor"
+  else
+    note "FAIL $origin -> $file#$anchor resolves to NO heading"
+  fi
+}
+
+# --- 1. Every anchored markdown link, in every runbook ------------------------
+# The symptom index in known-issues.md is the reason this test exists, but the
+# same breakage is possible from SKILL.md and every other reference, and the
+# check costs nothing extra. `](#a)` (same file) and `](debug.md#a)`
+# (cross-file) both appear; external https:// links carry a colon and never
+# match this pattern.
+for src in "$REFS"/*.md "$SKILL_ROOT/SKILL.md"; do
+  src_base="$(basename "$src")"
+  while IFS= read -r link; do
+    target="${link#](}"; target="${target%)}"
+    file="${target%%#*}"
+    anchor="${target#*#}"
+    file="${file##*/}"                    # SKILL.md writes `references/debug.md#…`
+    [[ -z "$file" ]] && file="$src_base"
+    check_anchor "$file" "$anchor" "$src_base link"
+  done < <(grep -oE '\]\([a-zA-Z0-9./_-]*#[a-zA-Z0-9_-]+\)' "$src" | sort -u)
+done
+
+# --- 2. Every runbook anchor a script prints to an operator -------------------
+# Only the shipped scripts, not scripts/test/* — a test file may legitimately
+# carry an expected-anchor list, and asserting on it would be circular.
+while IFS= read -r ref; do
+  file="${ref#references/}"; file="${file%%#*}"
+  anchor="${ref#*#}"
+  check_anchor "$file" "$anchor" "script-emitted"
+done < <(grep -ohE 'references/[a-zA-Z0-9._-]+\.md#[a-zA-Z0-9_-]+' "$SCRIPTS"/*.sh | sort -u)
+
+# --- 3. Guard against a vacuously green run -----------------------------------
+# A regex that stops matching would report "0 failed" while checking nothing.
+# Both sources are known to be non-trivial; assert a floor rather than an exact
+# count, so adding a runbook row does not fail the suite.
+index_links=$(grep -cE '\]\([a-zA-Z0-9./_-]*#[a-zA-Z0-9_-]+\)' "$REFS/known-issues.md")
+script_refs=$(grep -ohE 'references/[a-zA-Z0-9._-]+\.md#[a-zA-Z0-9_-]+' "$SCRIPTS"/*.sh | sort -u | wc -l | tr -d '[:space:]')
+if [[ "$index_links" -ge 15 ]]; then
+  note "PASS symptom index still yields anchored links ($index_links)"
+else
+  note "FAIL symptom index still yields anchored links -> only $index_links"
+fi
+if [[ "$script_refs" -ge 6 ]]; then
+  note "PASS scripts still emit runbook anchors ($script_refs distinct)"
+else
+  note "FAIL scripts still emit runbook anchors -> only $script_refs distinct"
+fi
+if [[ "$(wc -l < "$SLUG_INDEX" | tr -d '[:space:]')" -ge 50 ]]; then
+  note "PASS heading index built from the markdown files"
+else
+  note "FAIL heading index built from the markdown files -> too few headings parsed"
+fi
+
+echo
+echo "passed: $pass  failed: $fail"
+[[ $fail -eq 0 ]]
diff --git a/skills/eks-env/scripts/test/migrate_nfs_record_name_test.sh b/skills/eks-env/scripts/test/migrate_nfs_record_name_test.sh
new file mode 100755
index 00000000..e4e4db9f
--- /dev/null
+++ b/skills/eks-env/scripts/test/migrate_nfs_record_name_test.sh
@@ -0,0 +1,158 @@
+#!/usr/bin/env bash
+# Regression test: migrate-nfs.sh must address the leftover MstrEnvironmentRecord
+# by its REAL name, not by the namespace.
+#
+# Measured on the live cluster 2026-07-31: `MstrEnvironmentRecord.metadata.name`
+# equals the MstrEnvironment CR's name on all 78 namespaces holding both, and
+# **57 of 89 records are NOT named after their namespace** (namespace
+# `env-35qpq88y` holds record `test-env`, `env-3z781ckg` holds `source`, …).
+#
+# The old `kc delete mstrenvironmentrecord "$NS"` therefore no-opped on those
+# envs, and — worse — the guard right after it (`kc get mstrenvironmentrecord
+# "$NS" && die`) ALSO looked up the wrong name, so it saw "not found", read that
+# as "cleared", and let the run continue. The operator got a deleted environment
+# plus an `apply` rejected with "Environment record already exists, clean it
+# first" and no clue why the cleanup that just claimed success did nothing.
+#
+# This is the same class of bug as the CR-name one fixed in resolve-ns.sh, on a
+# second resource nobody had checked.
+#
+# Runs the REAL destructive path (--yes --no-wait) against a stateful kubectl
+# stub that logs every invocation, then asserts on the logged argv.
+set -uo pipefail
+
+HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
+SCRIPTS="$(cd "$HERE/.." && pwd)"
+ENTRY="$SCRIPTS/migrate-nfs.sh"
+
+pass=0
+fail=0
+note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }
+
+ALIAS="pq2sm"
+NS="env-h3j8i7mvvjo85j7g"
+CR="mci-pq2sm-dev"            # deliberately NOT the namespace — the whole point
+TO_SC="nfs-client-provisioner-storage-class-105"
+
+TMP=$(mktemp -d)
+EKS_DIR="$TMP/eks"
+mkdir -p "$EKS_DIR"
+: > "$EKS_DIR/$NS.kubeconfig"
+KLOG="$TMP/kubectl.log"
+STATE="$TMP/state"
+mkdir -p "$STATE"
+
+STUB="$TMP/bin"
+mkdir -p "$STUB"
+cat > "$STUB/kubectl" <<EOF
+#!/usr/bin/env bash
+# Log every invocation verbatim, one per line, for argv assertions.
+printf '%s\n' "\$*" >> "$KLOG"
+case "\$*" in
+  # The CR resolves to a name that is NOT the namespace.
+  *"get mstrenvironment"*"jsonpath={.items[*].metadata.name}"*)
+    echo "$CR"; exit 0 ;;
+  *"delete mstrenvironment "*)
+    touch "$STATE/cr-deleted"; exit 0 ;;
+  # After the delete, the CR is gone: this is what breaks the wait loop.
+  *"get mstrenvironment "*)
+    [[ -e "$STATE/cr-deleted" ]] && exit 1
+    cat <<'JSON'
+{"apiVersion":"cloud.microstrategy.com/v1","kind":"MstrEnvironment",
+ "metadata":{"name":"$CR","namespace":"$NS"},
+ "spec":{"microstrategyVersion":"26.07","dnsEntry":"mci-pq2sm-dev.example",
+   "persistentVolumeClaimSpecOverrides":{"storageClassName":"nfs-client-provisioner-storage-class",
+     "resources":{"requests":{"storage":100}}}},
+ "status":{"environmentStatus":"RUNNING"}}
+JSON
+    exit 0 ;;
+  # The record exists under the CR's name only. A lookup by namespace MUST miss,
+  # exactly as it does on the 57 live envs where the two differ.
+  *"get mstrenvironmentrecord $CR"*)
+    [[ -e "$STATE/record-deleted" ]] && exit 1
+    echo "$CR"; exit 0 ;;
+  *"get mstrenvironmentrecord"*)
+    exit 1 ;;
+  *"delete mstrenvironmentrecord $CR"*)
+    touch "$STATE/record-deleted"; exit 0 ;;
+  *"delete mstrenvironmentrecord"*)
+    exit 1 ;;
+  *"get pvc -o name"*)
+    echo "persistentvolumeclaim/mstr-env-test-persistent-storage"; exit 0 ;;
+  *"get pvc"*"storageClassName"*)  echo "nfs-client-provisioner-storage-class"; exit 0 ;;
+  *"get pvc"*"volumeName"*)        echo "pvc-testvol-0001"; exit 0 ;;
+  *"get svc"*"ingressgateway"*)    echo "10.16.34.25"; exit 0 ;;
+  *"get pods -o name"*)            echo "pod/mstr-env-test-iserver-0"; exit 0 ;;
+  *"containers[0].name"*)          echo "ctr"; exit 0 ;;
+  *"tar czf -"*"plugins"*)         printf 'PLUGINDATA' | gzip -c; exit 0 ;;
+  *"ls -A"*"plugins"*)             echo "Sankey"; exit 0 ;;
+  *"pgrep -x MSTRSvr"*)            echo "/opt/mstr/ContainerState/odbc.ini"; exit 0 ;;
+  *"get secret"*)                  echo "apiVersion: v1"; exit 0 ;;
+  *)                               exit 0 ;;
+esac
+EOF
+chmod +x "$STUB/kubectl"
+
+cat > "$STUB/aws" <<'EOF'
+#!/usr/bin/env bash
+case "$*" in
+  *"head-object"*) echo "123456"; exit 0 ;;
+  *"presign"*)     echo "https://example.invalid/presigned"; exit 0 ;;
+  *)               exit 0 ;;
+esac
+EOF
+chmod +x "$STUB/aws"
+cat > "$STUB/curl" <<'EOF'
+#!/usr/bin/env bash
+echo "206"
+EOF
+chmod +x "$STUB/curl"
+
+run_out=$(EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
+  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
+  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --yes --no-wait 2>&1)
+rc=$?
+
+# Preflight against a vacuous pass: if the run never reached the record cleanup,
+# every argv assertion below would trivially "pass" on an empty log.
+if grep -q 'mstrenvironmentrecord' "$KLOG"; then
+  note "PASS run reached the MstrEnvironmentRecord cleanup"
+else
+  note "FAIL run never reached the MstrEnvironmentRecord cleanup (rc=$rc)"
+  echo "$run_out" | tail -20
+fi
+
+# 1. The delete addresses the record by its real name.
+if grep -qE "delete mstrenvironmentrecord ${CR}( |$)" "$KLOG"; then
+  note "PASS deletes mstrenvironmentrecord by its real name ($CR)"
+else
+  note "FAIL never issued 'delete mstrenvironmentrecord $CR'"
+fi
+
+# 2. It never addresses the record by the namespace.
+if grep -qE "(get|delete) mstrenvironmentrecord ${NS}( |$)" "$KLOG"; then
+  note "FAIL still addresses mstrenvironmentrecord by the namespace ($NS)"
+else
+  note "PASS never addresses mstrenvironmentrecord by the namespace"
+fi
+
+# 3. The post-cleanup guard checks the same real name — a guard that looks up the
+#    wrong name reports "cleared" for a record that is still there.
+if grep -qE "get mstrenvironmentrecord ${CR}( |$)" "$KLOG"; then
+  note "PASS verifies the record is gone under its real name"
+else
+  note "FAIL post-cleanup verification does not look up $CR"
+fi
+
+# 4. The run completed: with the record genuinely cleared, nothing should die.
+if [[ $rc -eq 0 ]]; then
+  note "PASS destructive run exits 0 once the record is cleared"
+else
+  note "FAIL destructive run exited $rc"
+  echo "$run_out" | tail -20
+fi
+
+rm -rf "$TMP"
+echo
+echo "summary: $pass passed, $fail failed"
+exit $fail
```
