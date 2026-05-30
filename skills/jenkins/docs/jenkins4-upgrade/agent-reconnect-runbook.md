# Runbook — Reconnect jenkins4 agents + fix the plugin cascade (post-JDK21 upgrade)

**Context:** After the `jenkins4` controller was moved to Jenkins 2.566 / JDK21 (see `jenkins4-upgrade-SOP.md`), the two known blockers were resolved on **2026-05-30** without rollback. This is the executed fix-forward procedure.

Controller = `web_dossier_ci` in `.env` = `http://tec-l-1081462.labs.microstrategy.com:8080/` = host `10.23.39.146` / container `jenkins4`. The admin API token is in `.env` (`JENKINS_WEB_DOSSIER_CI_TOKEN`); all controller ops go through `skills/jenkins/scripts/jenkins.mjs … groovy` (Script Console).

> **Credentials live in `.env` only (gitignored) — never hardcode them in this repo.**
> Controller host SSH: `JENKINS_SERVER_USER` / `JENKINS_SERVER_PWD` (+ `JENKINS_SERVER_IP`).
> Linux agent SSH: `JENKINS_AGENT_SSH_USER` / `JENKINS_AGENT_SSH_PWD`.
> macOS agent SSH: `JENKINS_MAC_AGENT_SSH_USER` / `JENKINS_MAC_AGENT_SSH_PWD`.
> Source `.env` (e.g. `set -a; . ./.env; set +a`) before running the commands below.

---

## Blocker 2 — 24 failed plugins (root cause: ONE dependency)

The whole cascade traced to a single unmet constraint:

```
cloudbees-folder 6.1100 → requires credentials ≥ 1447   (installed was 1413)
```

`cloudbees-folder` failed → branch-api → workflow-multibranch → blueocean* / job-dsl / pipeline-* / coverage / forensics / pipeline-maven all failed (24 total). None were genuinely deprecated — all were dependency-blocked.

**Fix:** deploy `credentials` (Update Center had 1502; `getNeededDependencies()` was empty → no other plugin needed) apply-on-restart, then restart the container:

```bash
# 1. deploy via Script Console (deploy(false) = stage, load on restart)
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci groovy --script \
  'def p=jenkins.model.Jenkins.instance.updateCenter.getPlugin("credentials"); p.deploy(false).get(); println "staged "+p.version'
# 2. restart the container (host SSH creds from .env; docker needs sudo)
ssh "$JENKINS_SERVER_USER@$JENKINS_SERVER_IP" 'echo "$JENKINS_SERVER_PWD" | sudo -S docker restart -t 60 jenkins4'
# 3. verify: failedPlugins == 0
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci groovy --script \
  'println "failed="+jenkins.model.Jenkins.instance.pluginManager.failedPlugins.size()'
```

> Do **not** "update all plugins" — the targeted single-plugin update is the minimal, low-risk fix. The verified backup at `/usr/local/jenkins_home_backup_2026-05-30` remains the rollback path if a restart goes wrong.

---

## Blocker 1 — agents down (`UnsupportedClassVersionError 65.0`)

A JDK21 controller ships a Java-21 `agent.jar` (class file v65). Agents running older Java (17/11) can't load it → reconnect storm → 0 online. **Fix = Java 21 on each agent + refresh `agent.jar` + relaunch.**

Reusable script: [`relaunch-agent.sh`](relaunch-agent.sh) — auto-detects OS/arch, installs **Temurin 21** to `~/jdk21` (idempotent), refreshes `agent.jar`, writes a `connect-jdk21.sh`, kills the old proc, relaunches via `nohup` + `-webSocket`. Each arg is `NAME|SECRET|AGENTDIR|WORKDIR`.

