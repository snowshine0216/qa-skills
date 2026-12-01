# Known Issues — symptom-indexed runbook

Field-hardened failure modes that a plain status snapshot or `eks-doctor` run does
not always name. Start from the symptom index, jump to the section, and follow its
**Fix** and **Do NOT** lines. All contexts assume the cluster-admin kubeconfig
context `sa-context-Cluster-CTC` in `~/.kube/config` for operator-namespace and
direct-patch actions; env-scoped `kubectl` uses the per-env kubeconfig in `EKS_DIR`.

For provisioning/data failures (Elasticsearch data corruption, library-init hangs,
FieldManagerConflict, PA warehouse migration, MSIReg corruption) see
[debug.md](debug.md). For the operator unrecoverable-cache case see
[debug.md](debug.md#operator-stuck-in-unrecoverable-cache).

## Symptom → section index

| Symptom you observe | Section |
|---|---|
| About to `rollout restart` the operator; `ImagePullBackOff` / `20.49.102.149:443 i/o timeout` cluster-wide | [Operator restart during ACR outage](#operator-restart-during-an-acr-outage) |
| Operator boot log `Couldn't start informer` 100+×, never `all event sources are healthy` | [Persistent informer race](#persistent-boot-informer-race-stop-loss) |
| `collabServer:ERROR` / collab CrashLoop — which of three causes? | [Collab CrashLoop triad](#collab-crashloopbackoff-triad) |
| Env "worked yesterday, broke today" around ~22:33; collab heap patch gone / repository `lc_messages` FATAL | [Nightly ~22:33 revert traps](#nightly-2233-revert-traps) |
| Post-upgrade login "Database error connection" OUTAGE that clears on its own | [Repository PG-on-NFS startup race](#repository-pg-on-nfs-startup-race) |
| iserver OUTAGE, `<state>starting</state>`, 0-byte DSSErrors, thread in `D`/`nfs_wait` | [iserver node-local NFS wedge](#iserver-outage-from-a-node-local-wedged-nfs-mount) |
| iserver restart kill-loops at 30 min, MSTRSvr stuck `starting`, RSS flat | [iserver-restart NFS metadata-migration kill-loop](#iserver-restart-nfs-metadata-migration-kill-loop) |
| `duplicate key ... pk_jrninfo` on `DSSMDJRNINFO` during Distribution | [pk_jrninfo duplicate-key](#pk_jrninfo-duplicate-key-during-distribution) |
| Upgrade stuck `PRE_CHECK`/`VALIDATING`; workloads on `cgr-m2021` images, spec targets non-cgr | [cgr upgrade deadlock](#cgr-chainguard-upgrade-deadlock) |
| `bootstrap-coordinator-config` CrashLoop `Missing 'cloud-provider' key in byob-secret` | [byob coordinator secret bug](#universal-semantic-byob-coordinator-secret-bug) |
| `cloudConnector:ERROR` CrashLoop `Invalid signature file digest for Manifest` | [cloud-connector .00039 corrupt jar](#cloud-connector-0039-corrupt-jar) |
| Upgrade request 409 `not in real time monitoring` + `env-resume` rejected | [Upgrade-in-progress 409](#upgrade-in-progress-409--rejected-resume) |
| Build 0202/0217 wedges `OPERATOR_ERROR`; `requests ... must be ≤ limit` | [0202/0217 requests-over-limits wedge](#02020217-upgrade-requests-over-limits-wedge) |
| `universalSemantic:STOPPED` while the active coordinator is `2/2 Running` | [universalSemantic orphan rollup](#universalsemanticstopped--orphan-coordinator-rollup) |
| Library login "keeps loading" (identityToken pending) while env RUNNING | [PA ETL I/O-starves metadata DB](#library-login-hangs--pa-etl-io-starves-the-metadata-db) |
| Webhook blocks a spec patch during OUTAGE; two-step status→spec loses the race | [Webhook admission race](#webhook-admission-race-when-forcing-status) |
| Upgrade frozen, gen gap, NO `can not be recovered` events, services CrashLooping | [Wedged operator pod](#wedged-operator-pod-vs-service-blocks-finalization) |
| `.status.errorMessage` lists **every** service `NOT_FOUND`, env `OUTAGE`, all pods Running | [microstrategyVersion ahead of the operator](#microstrategyversion-ahead-of-the-operators-shipped-charts-and-tags) |
| `UPGRADE`/`FAILED` `cannot re-use a name that is still in use`, env stays RUNNING on the old version, no orphan helm lock | [Operator took the install branch](#cannot-re-use-a-name-that-is-still-in-use--operator-took-the-install-branch) |
| `OPERATOR_ERROR` `helm upgrade ...-autobot2 ... autobot-26.07.tgz` `nil pointer evaluating ... existingIngressGateway.enabled` | [autobot-26.07 chart nil pointer](#autobot-2607-chart-nil-pointer--operator-2608228-ships-a-broken-chart) |
| `integrityService is CrashLoopBackOff` / `SERVICE_DISRUPTION`, often right after a version rollback | [Test Center migrator skipped upgrade DDL](debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl) |
| iserver `Init:0/6` with **0 restarts**, `references non-existent secret key: license-update-key` | [Chart-vs-out-of-band secret drift](debug.md#common-failure-chart-vs-out-of-band-secret-drift-references-non-existent-secret-key) |

---

## Operator restart during an ACR outage

**Symptom.** You are about to `rollout restart` the mstr-operator (usually to clear
the boot informer race), and the cluster is also seeing `Init:ImagePullBackOff` with
`dial tcp 20.49.102.149:443 (...eastus2.data.azurecr.io): i/o timeout`. The manifest
resolves (digest known); it is the ACR **blob/data endpoint** that times out, and it
fails cluster-wide (other envs' pulls fail on the same endpoint), not just the
operator.

**Root cause.** The fix for the informer race is a fresh, cleanly-booted leader — but
during an ACR outage no new operator pod can pull its image, so you can never get one.
The surviving leader only runs because its image was already cached on its node.

**Fix.** Hold all operator actions until ACR recovers. Sanity-check reachability first
every time: `nc -vz 20.49.102.149 443` or scan for cluster-wide `ImagePullBackOff`.
The surviving leader keeps envs RUNNING (event-driven reconcile is dead, but the timer
monitor still writes status and no env goes down). When ACR recovers, the backed-off
new pods pull and boot; verify a NEW pod logs `all event sources are healthy` AND the
lease moves to it, then bump `spec.internalRevision` (STRING) on any env still showing
a build/gen gap.

**Do NOT.**
- Do NOT restart the operator while ACR is flaky — it converts a recoverable
  single-pod wedge into a stuck-with-no-escape wedge (new pods can't pull).
- Do NOT `kubectl delete` the surviving leader pod. Its old ReplicaSet is scaled
  toward 0 and the replacement can't pull → you land at zero operator pods = full
  control-plane outage. RollingUpdate `maxUnavailable=1` is what keeps it alive; leave
  it.

---

## Persistent boot informer race (stop-loss)

**Symptom.** After a restart to clear the informer race, the fresh leader logs
`Couldn't start informer for configmaps/v1 resources` / `informer manually stopped
before starting` **repeatedly** (100+× over the first few minutes) then goes silent
with **zero** `all event sources are healthy` markers. Event-driven reconcile is dead;
the process stays alive on its timer monitor only and will not self-heal.

**Root cause.** Continuous `InformerManager.changeNamespaces` calls, driven by real
namespace add/remove churn on a busy cluster (test-suite sandbox envs creating and
tearing down across ~70 namespaces), race the initial informer start every boot. The
java-operator-sdk hits its informer-start retry cap and gives up. This is a
**persistent** race, not the stochastic one the ordinary runbook assumes.

**Fix.** Cap operator restarts at **~2 attempts**. If boot logs show `changeNamespaces`
failing continuously (100+ fails → give-up → 0 healthy markers), blind restarts and
leadership-failover roulette will not converge — a "healthy standby" is just a pod
that has not stalled yet; once it leads it stops reconciling too. Real fixes:
(a) restart into a genuinely churn-quiet window (pause the env create/teardown
automation), or (b) an operator-side change (upgrade java-operator-sdk / single
cluster-scoped informer / informer-start retry-with-backoff) — escalate to the
platform/operator team.

**Liveness check (grace-independent).** The newest `.status` `managedFields` write by
manager `fabric8-kubernetes-client` across all envs is the operator's last reconcile;
if it predates your restart, reconcile did NOT resume. `kubectl get -o json` **strips**
managedFields by default (since v1.21) — pass `--show-managed-fields` or you will see
zero writes and wrongly conclude "never reconciles". `eks-operator-watch` already uses
the flag, so its liveness verdict is trustworthy.

**Do NOT.** Do NOT `kubectl delete` the last operator pod chasing this.

---

## Collab CrashLoopBackOff triad

`collabServer:ERROR` / `*-collaboration` CrashLoop has three distinct root causes.
Tell them apart before acting.

**CR service-name warning.** The canonical `serviceConfigOverrides[].name` for
collaboration is **`collabServer`**, matching the environment status service name.
The Kubernetes Deployment and pod are still named `*-collaboration`; those are
different naming layers. The current CRD validates `name` only as a string, so an
invalid value such as `collaboration` is accepted and stored instead of rejected.
The operator's service lookup does not match that value, so its resource override
is silently omitted from the rendered Deployment. A working environment using
`name: collabServer` renders the requested 4000Mi limit, confirming the mapping.

Use this in the environment spec (replace, rather than duplicate, any
`name: collaboration` entry):

```yaml
serviceConfigOverrides:
- name: collabServer
  replicas: 1
  resources:
    limits:
      memory: 4Gi
```

This is a CRD/operator validation gap. Reject unknown names against the operator's
authoritative, release-specific service registry. A CRD enum is also viable only
when it is versioned and updated atomically with that registry; a stale cluster-wide
enum could reject a valid service introduced by a later operator release.

| Tell | Cause | Section |
|---|---|---|
| exit 143 every ~3.5 min, app log clean, sidecar + redis healthy, `NODE_OPTIONS` heap exceeds the 2 Gi container limit | Node memory-pressure / GC death-spiral | (a) below |
| app + redis healthy, sidecar log `dial tcp <istiod>:15012: connection refused` | Stale istio/Envoy sidecar | (b) below |
| ioredis `ECONNREFUSED`/`ECONNRESET` to `<rel>-redis-master:6379`, `MaxRetriesPerRequestError` | Redis stale secret projection | (c) below |

### (a) Node memory-pressure / V8 GC death-spiral

**Symptom.** Pod `2/2 Running` but many restarts, **exit 143 (SIGTERM)** roughly every
3.5 min. App log is clean (only the Node bootstrap), istio sidecar healthy, and
redis `2/2`. The istio-merged liveness probe on `:15020` →
`/collaboration/status?checkstate=true` returns HTTP 500 or times out, then kubelet
sends SIGTERM (exit 143). This is not a kernel OOM kill; that would normally be
`OOMKilled` / exit 137.

**Root cause.** The affected ReplicaSet had `NODE_OPTIONS=--max-old-space-size=2560`
but a `2097Mi` container limit. V8 old-space is only part of total process memory, so
the configured heap could not fit inside the cgroup with native/runtime overhead.
As the collab working set grew with the shared redis keyspace, the app stopped
answering its health endpoint and the liveness probe terminated it before the kernel
OOM killer fired. The CR used `name: collaboration` instead of the operator's
`collabServer` key, so the requested 4 Gi limit was silently dropped and the chart
default remained in force.

**Durable fix.** Replace the invalid CR entry in place. Resolve the actual CR name and
require exactly one bad entry before patching, so the command cannot rename the wrong
array element:

```bash
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")
IDX=$(kubectl get mstrenvironment "$CR" -n "$NS" -o json | jq -er \
  '.spec.serviceConfigOverrides | to_entries | map(select(.value.name == "collaboration")) | if length == 1 then .[0].key else error("expected exactly one collaboration override") end')
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --type=json \
  --patch "[{\"op\":\"replace\",\"path\":\"/spec/serviceConfigOverrides/$IDX/name\",\"value\":\"collabServer\"}]"
```

If the admission webhook rejects the spec patch because the environment is already
`OUTAGE` / `SERVICE_DISRUPTION`, follow [Webhook admission race when forcing
status](#webhook-admission-race-when-forcing-status) and submit the corrected full
`serviceConfigOverrides` array in that single status+spec patch.

Verify the stored key, reconcile completion, and rendered workload independently:

```bash
kubectl get mstrenvironment "$CR" -n "$NS" -o json | jq -e \
  '([.spec.serviceConfigOverrides[].name] | index("collabServer") != null) and ([.spec.serviceConfigOverrides[].name] | index("collaboration") == null)'
kubectl get mstrenvironment "$CR" -n "$NS" -o json | jq -e \
  '.metadata.generation == .status.installedGeneration'
kubectl get deploy <rel>-collaboration -n "$NS" \
  -o jsonpath='{.spec.template.spec.containers[0].resources.limits.memory}{"\n"}'
kubectl rollout status deploy/<rel>-collaboration -n "$NS" --timeout=180s
```

The rendered limit must be `4Gi` (or the equivalent `4096Mi`), and collaboration
must be Ready with a stable restart count. Re-run the same checks after the next
nightly ~22:33 Helm reconcile; that is the persistence proof that an existing direct
Deployment patch cannot provide.

**Emergency recovery while the CR fix is blocked or reconciling.** Patch the
Deployment directly (helm-owned):

```bash
kubectl -n <ns> patch deploy <rel>-collaboration --type=strategic -p \
  '{"spec":{"template":{"spec":{"containers":[{"name":"<rel>-collaboration","resources":{"limits":{"memory":"4Gi"}},"env":[{"name":"NODE_OPTIONS","value":"--max-old-space-size=2560"}]}]}}}}'
kubectl -n <ns> rollout status deploy/<rel>-collaboration --timeout=180s
kubectl -n <ns> get deploy <rel>-collaboration \
  -o jsonpath='{.spec.template.spec.containers[0].resources.limits.memory}{"\n"}'
```

Expect one startup readiness blip, then a Ready pod with a stable restart count.

**Do NOT.** Do not use `name: collaboration` and expect the CR memory override to
apply; the CRD currently accepts that invalid key without warning. Use
`name: collabServer` and verify the rendered Deployment limit. A direct Deployment
patch is helm-owned and **reverts at the nightly ~22:33 upgrade** (see [Nightly
revert traps](#nightly-2233-revert-traps)); a plain `kubectl delete pod` does NOT
fix the spiral.

### (b) Stale istio / Envoy sidecar after upgrade

**Symptom.** After an upgrade the operator marks `UPGRADE FAILED → OUTAGE` with
`... collabServer is CrashLoopBackOff`, but the collab **app log is clean** and redis
is `2/2` serving. The collab pod's AGE is far older than the other pods. The tell is
in the istio-proxy log: `dial tcp <istiod-svc>:15012: connect: connection refused` +
pilot-agent probe failures on `:15020`.

**Root cause.** The collab pod was NOT recreated during the upgrade because its image
tag was unchanged across the two builds. Everything else was replaced around it; the
survivor's stale Envoy lost its xDS stream to istiod during the control-plane churn and
never resynced, so the pilot-agent liveness probe returns 503 → kubelet SIGTERM-kills a
healthy app. Confirm istiod is fine by counting other pods at `2/2 Running`.

**Fix.** `kubectl delete pod <collab-pod>`. The Deployment recreates it with a current
injected sidecar; collab goes `2/2`, the operator re-reconciles, and the env flips
`OUTAGE → RUNNING` on its own (~1 min). Safe: collab is stateless (state in redis) and
pod-delete is not blocked by the webhook even in OUTAGE. Generalizes to any service
whose image tag was unchanged across an upgrade.

### (c) Redis stale secret projection

**Symptom.** Collab `1/2 CrashLoopBackOff` with ioredis `ECONNREFUSED`/`ECONNRESET`/
`EPIPE` to `<rel>-redis-master:6379` and `MaxRetriesPerRequestError ... Exiting`. Check
the `<rel>-redis-master-0` pod first: it crashloops with
`entrypoint.sh: ... /secrets/redis-password: No such file or directory`, restart count
in the thousands on a weeks-old pod.

**Root cause.** The redis entrypoint reads its password from a projected-secret file.
The `passwords`/`unified-password` secret was recreated (helm upgrades ~daily) while
this long-lived pod had it mounted → the projected-volume `..data` symlink went stale;
kubelet does not re-heal it for an already-running pod. Collab is just the victim.
`redis-data` is an `emptyDir` (no PVC) — pure cache, nothing to back up.

**Fix.** Restart redis first, then bounce collab:

```bash
kubectl -n <ns> delete pod <rel>-redis-master-0
kubectl -n <ns> rollout status statefulset/<rel>-redis-master --timeout=120s
kubectl -n <ns> delete pod -l app=<rel>-collaboration
```

**Second failure mode (do not stop at the secret fix).** Redis may then crashloop with
`AUTH failed: ERR max number of clients reached` — `connected_clients` ramping toward
the 10 000 default, driven by cluster-state-service stuck in a lettuce reconnect loop
leaking one idle connection per reconnect. Fix the storm at the source: restart redis
and the CSS pod together (`kubectl delete pod <rel>-redis-master-0 <css-pod>`) so CSS
builds one bounded pool against a clean redis. Then re-check all redis dependents
(collab, paconsumer, dgs, script-pom) — most self-heal on their next restart.

---

## Nightly ~22:33 revert traps

Envs on this cluster auto-upgrade nightly (~22:33; new ReplicaSets created daily). Two
"worked yesterday, broke today" traps ride that window.

- **Collab resource patch reverts.** The direct Deployment patch from
  [Collab (a)](#a-node-memory-pressure--v8-gc-death-spiral) is helm-owned, so the nightly upgrade resets
  collab to the chart default 2 Gi heap → the GC spiral recurs a few hours later.
  Keep the CR override under the canonical `collabServer` key; until the corrected
  CR is deployed and verified, re-apply the Deployment patch after the upgrade.
- **Postgres image flips RHEL → Chainguard (cgr).** The nightly can flip the
  `postgres` imageTag from the RHEL line (ships `en_US.utf8` pre-compiled) to the
  Chainguard/Wolfi line (only `C.utf8`). The metadata data dir's `postgresql.conf` was
  written at initdb with the four `lc_*` GUCs = `en_US.utf8`; on the cgr image that
  locale is gone → repository pod CrashLoop `invalid value for parameter
  "lc_messages": "en_US.utf8"` → `postgresql.conf contains errors` FATAL → env OUTAGE.

  **Interim fix (both survive nightly cgr flips):**
  1. Edit the four `lc_*` in `<pvc>/mstr-env-<id>/repository/postgresql.conf` from
     `en_US.utf8` → `C.UTF-8` (exists in both image lines; runtime GUCs, no data/index
     impact). Check first whether per-database `LC_COLLATE`/`LC_CTYPE` are also
     `en_US.utf8` (fixed at initdb, read via `pg_controldata`) — if so the cgr image
     may still fail later.
  2. Or pin `spec.imageTags.postgres` back to the last-good RHEL tag
     (`m2021-.-11.6.0700.00034`), noting the nightly re-resolves to cgr unless the
     tag-bump automation holds postgres on the non-cgr line.

  **Historical note (RESOLVED 2026-06-27).** The cgr base/Dockerfile now runs
  `localedef -i en_US -f UTF-8 en_US.UTF-8` at build time, baking the compiled
  `en_US.utf8` into the image, so rebuilt cgr postgres images no longer break. Verify a
  rebuilt image with `initdb -D /tmp/t --locale=en_US.UTF-8 -U postgres` (exit 0). Keep
  the interim fix for any env still resolving to an older cgr build.

---

## Repository PG-on-NFS startup race

**Symptom.** Shortly after an upgrade/restart, the login screen shows "Error in login /
Database error connection". iserver log: `[PostgreSQL]FATAL: the database system is
starting up` clustered in a few-minute window, then stops.

**Root cause.** The repository data dir is on NFS. On startup PG does a data-directory
fsync (`syncing data directory (fsync), elapsed ~90 s`; WAL redo is instant). iserver
comes up faster than PG and serves logins during PG's boot window. It self-heals once
PG finishes the fsync — typically ~90 s–4 min, but up to ~75 min under NFS congestion
(per-file fsync round-trips × thousands of small relation files; bandwidth is
irrelevant).

**Fix.** Confirm and wait. Read the PG server log file (PG redirects to
`/var/lib/postgresql/data/log/postgresql-<Day>.log`, not `kubectl logs`) and confirm
the `starting up` errors stopped; `pg_isready`; re-login works. To confirm it is
progressing (not wedged), sample the `syncing data directory` line twice — elapsed
advancing ~1:1 with wall-clock and `current path` changing = healthy-but-slow → wait; a
frozen elapsed/path = a true node-local wedge (see next section). Probe with plain
`psql -tAc` — this image's superuser is `mstr`, not `postgres`.

**Do NOT.** Do NOT delete the repository pod — that re-triggers the same fsync window
from scratch. Gotcha: the log file is `postgresql-%a.log` (day-of-week, reused weekly),
so a `ready to accept connections` line may be from last week — check its date against
the current boot's `starting PostgreSQL` timestamp.

---

## iserver OUTAGE from a node-local wedged NFS mount

**Symptom.** iserver OUTAGE, pod `1/2 Running` (istio up, iserver not ready), startup
probe HTTP 500, **0 restarts**, persists an hour+. MSTRSvr is alive but parked in
`<state>starting</state>`, never opens 34952. Decisive: MSTRSvr has only ~3 threads
(vs ~1000+ healthy); one is state `D` (uninterruptible) with `wchan=nfs_wait_bit_killable`;
all files under `/opt/mstr/MicroStrategy/log/` are 0 bytes; a `timeout 8 bash -c 'echo x
> <ContainerState>/.probe'` HANGS while `ls`/`stat` succeed (reads work, writes hang).

**Root cause.** One stuck NFS client mount on the node hosting iserver. Discriminate:
create a debug pod mounting the **same PVC** (RWX) pinned via nodeAffinity off the bad
node and `timeout`-test a write — write OK from another node ⇒ the wedge is node-local.

**Fix.** Get iserver off the bad node:
`kubectl cordon <bad-node>` → `kubectl delete pod <iserver-0> --grace-period=0 --force`
→ the StatefulSet reschedules to a healthy node → fresh mount → MSTRSvr spawns 1000+
threads, DSSErrors.log grows, 34952 opens → `2/2` → env RUNNING. Then
`kubectl uncordon <bad-node>`.

**Do NOT.**
- Do NOT `kubectl delete pod` without cordoning — it reschedules to the same node and
  reattaches the same stale mount (this is why a first delete "didn't work").
- Do NOT chase the red herrings: bootstrap `[ERROR] Invalid License Key.` and the
  `LicenseKey` MSIReg placeholder are benign (present on healthy envs too); repository
  PG/redis/kafka being `2/2` rules out a dependency outage. Normal delete hangs in
  `Terminating` because the hard mount won't unmount → must `--grace-period=0 --force`.

---

## iserver-restart NFS metadata-migration kill-loop

**Symptom.** Any change that rolls the iserver StatefulSet (e.g. a memory override)
restarts MSTRSvr, and on some envs it then kill-loops: pod `1/2 Running`, stdout polls
`<state>starting</state>` every 5 s, `DSSErrors.log` frozen, RSS flat (~470 MiB, never
loads projects), listening on 34952 but never flips to `running`. At 30 min the kubelet
kills MSTRSvr ("failed startup probe") and it loops.

**Root cause.** On startup MSTRSvr runs a bulk metadata-object migration, rewriting
`DSSMDOBJINFO`/`DSSMDOBJDEFN`/`DSSMDOBJBLOB` across tens of thousands of objects
(~62 K on one env). The repository Postgres is on NFS with `synchronous_commit=on`, so
every commit blocks on WAL fsync — each object write takes seconds and the migration
cannot finish inside the 30-min startup-probe window (`failureThreshold=600 × 3 s`).

**Fix.** Break the NFS WAL bottleneck for the duration of the migration. On the
repository pod (`psql -d <metadata_db>`, superuser `mstr`):

```sql
ALTER SYSTEM SET synchronous_commit = off;  SELECT pg_reload_conf();
```

The in-flight migration then finishes in minutes and MSTRSvr reaches `running` → `2/2`.
Verify with `SELECT source,setting FROM pg_settings WHERE name='synchronous_commit'` in
a **fresh** session (same-session SHOW lags the reload). **Revert after RUNNING:**
`ALTER SYSTEM RESET synchronous_commit; SELECT pg_reload_conf();` to restore durability.
Only the last sub-second of commits is at risk on a crash, and a metadata migration
re-runs incomplete work on next start — an acceptable trade to break the loop.

---

## pk_jrninfo duplicate-key during Distribution

**Symptom.** `ERROR: duplicate key value violates unique constraint "pk_jrninfo"` on
`DSSMDJRNINFO` during `INSERT` from the Distribution Service (`hDeliveryTransmission`),
in the iServer `DSSErrors.log` (not pod stdout).

**Root cause.** This is **benign** and not metadata corruption — the unique constraint
is doing its job, the original journal row is valid, and there is nothing to clean up in
the DB. It is a downstream symptom of **iServer memory exhaustion**: surrounding log
lines show `Out of memory`, Memory Contract Manager `AvailableTotal=0`, and
`System Total = 17179869184 (16.0 GB)`. Scheduled subscriptions exhaust the contract
manager → delivery fails OOM → the Distribution Service retries the same transaction →
re-inserts the already-committed journal row → collision. Typically a short burst tied
to the subscription window, then stops.

**Fix.** Remove the memory pressure — the cluster convention is iserver `memory: 32Gi`;
envs found at 16 Gi are under-provisioned. Bump via `serviceConfigOverrides` (webhook
status-override dance if the env isn't RUNNING — see
[Webhook admission race](#webhook-admission-race-when-forcing-status)). The iserver
restart also clears the stuck subscription transaction.

**Do NOT.** Do NOT chase the constraint error itself or try to clean the DB. Caveat:
the restart can trigger the
[NFS metadata-migration kill-loop](#iserver-restart-nfs-metadata-migration-kill-loop).

---

## cgr (Chainguard) upgrade deadlock

**Symptom.** Upgrade stuck: `eks-doctor` STUCK, ctrl=`PRE_CHECK`/env=`VALIDATING`,
operator status hours stale, `actionStatus=UPGRADE FAILED ... [CRASHLOOP_BACKOFF]
cloudConnector/paconsumer/repository`, `installedBuild` frozen at the old build. Live
deploys/statefulsets run install-era Chainguard `cgr-m2021` images (tell: coordinator
deploy named `...-<oldbuild>-...`) while `spec.imageTags` already pins the non-cgr RHEL
`m2021` set for the target.

**Root cause.** Several cgr images are broken (postgres `en_US.utf8`; cloud-connector
`Invalid signature file digest`; architect-service `/usr/local/bin/python3: no such
file`), so the current pods crash → the operator's **pre-check monitoring of the
current pods** fails → the operator never rolls the new images and **parks** the env
(chicken-and-egg).

**Fix.** Break the deadlock, then let the operator finish:
1. Read `spec.imageTags` (non-cgr targets). `kubectl set image` each **broken** workload
   from `cgr-m2021-...` → the non-cgr `m2021-...` tag. Do **repository first** (metadata
   DB everything depends on), verify postgres starts clean, then the rest. For the
   iserver STatefulSet, RollingUpdate won't replace a never-Ready pod → `kubectl delete
   pod` to force recreate. Patch the modeling-server cronjob too.
2. Pods now healthy but the operator is still parked. Clear stale status + restart the
   operator (cluster-admin):
   ```bash
   source skills/eks-env/scripts/resolve-ns.sh
   NS=<namespace>
   CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
   kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client \
     --type=merge --subresource status \
     --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","errorMessage":""}}'
   kubectl rollout restart deploy/mstr-operator-deployment -n mstr-operator
   ```
   The fresh operator sees `gen > installedGen`, re-runs the upgrade, and full-rolls
   **every** workload to non-cgr via helm v+1.

**Verify done.** `instBuild == spec.buildNumber`, `instGen == gen`, ctrl/env=RUNNING,
`kubectl get deploy,sts -o ... | grep -c cgr == 0`, all pods `2/2`.

---

## universal-semantic byob coordinator secret bug

**Symptom.** A new-version universal-semantic coordinator init `bootstrap-coordinator-config`
CrashLoops with `❌ Missing 'cloud-provider' key in byob-secret Secret`, blocking
RUNNING — on a non-BYOB env that has no `byob-secret` at all.

**Root cause.** The per-env configmap `<id>-universal-semantic-bootstrap-scripts` runs
`bootstrap-config.sh` under `set -e`; its `configure_byob_credentials()` does
`return 1` on a missing cloud-provider (valid values only aws/azure/gcp/stackit — no
skip value, so a stub secret can't help), and the call site is unguarded → the script
exits non-zero → init fails. A regression from the prior coordinator image, which had
no such check.

**Fix.** Patch that configmap: change the missing-cloud-provider `return 1` → `return 0`
(skip, like the adjacent not-mounted/empty branches), `kubectl apply`, and restart the
coordinator deploy. Safe to edit while the helm release is settled (`deployed`); it
persists through monitoring and reverts on the next product upgrade (which should ship a
real fix). The operator flips the env RUNNING on its next ~5-min cycle.

---

## cloud-connector .0039 corrupt jar

**Symptom.** Env upgraded to a build that pulls
`cloud-connector-server:m2021-.-11.6.0700.00039` lands in `SERVICE_DISRUPTION` with
`cloudConnector:ERROR | cloudConnector is CrashLoopBackOff`; the pod loops at JVM launch
on `java.lang.SecurityException: Invalid signature file digest for Manifest main
attributes` (`Error: A JNI error has occurred`). The upgrade itself is fine (installedGen
advances, other pods healthy).

**Root cause.** A CI build defect, not env/config/data: the `.00039` image ships a
corrupt/incomplete `cc-server.jar` (~110 KB, missing `BOOT-INF/lib`). Reproduces on the
raw image with `java -jar /opt/cc-server/cc-server.jar --help`. Packaging regressed from
the exploded Spring Boot layout of the last-good `.00023` to a malformed single fat jar.

**Fix.** Pin to a good sub-build (the Deployment uses the image entrypoint, so the
exploded `.00023` works as-is):

```bash
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
kubectl patch mstrenvironment "$CR" -n "$NS" --field-manager=fabric8-kubernetes-client \
  --type=merge --patch '{"spec":{"imageTags":{"cloud-connector-server":"m2021-.-11.6.0700.00023"}}}'
```

While cloud-connector is ERROR the env is `SERVICE_DISRUPTION`, so the webhook rejects
spec applies until RUNNING — see [Webhook admission race](#webhook-admission-race-when-forcing-status)
to override status first if needed. (Alternatively leave it down and report the build
defect.)

---

## Upgrade-in-progress 409 + rejected resume

**Symptom.** A new upgrade request fails with `admission webhook ... denied ... Illegal
state, environment is not in real time monitoring`, AND `eks-resume` /
`env-resume-monitoring=""` is rejected with `recover environment can only be performed
when the environment is Error`. Signature: `controllerState=MONITORING_UPGRADED`,
`environmentStatus=UPGRADING`, `actionStatus={UPGRADE, IN_PROGRESS}`, `errorMessage=None`,
`generation == installedGeneration`, all critical pods RUNNING, a recent `HelmUpgrade`
event.

**Root cause.** The env is **healthily mid-upgrade**, not stuck. The webhook gates spec
mutations on real-time monitoring (RUNNING/RUNNING); during an in-flight upgrade the env
is legitimately not in that state, and `env-resume-monitoring` is only valid when
`environmentStatus=Error` — an UPGRADING env has no error to recover from. You cannot
stack two upgrades.

**Fix.** Just wait for the current upgrade to finish and the env to return to
RUNNING/RUNNING, then submit the next upgrade.

**Do NOT.** Do NOT force-resume or status-patch. Distinguish from the genuine
[wedged operator](#wedged-operator-pod-vs-service-blocks-finalization) /
[unrecoverable cache](debug.md#operator-stuck-in-unrecoverable-cache) cases: those show
recurring `NoUpdate ... can not be recovered` events + a growing generation gap +
`errorMessage` set — none present here.

---

## 0202/0217 upgrade requests-over-limits wedge

**Symptom.** Upgrading to build 0202/0217 wedges in `OPERATOR_ERROR`; helm fast-fails
`cannot patch <svc> ... resources.requests Invalid value "1048Mi": must be less than or
equal to memory limit of 500Mi`. Hidden hits: **iserver** StatefulSet request jumps to
~18415Mi (limit may be 16 Gi) → `FailedCreate`, no iserver-0 pod (the missing pod isn't
counted in non-ready totals — check the sts/pod explicitly); **redis** StatefulSet
request 1048Mi vs a 512Mi override → no redis pod at all → whole redis-dependent
cascade ERROR.

**Root cause.** The 0202+ helm chart sets memory **requests** that exceed the user's
`serviceConfigOverrides` **limits** (overrides written for older builds).

**Fix.** Raise the limits above the chart requests, in one `--type=merge` patch (merge
replaces the whole array — preserve every entry; open the webhook first via a status
patch, see [Webhook admission race](#webhook-admission-race-when-forcing-status)):
`communityConnectors → 1536Mi, insightService → 2560Mi, repository → 2560Mi,
iserver → 32Gi, redis → 1536Mi`. If the operator won't re-render a StatefulSet, patch
the sts pod-template limit directly (not gated by the webhook) so the pod creates
immediately, then still land the CR-spec value for durability. After the roll, delete
any orphan old-version coordinator deployments at `ready=0/1` (see next section).

**Gotchas.** A low CR override doesn't always mean a wedge — check the sts's actual
**rendered** limit, not just the CR override (a sts rendered at the chart default is a
latent time-bomb). A duplicate `serviceConfigOverrides` entry (e.g. two
`modelingServer`) makes the operator fast-fail `Duplicate key` and blocks all reconcile
— dedup to one entry per name.

---

## universalSemantic:STOPPED — orphan coordinator rollup

**Symptom.** Env stuck `SERVICE_DISRUPTION` with `... universalSemantic:STOPPED` even
though the active `universal-semantic-coordinator-v<ver>` pod is `2/2 Running` and
`/v1/info` returns `state:ACTIVE`.

**Root cause.** The `universalSemantic` service status is `type: Multiple`, aggregating
one component per versioned coordinator Deployment. After messy/serial upgrades several
old-version coordinator deployments linger at `0/0` replicas (status `STOPPED`) beside
the one current `1/1`; the rollup goes STOPPED because the majority are STOPPED. Check
`.status.serviceStatuses[name==universalSemantic].components`. The `usl-cleanup-orphans`
CronJob is supposed to retire them but skips (`No Running+Ready USL pod found with
expected version`) while the coordinator is not yet Ready.

**Fix.** Once the active coordinator is healthy (`2/2`, Ready), trigger cleanup manually
instead of waiting:

```bash
kubectl create job -n <ns> <name>-usl-cleanup-manual-001 --from=cronjob/<name>-usl-cleanup-orphans
```

The components array collapses to the single RUNNING coordinator and `universalSemantic`
flips RUNNING on the operator's next ~5-min cycle. Note: `kubectl delete deploy` on the
`0/0` old coordinators removes the live objects but does NOT by itself fix the operator's
component list — run the cleanup job.

---

## Library login hangs — PA ETL I/O-starves the metadata DB

**Symptom.** Library login spins forever (browser `identityToken` request pending,
socket.io retries) while the env is **healthy** (RUNNING, iserver+library pods `2/2`,
memory and NFS fine — not the node-local NFS wedge, not memory exhaustion). The library
container log shows `Read timed out` / `SocketTimeoutException` on the iserver CONFIG
session.

**Root cause.** The repository Postgres hosts both the MSTR metadata DB (`mstr`) and the
Platform Analytics warehouse (`platform_analytics_wh`) on the same NFS-backed PV. The
paconsumer's hourly `ScheduledETLProcess` fires heavy aggregation SELECTs that pin on
`DataFileRead` and monopolize the mount's I/O for tens of minutes; a trivial
`select count(*) from pg_class` on `mstr` can take ~28 s (healthy < 50 ms). iserver
reads `mstr` on every login → blows past the Library read timeout → login hangs.

**Diagnose** (per-env kubeconfig; repository pod; superuser `mstr`, not `postgres`):
- latency probe: time `psql -U mstr -d mstr -tAc 'select count(*) from pg_class;'` — if
  seconds not ms, it's I/O-starved.
- offenders: `SELECT pid,datname,now()-query_start dur,wait_event,usename FROM
  pg_stat_activity WHERE state='active' AND now()-query_start>interval '2 min' ORDER BY
  dur DESC;` → look for `mstr_pa_application` on `platform_analytics_wh` stuck on
  `DataFileRead` (`pg_blocking_pids` = 0 → I/O contention, not locks).

**Fix (immediate, safe, reversible — read-only SELECTs).** Cancel the long PA queries:

```sql
SELECT pid, pg_cancel_backend(pid) FROM pg_stat_activity
WHERE datname IN ('platform_analytics_wh','poc_metadata')
  AND state='active' AND now()-query_start > interval '3 minutes';
```

`pg_cancel` (not terminate) is enough; metadata latency drops (28 s → ~200 ms) and
login recovers within a minute.

**Recurrence / durable fix.** The ETL runs hourly, so a heavy cycle can re-break it.
`kubectl scale deploy <rel>-paconsumer --replicas=0` stops this env's ETL (ask first —
disables PA data collection) but is only a **partial** fix: the repository PV often
lives on the crowded default NFS shared with neighbour envs and daily `padiagnostics`
CronJobs, which scale-to-0 can't touch, and it pins the env at `SERVICE_DISRUPTION`
(`paconsumer:STOPPED`), blocking future spec changes. The durable fix is to move the env
off the crowded NFS: `eks-migrate-nfs <alias> --to-sc <quiet-storage-class> --backup`
(see [migrate-nfs.md](migrate-nfs.md)). Quiesce the stuck PA queries with `pg_cancel`
**before** the backup so the whole-PVC read doesn't fight a saturated disk.

**Restart note.** Restarting the repository pod + iserver together is worst-case slow —
the pg restart clears shared_buffers, so every project-load metadata read hits cold NFS
(seconds each) and MSTRSvr sits in `starting` for 25–35 min (not stuck; CPU active,
restarts=0), plus a startup data-dir fsync. Do NOT re-delete the pod (resets fsync).

---

## Webhook admission race when forcing status

**Symptom.** `mstr-env-validate.v1beta1.k8s` blocks a spec mutation because
`controllerState != RUNNING` (OUTAGE / UPDATING / MONITORING_UPDATED / PENDING …), and
the documented two-step approach (status patch → spec patch) fails because the operator
reconciles the status back within milliseconds — faster than two sequential `kubectl`
commands.

**Fix.** Send spec **and** status in a **single** `--type=merge` patch (no
`--subresource`):

```bash
source skills/eks-env/scripts/resolve-ns.sh
NS=<namespace>
CR=$(resolve_cr_name "$NS")   # refuses to guess when the namespace holds 0 or >1 CRs
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --type=merge \
  --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null},"spec":{ ...your spec change... }}'
```

The webhook evaluates the submitted object (which already carries the new status
fields) rather than calling the API for live state, so the spec change commits even
though the operator overwrites the status override seconds later. Use
`--field-manager=fabric8-kubernetes-client` (matches the operator's) so no stale
`kubectl-patch` manager is left behind.

---

## Wedged operator pod vs service-blocks-finalization

**Symptom.** An upgrade *looks* stuck: `gen > installedGeneration` (gap), operator
`StatusUpdated` events stale (e.g. 30 min old), `actionStatus` not advancing — often
while some service (paconsumer / collaboration / cluster-state-service) is CrashLooping.

**Root cause.** A CrashLooping MSTR service does **NOT** block the operator's build
upgrade — the operator log shows `... has not ready pods: 0/1` immediately followed by
`Reconcile since installed generation != current generation` → `Starting action
UPGRADE` → `helm upgrade`, and the upgrade runs to completion while the service
crashloops. Service readiness only affects `environmentStatus` (RUNNING vs
SERVICE_DISRUPTION), not the rollout. So a "stuck" upgrade with a gen gap + stale status
+ **no** `can not be recovered` events is usually a **wedged operator pod**, not the sick
service.

**Fix.** Check the operator pod AGE first:

```bash
kubectl --context sa-context-Cluster-CTC get pods -n mstr-operator | grep operator-deployment
```

If it hasn't been restarted recently, restart it (after the ACR + ≤2-restart guards
above) — the fresh operator re-derives the upgrade from `gen != installedGen` and drives
it to completion (precheck → istio → delete immutable resources → `helm upgrade` →
MONITORING_UPGRADED → RUNNING). The 5–10 min before pods roll is the precheck/istio/
cleanup phase, not a stall; confirm by tailing operator logs filtered to the env id.

**Distinguish from the two neighbouring cases.**
- **paconsumer-blocks-finalization** ([debug.md](debug.md#common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen)):
  there the operator genuinely won't finalize `installedBuildNumber` while `paconsumer`
  is `ERROR` due to a failing PA **warehouse migration** — the fix is to repair the
  migration (INSERT the missing marker / stub table), not to restart the operator.
- **unrecoverable cache** ([debug.md](debug.md#operator-stuck-in-unrecoverable-cache)):
  recurring `NoUpdate ... can not be recovered` events + `errorMessage` set — a bare
  restart is not enough (clear status first, or use `eks-resume`).

---

## microstrategyVersion ahead of the operator's shipped charts and tags

**Symptom.** `.status.errorMessage` lists **every** service as `NOT_FOUND`
(`paconsumer:NOT_FOUND`, `collabServer:NOT_FOUND`, `iserver:NOT_FOUND`, …), the env flips
to `OUTAGE`, and the upgrade never finalizes — while every pod in the namespace is
`Running` and healthy. The `NOT_FOUND`-**everything** cascade is the tell. Measured on
`54nav` (`env-523sfnijw6d27c3c`) 2026-07-31 while diagnosing a failed
`11.6.0800.0158 → 0162` upgrade; confirmed on `54kcg`, `am299`, `lod74`, `yfwtn`,
`u6btx`, `pq2sm`.

**Root cause.** The operator ships **per-version assets that stop at the operator's own
version line** — the running `mstr-operator:26.08.225` image carries charts
`/home/mstr/operator/helm/microstrategy-<ver>.tgz` for 25.09 … 26.08, and its
`mstr-operator/mstr-env-config` ConfigMap carries service tags
`/etc/config/tags-cmc-<ver>.json` for 24.09 … 26.08. A CR carrying
`spec.microstrategyVersion: 26.09` breaks two independent things at once, which is why
it does not look like a version problem:

1. `helm upgrade ... microstrategy-26.09.tgz` → `Error: path "…/microstrategy-26.09.tgz"
   not found` → `actionStatus.status=FAILED`, the build never finalizes.
2. `ServiceStatusesHolder — Failed to load build for version 26.09` /
   `java.io.FileNotFoundException: /etc/config/tags-cmc-26.09.json` → the operator cannot
   map **any** service, so every one of them is reported `NOT_FOUND` and the rollup goes
   to `OUTAGE`.

On 54nav the requested build `11.6.0800.0162` had **all 42 image tags on branch
`m2608`**, and the CR's `last-applied-configuration` still said
`microstrategyVersion: 26.07` — so `26.09` was a **mislabel of an m2608 build**: the
version field was bumped past what the operator supports while the image set stayed on
26.08.

**Fix.** Put the version back on a line the operator actually ships, which keeps the
existing build pins:

```bash
source skills/eks-env/scripts/resolve-ns.sh
NS=$(resolve_ns <alias>)
export KUBECONFIG="$EKS_DIR/$NS.kubeconfig"
CR=$(resolve_cr_name "$NS")          # NOT the namespace on 45 of 76 envs

kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --type=merge \
  --patch '{"spec":{"microstrategyVersion":"26.08"}}'
```

Confirm the operator's real inventory before picking the value if you are unsure:
`kubectl --context sa-context-Cluster-CTC exec -n mstr-operator deploy/mstr-operator-deployment
-- ls /home/mstr/operator/helm`. The alternative is an admin upgrade of the operator to a
26.09-capable build.

**Prevention.** The CRD and webhook accept any version string; the breakage only shows
afterwards. Before setting a `microstrategyVersion` you have not deployed before, list the
supported versions from the ConfigMap keys (source of truth):

```bash
kubectl --context sa-context-Cluster-CTC -n mstr-operator get cm mstr-env-config -o json \
  | python3 -c 'import json,sys; print("\n".join(sorted(json.load(sys.stdin)["data"])))'
```

A pinned `spec.imageTags` block (`eks-jfrog`) does not remove the need for a valid version:
cluster-infra images (istio `pilot`/`proxyv2`, cert-manager, keda, prometheus,
`redis-cluster`, `mstr-operator`) are in `tags-cmc-<ver>.json` but not in the devops
`docker/tags` set that `eks-jfrog` pins, so they still resolve through the version.

**Do NOT.**
- Do NOT chase the individual `NOT_FOUND` services. It is a version-label problem; the
  services are fine and the list is an artifact of the tags file failing to load.
- Do NOT trust any other `eks-doctor` verdict while this one is red — every check below
  it reads the same unreadable service map and reports derived nonsense. `eks-doctor`
  therefore reports this check **first** and suppresses the Platform Analytics verdict
  when *every* service is `NOT_FOUND` (before that fix it raised a false
  `paconsumer` / PA-warehouse-migration FAIL against a pod that was `2/2 Running` with 0
  restarts — observed on u6btx and pq2sm).
- Do NOT expect the rollback to leave the env healthy. Clearing the chart/tags wedge
  frequently exposes the older
  [integrity-service migrator defect](debug.md#common-failure-integrity-service-crashloopbackoff-test-center-migrator-skipped-upgrade-ddl),
  which the cascade had been hiding.

---

## `cannot re-use a name that is still in use` — operator took the install branch

**Symptom.** `status.actionStatus` = `UPGRADE` / `FAILED` with
`Exec helm install <release>-autobot2 …/autobot-<ver>.tgz … failed: [Error: INSTALLATION
FAILED: cannot re-use a name that is still in use]`, while the env itself stays `RUNNING`
on the **old** version and never retries.

**Distinguish from the helm `pending-upgrade` lock.** This is a *different* failure with
a similar shape: here there is **no** orphan lock — every helm release in the namespace is
`deployed`/`superseded` (`helm -n <ns> list -a`). The orphan `pending-upgrade` release
secret and its `another operation in progress` message are handled in
[debug.md](debug.md#fix--fallback-clear-the-status-then-restart-the-mstr-operator-pod-cluster-admin);
deleting a secret here would be deleting nothing.

**Root cause.** During the upgrade the operator logs
`AbstractHelm - Checking helm exists for <ns>`. A healthy check returns an `Exec result:`
line in under a second. Under API-server connection starvation the check hangs ~10 s
(matching the fabric8 `timeout of 10000 ms … getting a connection to 10.96.0.1:443`),
emits **no** `Exec result:` line at all, and the operator then takes the **install**
branch for a release that already exists — which helm rejects. Corroborating evidence in
the same window: 206 of those 10 s timeouts in ~100 min of leader-pod logs, one landing on
the failing env's own resource 2 s before the wrong branch was taken. The operator's CPU
limit is only `500m` for ~77 envs, which is the plausible driver.

**Why it then sits forever.** The operator sets `installedGeneration ==
metadata.generation` even though the action FAILED, and returns to `MonitoringState`.
`ReconcileFilter` only re-fires when the generation differs, so **the upgrade is never
retried on its own**.

**Fix.** Re-trigger reconcile with a `spec.internalRevision` bump (the CRD type is
**string**, nullable):

```bash
source skills/eks-env/scripts/resolve-ns.sh
NS=$(resolve_ns <alias>)
export KUBECONFIG="$EKS_DIR/$NS.kubeconfig"
CR=$(resolve_cr_name "$NS")

kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --type=merge \
  --patch '{"spec":{"internalRevision":"2"}}'
```

`eks-update <alias> --revision N` wraps the same bump.

**Do NOT.**
- Do NOT restart the operator on the strength of one env. Check the blast radius first —
  compare `spec.microstrategyVersion` against `status.installedVersion` across every env
  (`kubectl get mstrenvironment -A -o json | …`). If ~55 envs reached the target version
  and one did not, the operator is healthy, this env was simply unlucky, and a restart is
  the wrong lever (and carries the ACR and informer-race risks above).
- Do NOT hunt for a stuck helm release to delete — there isn't one.

---

## autobot-26.07 chart nil pointer — operator 26.08.228 ships a broken chart

**Symptom.** Env goes `OPERATOR_ERROR` on a reconcile with
`Exec helm upgrade <release>-autobot2 /home/mstr/operator/helm/autobot-26.07.tgz ... failed:
UPGRADE FAILED: template: autobot/charts/ai-engine-ingestion-service/templates/deployment.yaml:
... <.Values.global.existingIngressGateway.enabled>: nil pointer evaluating interface {}.enabled`.
Only envs with `spec.autoBot.version: "26.07"` are exposed; envs with no `spec.autoBot`
block cannot hit it.

**Root cause.** A chart packaging regression in operator image `mstr-operator:26.08.228`:
`autobot-26.07.tgz` dereferences `.Values.global.existingIngressGateway.enabled`, but no
`values.yaml` in the chart defines `existingIngressGateway`, and the operator's own values
do not supply it. `autobot-26.08.tgz` adds the default
(`global.existingIngressGateway.enabled: false`) and renders. The env looks healthy until
the first reconcile after the operator rollout, so it reads as "my upgrade broke it" when
the trigger is *any* reconcile under the new operator pod.

**Fix.** Bump `spec.autoBot.version` to `"26.08"` (`tags-autobot-cmc-26.08.json` exists;
images are m2608). There is no values-level workaround: the CR has no field for arbitrary
autobot chart values.

```bash
kubectl patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client --type=merge \
  --patch '{"spec":{"autoBot":{"version":"26.08"}}}'
```

**Blast radius sweep** — which envs set autoBot at all:

```bash
for kc in "$EKS_DIR"/env-*.kubeconfig; do
  ns=$(basename "$kc" .kubeconfig)
  KUBECONFIG=$kc kubectl get mstrenvironment -n "$ns" \
    -o jsonpath='{range .items[*]}{.metadata.name}{"  autoBot="}{.spec.autoBot.version}{"\n"}{end}' 2>/dev/null
done
```

**Technique — prove what values the operator passed to helm.** Decode a stored release
(the double base64 is deliberate: helm base64-encodes the gzipped release, and k8s
base64-encodes the secret):

```bash
kubectl get secret sh.helm.release.v1.<release>.v<N> -n <ns> -o jsonpath='{.data.release}' \
  | base64 -d | base64 -d | gunzip \
  | python3 -c 'import json,sys; r=json.load(sys.stdin); print(json.dumps(r["config"],indent=1))'
```

`r["config"]` is the user-supplied values; `r["chart"]["values"]` holds the chart defaults.
