# SOP — Upgrading / Recreating the `jenkins4` Docker Server

**Scope:** Backup, recreate, and version-upgrade the Jenkins controller running in Docker on host `10.23.39.146` (`tec-l-1081462`).
**Owner:** QA / CI infra
**Last executed:** 2026-05-30 (see *Execution log* at bottom — that run surfaced two blockers; read **Prerequisites** before repeating)
**Risk:** Medium. Causes a short controller outage. Data-safe **only if** the backup + rollback steps below are followed.

---

## 1. Environment facts (verify before each run)

| Item | Value |
|------|-------|
| Host | `10.23.39.146` (`tec-l-1081462`), CentOS, VMware VM |
| Access | SSH `admin` / sudo (same password). Non-login shell needs `echo PW \| sudo -S -p "" …` and full tool paths (`/sbin/swapon`) |
| RAM / swap | 3.8 GB + 4 GB swapfile (`/swapfile`, swappiness=10) |
| Disk | `centos-root` 495 GB, ~419 GB free |
| Container | `jenkins4` |
| **Data** | **bind mount** `host:/usr/local/jenkins_home` → `container:/var/jenkins_home` (≈18 GB, 864 jobs, 17 nodes). Files owned by uid **1000** (`mstr` on host = `jenkins` in container) |
| Ports | `8080:8080` (UI), `50000:50000` (inbound agents) |
| Tooling present | `docker compose v2.10.2`, `rsync 3.1.2`, `curl` |
| Compose dir | `/opt/jenkins4/docker-compose.yml` |

> Because `jenkins_home` is a **bind mount**, recreating the container (`docker rm` + `docker run`) is **not** an image rebuild and does **not** lose data — the new container re-mounts the same host directory. Backups still required because a version upgrade **mutates `jenkins_home` in place**.

---

## 2. ⚠️ Prerequisites & critical warnings

Read these first — they are the two things that block a JDK-version jump.

1. **Agent Java must be ≥ the controller's Java.** A controller on **JDK 21** pushes Java-21 bytecode (class file v65) to agents. Agents on older Java die with
   `java.lang.UnsupportedClassVersionError: … class file version 65.0` and enter a reconnect storm (0 agents stay online).
   **→ Upgrade Java to 21 on ALL ~17 agents BEFORE moving the controller to JDK 21.** Inventory agent Java versions first.
2. **Plugins must be updated as a coherent set, via the Update Center — not one-by-one by hand.** A core jump (e.g. 2.501 → 2.566) auto-loads newer bundled plugins that require newer dependencies. Bumping a single `.hpi` manually cascades (one fix turned 1 failed plugin into 24 on 2026-05-30).
   **→ Before/after the core bump, use *Manage Jenkins → Plugins → Updates → select all → update*, then restart. Have a Jenkins admin login ready.**
3. Pick the image tag deliberately: `jenkins/jenkins:lts-jdk21` (stable) or `latest-jdk21` (newest weekly). Pin the JDK so a future `:latest` retag can't jump you to JDK 25.
4. Schedule a maintenance window; stopping the controller aborts in-flight builds.

---

## 3. Artifacts (config-as-code — keep in the repo)

### `docker-compose.yml`  → `/opt/jenkins4/docker-compose.yml`
Key settings and what each maps to:

| Setting | Purpose |
|---------|---------|
| `image: jenkins/jenkins:latest-jdk21` | JDK21 image (avoids JDK17 retirement) — see prereq #1 |
| `restart: unless-stopped` | Auto-recover after OOM-kill/crash |
| `ports 8080 / 50000` | UI + fixed inbound-agent port |
| `TZ: Asia/Shanghai` | Container OS timezone |
| `JAVA_OPTS: -Xmx1536m -Duser.timezone=Asia/Shanghai -Dfile.encoding=UTF-8 -Dhudson.model.ParametersAction.keepUndefinedParameters=false -Djenkins.model.Jenkins.slaveAgentPort=50000` | Heap cap, TZ, UTF-8, silence ParametersAction spam, pin agent port. **All values must be space-free** (the entrypoint word-splits `$JAVA_OPTS`) |
| `LANG/LC_ALL: C.UTF-8` | Reinforce UTF-8 for build output |
| `volumes: /usr/local/jenkins_home:/var/jenkins_home` | Bind mount — preserves jobs/plugins/`secret.key`/agent secrets so agents reconnect **without new credentials** |
| `logging: max-size 100m / max-file 5` | Log rotation — prevents the json.log from growing to 40 GB |