Get authoritative inbound secrets from the controller (don't trust on-disk `connect.sh` — some are stale):
```bash
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci groovy --script \
  '["grid_node","CI_BXU1"].each{n->println n+"\t"+jenkins.model.Jenkins.instance.getComputer(n)?.getJnlpMac()}'
```

Then per host, e.g.:
```bash
scp relaunch-agent.sh "$JENKINS_AGENT_SSH_USER@<host>":/tmp/
ssh "$JENKINS_AGENT_SSH_USER@<host>" 'bash /tmp/relaunch-agent.sh "grid_node|<secret>|/home/admin/jenkins|/home/admin/jenkins"'
```

---

## Agent fleet inventory (web_dossier_ci) — as fixed 2026-05-30

| Node | Host | OS/arch | Access | Launch | Status after fix |
|------|------|---------|--------|--------|------------------|
| web_node10.23.36.175 | 10.23.36.175 (tec-l-1315660) | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/jenkins/connect.sh` | 🟢 online |
| web_node10.23.34.106 | 10.23.34.106 (tec-l-1357144) | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/jenkins/connect.sh` | 🟢 online |
| web_node10.23.32.139 | 10.23.32.139 (tec-l-1226960) | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/jenkins/connect.sh` | 🟢 online |
| envnode10.23.32.139 | 10.23.32.139 | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/env/connect.sh` | 🟢 online |
| apinode10.23.32.139 | 10.23.32.139 | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/api/connect.sh` | 🟢 online |
| grid_node | 10.23.38.110 (tec-l-1357143) | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/jenkins/connect-jdk21.sh` | 🟢 online |
| migration_node | 10.23.38.110 | Linux x64 | ssh (JENKINS_AGENT_SSH_*) | `~/migration/connect-jdk21.sh` | 🟢 online |
| CI_BXU1 | 10.197.34.151 (HANM14765-T2) | macOS arm64 | ssh (JENKINS_MAC_AGENT_SSH_*) | `~/Desktop/Jason/jenkins/CI_BXU1/connect-jdk21.sh` | 🟢 online |
| CI_BXU2 | 10.197.34.151 | macOS arm64 | ssh (JENKINS_MAC_AGENT_SSH_*) | `…/CI_BXU2/connect-jdk21.sh` | 🟢 online |
| multijob_ci_bxu | 10.197.34.151 | macOS arm64 | ssh (JENKINS_MAC_AGENT_SSH_*) | `…/multijob_node/connect-jdk21.sh` | 🟢 online |
| CI_BXU_teamsApp | 10.197.34.151 | macOS arm64 | ssh (JENKINS_MAC_AGENT_SSH_*) | `~/Desktop/Teams/TeamsApp/connect-jdk21.sh` (workDir `~/jenkins`) | 🟢 online |
| CI_XUECHAO / ws-xuechao | 10.197.34.116 | macOS | (already on Java 21) | — | 🟢 online |
| webstation10.23.35.80 | 10.23.35.80 | Linux | — | — | 🟢 online |
| **CI_MINGYU_teamsApp** | **10.197.34.168** | macOS | **VNC only (ssh :22 refused)** | needs owner / VNC | 🔴 offline |
| **CI_MINGYU_TeamsWeb** | 10.197.34.168 (assumed) | macOS | **VNC only (ssh :22 refused)** | needs owner / VNC | 🔴 offline |
| **viz_win2** | 10.23.32.28 | **Windows** | — | out of scope | 🔴 offline |

Result: **4 → 15 online** (87 executors). Remaining 3 = 2 SSH-disabled Macs (10.197.34.168) + 1 Windows node.

### Gotchas learned
- **`10.23.38.110` has stale `connect.sh`** in `jenkins/env/api` that reference the `.139` node names (copied from that box). Use authoritative secrets + the new `connect-jdk21.sh`; don't run those stale scripts.
- **Two hosts run a second, unrelated agent** pointed at a *different* controller — `10.23.36.175` (`rhel9_vra_slave1` → `jenkins.internal…`) and `10.197.34.151` (`CI_BXU` → `:8088`, `CI_BXU3` → `ci-master:8011`). Match `pkill` on `-name <node>` so you never touch those.
- **Inbound secrets are preserved** across the controller upgrade (bind-mounted `secret.key`), so existing `-secret` values keep working — no need to re-issue credentials.
- Launch is `nohup` (survives logout, **not** reboot) — same as the pre-existing setup. `connect-jdk21.sh` is left in each agent dir for easy restart.
- `10.197.34.168` SSH is refused; CI_MINGYU agents need Remote Login enabled by the owner, or a VNC session, to fix.