### `init.groovy.d/set-csp.groovy` → `/usr/local/jenkins_home/init.groovy.d/set-csp.groovy`
Runs on every boot; replaces the manual Script Console step:
```groovy
System.setProperty("hudson.model.DirectoryBrowserSupport.CSP", "sandbox allow-scripts allow-same-origin;")
```
The CSP value contains spaces, so it **cannot** go in `JAVA_OPTS` — `init.groovy.d` is the correct mechanism. Must be owned `1000:1000`.

---

## 4. Procedure

> Pattern used throughout (non-interactive sudo over SSH):
> `sshpass -e ssh … admin@10.23.39.146 'echo "$PW" | sudo -S -p "" <cmd>'`

### Phase 0 — Pre-flight (read-only, no impact)
- `du -sh /usr/local/jenkins_home`; confirm free disk > jenkins_home size (need ~2× for the copy).
- Confirm `rsync`, `docker compose` available; record current image id (rollback ref):
  `docker inspect jenkins4 --format '{{.Image}}'`
- Inventory: jobs count, nodes count, **agent Java versions** (prereq #1).

### Phase 1 — Pre-pull the new image (NO downtime)
```bash
docker pull jenkins/jenkins:latest-jdk21
```
If the pull fails (proxy/network), STOP here — zero impact, nothing changed.

### Phase 2 — Stop + backup + VERIFY (downtime begins)
```bash
docker stop -t 60 jenkins4
BK=/usr/local/jenkins_home_backup_$(date +%F)
rsync -aHAX --numeric-ids --stats /usr/local/jenkins_home/ "$BK"/
```
**Gate — do not proceed unless ALL pass:**
- `rsync` exit 0
- `du -sh` source ≈ backup
- `find … | wc -l` file counts match (e.g. 764,483 == 764,483)
- jobs/nodes counts match
- `secret.key`, `identity.key.enc`, `config.xml` present in backup

### Phase 3 — Deploy
```bash
docker rename jenkins4 jenkins4_old          # rollback handle
docker update --restart=no jenkins4_old      # stop it auto-starting / grabbing ports
mkdir -p /opt/jenkins4 && cp docker-compose.yml /opt/jenkins4/
mkdir -p /usr/local/jenkins_home/init.groovy.d
cp set-csp.groovy /usr/local/jenkins_home/init.groovy.d/
chown -R 1000:1000 /usr/local/jenkins_home/init.groovy.d
cd /opt/jenkins4 && docker compose up -d
```

### Phase 4 — Post-upgrade verification
Watch boot (new logs only): `docker logs -f --tail 0 jenkins4 | grep -m1 "fully up and running"`, then check:

| Check | Command | Expected |
|-------|---------|----------|
| Version + JDK | `docker exec jenkins4 sh -c 'echo $JENKINS_VERSION; java -version'` | target version, JDK 21 |
| JAVA_OPTS applied | inspect real `java` proc `/proc/<pid>/cmdline` | `-Xmx1536m -Duser.timezone… -Dfile.encoding…` present |
| Timezone | `docker exec jenkins4 date` | `CST` (+0800) |
| CSP init ran | `docker logs jenkins4 \| grep DirectoryBrowserSupport.CSP` | prints the CSP value |
| **Plugins** | `docker logs jenkins4 \| grep -iE 'Failed Loading\|failed plugins'` | **none** (else see Gotchas) |
| **Security** | `curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/scriptText` | **403** for anonymous (NOT 200) |
| **Agents** | `ss -tan \| grep :50000 \| grep -c ESTAB` and per-agent `/var/jenkins_home/logs/slaves/*/slave.log` | agents **established & online**, no `UnsupportedClassVersionError` |

---

## 5. Known issues & gotchas (learned 2026-05-30)

- **`docker inspect` `ExitCode=0` / `OOMKilled=false` are misleading** for a *running* container and a *host-level* OOM. Use `dmesg -T \| grep -i 'killed process.*java'` and the truncated container log instead.
- **`matrix-auth` failed → Jenkins silently fell back to UNSECURED** (anonymous = admin). Always run the `/scriptText → 403` security check after an upgrade. Root cause was `matrix-auth` requiring `cloudbees-folder ≥ 6.1026`.
- **Manual single-plugin bump cascades.** Updating `cloudbees-folder` to `6.1100` by hand made *it* fail (its own newer deps missing) → **24 plugins down** (pipeline/workflow/blueocean/job-dsl…). Use the Update Center to resolve the whole tree.
- **JDK21 agent break.** `UnsupportedClassVersionError … class file version 65.0` = agents on Java < 21. Reconnect storm (12,867 disconnects in 9 min). Upgrade agent Java first.
- **`docker logs --since` timezone trap.** Bare timestamps are interpreted in the host's local TZ (EDT here); append `Z` for UTC (`--since 2026-05-30T01:13:00Z`) or counts read as 0.

---

## 6. Rollback (data-safe — uses the Phase-2 backup)

> ⚠️ **2026-05-30 run: rollback is NO LONGER AVAILABLE.** The backup and the parked `jenkins4_old` container were **deleted on 2026-05-30** (operator decision) to reclaim disk. The procedure below remains valid **for future upgrades** (while the assets still exist), but the 2026-05-30 JDK21 instance can no longer be rolled back — **fix-forward is the only path** (agent Java 21 + Update-Center plugin refresh).

The new (upgraded) Jenkins mutates `jenkins_home` in place, so rolling back the version **requires restoring the backup** so the old core reads old-format data.

```bash
cd /opt/jenkins4 && docker compose down                 # remove new jenkins4 (keeps bind mount)
BK=/usr/local/jenkins_home_backup_<DATE>
rsync -aHAX --numeric-ids --delete "$BK"/ /usr/local/jenkins_home/   # revert in-place upgrade
docker rename jenkins4_old jenkins4
docker update --restart=unless-stopped jenkins4
docker start jenkins4
# verify "fully up", security 403, agents online
```
Pre-reqs that make this work (set up during Phases 2–3): verified backup at `/usr/local/jenkins_home_backup_<DATE>`, parked `jenkins4_old` (old image id recorded), old image not pruned.
Once stable, reclaim space: `docker rm jenkins4_old` and (after a few days) remove the backup dir.

---

## 7. Execution log — 2026-05-30

- Pre-pulled `jenkins/jenkins:latest-jdk21` (2.566, JDK 21.0.11, digest `sha256:d566c401…`). Old: `sha256:7418d145…` (2.501, JDK17).
- Backup `/usr/local/jenkins_home_backup_2026-05-30` **verified** (764,483 files == source, 18 G, jobs 864/864, nodes 17/17).
- Deployed; core auto-upgraded 2.501 → 2.566. All `JAVA_OPTS`, TZ=CST, CSP init, log rotation, restart policy **confirmed applied**.
- **Blocker 1:** `matrix-auth` failed → instance ran unsecured. Manual `cloudbees-folder` bump to 6.1100 restored auth **but cascaded to 24 failed plugins.**
- **Blocker 2:** all agents flapping with `UnsupportedClassVersionError (65.0)` — agents not on Java 21.
- **Outcome:** upgrade mechanically succeeds but is **not production-viable** without (a) Java 21 on all agents and (b) a coherent Update-Center plugin refresh.
- **Operational hardening that is independent of the version and should be kept regardless:** 4 GB swap + `restart=unless-stopped` + log rotation (these fixed the original OOM-kill incident).
- **2026-05-30 (later) — rollback assets deleted (operator decision):** removed the `jenkins4_old` container (freed the **40 GB** json.log) and the verified backup `/usr/local/jenkins_home_backup_2026-05-30` (**18 GB**); ~58 GB reclaimed (disk 95 G → 37 G used). The live `jenkins4` (2.566/JDK21) was left running and **remains degraded** (0 agents online / flapping, 24 plugins down). **Rollback is no longer possible for this run — fix-forward (agent Java 21 + Update-Center plugin refresh) is the only route to working CI.**
