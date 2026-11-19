---
name: jenkins
description: Interact with named Jenkins CI instances via REST API — supports multiple instances (android_ci, web_dossier_ci) via --ci flag
command: bash skills/jenkins/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-jenkins" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-jenkins" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Jenkins

Interact with one or more Jenkins CI/CD instances through REST API.

**job-owned** vs **pipeline-owned** — required before adding or editing a Jenkinsfile, job parameters, Email, Owner, Team, ConfigFile, ExtraArgs, or Declarative `parameters {}` / `options {}` / `triggers {}`: [references/jenkinsfile-vs-job-config.md](references/jenkinsfile-vs-job-config.md). Do not remove a name from a shared Jenkinsfile until every matching job's tracker is updated.

## Multi-CI Configuration

Each instance is identified by a short label. Set env vars with the label as prefix:

```bash
JENKINS_ANDROID_CI_URL=http://ci-master.example.com:8011
JENKINS_ANDROID_CI_USER=your_user
JENKINS_ANDROID_CI_TOKEN=your_api_token

JENKINS_WEB_DOSSIER_CI_URL=http://ci2.example.com:8080
JENKINS_WEB_DOSSIER_CI_USER=your_user
JENKINS_WEB_DOSSIER_CI_TOKEN=your_api_token

JENKINS_DEFAULT_CI=android_ci   # used when --ci is omitted
```

## Known Agents (web_dossier_ci)

The controller `tec-l-1081462.labs.microstrategy.com:8080` (= host `10.23.39.146`, container
`jenkins4`) runs **inbound (webSocket) agents**. Full fleet inventory, per-host SSH/VNC access,
launch scripts, and the Java-21 reconnect procedure live in
[`docs/jenkins4-upgrade/agent-reconnect-runbook.md`](docs/jenkins4-upgrade/agent-reconnect-runbook.md).

SSH credentials are in `.env` (gitignored) — Linux agents use `JENKINS_AGENT_SSH_USER`/`JENKINS_AGENT_SSH_PWD`, macOS agents use `JENKINS_MAC_AGENT_SSH_USER`/`JENKINS_MAC_AGENT_SSH_PWD`. Never hardcode them here.

Quick reference (Linux agents):

| Node name | Host | Launch script |
|---|---|---|
| web_node10.23.36.175 | 10.23.36.175 | `~/jenkins/connect.sh` |
| web_node10.23.34.106 | 10.23.34.106 | `~/jenkins/connect.sh` |
| web_node/envnode/apinode 10.23.32.139 | 10.23.32.139 | `~/jenkins,~/env,~/api/connect.sh` |
| grid_node, migration_node | 10.23.38.110 | `~/jenkins,~/migration/connect-jdk21.sh` |

Linux web nodes also run `~/jenkins/bin/workspace-gc.sh` at 04:15 (cron) so leftover workspaces cannot fill the disk again. Recovery procedure: `docs/jenkins4-upgrade/agent-reconnect-runbook.md` Blocker 4.

macOS agents (`CI_BXU*`, `multijob_ci_bxu`) on `10.197.34.151`: ssh as `JENKINS_MAC_AGENT_SSH_*` (see `.env`).

**Agents require Java ≥ controller's Java (JDK21).** On a `class file version 65.0`
`UnsupportedClassVersionError`, install Temurin 21 + refresh `agent.jar` + relaunch with
[`docs/jenkins4-upgrade/relaunch-agent.sh`](docs/jenkins4-upgrade/relaunch-agent.sh).

Master-side ops: use Script Console via `jenkins.mjs … groovy` (anonymous API is blocked now
that security is enforced; the `.env` admin token is required). Host SSH (`admin`) needs `sudo`
for `docker`.

## Usage

```bash
node skills/jenkins/scripts/jenkins.mjs --ci android_ci jobs
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci build --job "LibraryWeb_CustomApp_Pipeline"
```

Or via the shell wrapper (handles NVM):
```bash
bash skills/jenkins/scripts/run.sh --ci android_ci jobs
```

## Commands

### List jobs

```bash
jenkins.mjs --ci <label> jobs [--pattern <glob>] [--view <viewName>] [--fail-on-failures]
```

`--view` scopes the job list to a named Jenkins view (e.g., `SNOW_JOBS`).
`--view` and `--pattern` can be combined — `--pattern` filters within the view's job list.
Pass the raw view name as shown in the Jenkins UI, not URL-encoded (`SNOW JOBS` not `SNOW%20JOBS`).

The output includes a `summary` field: `{ failing, passing, building, disabled, never_run }`.
Flat views only — nested folder views are not recursed.

`--fail-on-failures` exits with code 3 when `summary.failing > 0`. Useful for CI pipelines:
```bash
bash skills/jenkins/scripts/run.sh --ci android_ci jobs --view SNOW_JOBS --fail-on-failures || alert
```

### View snapshot (read-only)

```bash
jenkins.mjs --ci <label> view-snapshot --view <viewName>
```

One GET of the view's `api/json` that returns, per job, `lastBuild` (with `building`) and
`lastCompletedBuild`, so a caller can tell a running build from the last finished one.
Output: `{ view, jobs: [{ name, url, color, buildable, lastBuild, lastCompletedBuild }] }`;
`lastBuild` is `{ number, url, result, timestamp, building }` and `lastCompletedBuild` is
`{ number, url, result, timestamp }`, each `null` when the job has none. Timestamps are epoch ms.
`--view` is required (missing = usage, exit 1); an unknown view exits 10. Pass the raw view name.

### Trigger build

```bash
jenkins.mjs --ci <label> build --job "my-job"
jenkins.mjs --ci <label> build --job "my-job" --params '{"BRANCH":"main","ENV":"dev"}'
```

A successful `build` JSON includes `queueUrl` from this POST's `Location` header
(this queue item). `queueItem` may still be the global `queue.items[0]` leftover
and is not identity. Missing `Location` yields `"queueUrl": null` — do not treat
`queueItem` as a fallback.

### Job config

```bash
jenkins.mjs --ci <label> job --job "my-job"
```

GETs `/job/{name}/api/json` and prints `name`, `url`, `_class`, `leaf`,
`scriptPath`, and a `parameters` map of name → default value (missing default is
`""`). When JSON omits `definition.scriptPath`, `job --job` fills it from the
first `<scriptPath>` in `config.xml`. `leaf` is true only for a Pipeline
`WorkflowJob`, not a MultiJob or folder. Requires `--job`. Job 404 uses the same
`request()` failure as other verbs (exit 10, `{ok:false,...}` on stderr).

### Queue item

```bash
jenkins.mjs --ci <label> queue-item --url <queueUrl>
```

GETs the queue item (appends `/api/json` when missing) and polls until
`executable.number` is present or the item is gone (HTTP 404). Poll interval is
`JENKINS_POLL_MS` (default 2000). There is no production cap on a still-queued
item. Requires `--url`. A 404 prints `{ok:false, gone:true, executable:null}`
and exits 0.

### Check build status

```bash
jenkins.mjs --ci <label> status --job "my-job"
jenkins.mjs --ci <label> status --job "my-job" --build 123
jenkins.mjs --ci <label> status --job "my-job" --last
```

### View console output

```bash
jenkins.mjs --ci <label> console --job "my-job" --build 123
jenkins.mjs --ci <label> console --job "my-job" --last --tail 50
```

### Stop build

```bash
jenkins.mjs --ci <label> stop --job "my-job" --build 123
```

### View queue

```bash
jenkins.mjs --ci <label> queue
```

### View nodes

```bash
jenkins.mjs --ci <label> nodes
```

### List/download artifacts

```bash
jenkins.mjs --ci <label> artifacts --job "my-job" --last
jenkins.mjs --ci <label> artifacts --job "my-job" --build 123 --pattern "*.png"
jenkins.mjs --ci <label> artifacts --job "my-job" --last --download /tmp/artifacts
```

Lists build artifacts. `--pattern` filters by filename glob. `--download <dir>` saves matching artifacts to disk. Filenames are sanitized to prevent path traversal. Partial download failures are reported (not fatal).

### Analyze failures (vision pipeline)

```bash
bash skills/jenkins/scripts/run.sh analyze --ci <label> --view SNOW_JOBS
bash skills/jenkins/scripts/run.sh analyze --ci <label> --job "specific-job" --last --threshold 0.7
```

Runs the full analysis pipeline:
1. Fetches failing jobs (or a specific job's build)
2. Downloads console output and artifacts
3. Pairs baseline/actual screenshot artifacts
4. Analyzes each pair via LLM vision (batches of 5)
5. Generates a structured markdown report in `output/jenkins/<run-key>/`
6. Sends Feishu notification if `FEISHU_APP_ID`, `FEISHU_APP_SECRET`, and `FEISHU_CHAT_ID` are configured

Classifications: `real_regression`, `environment_flake`, `false_alarm`, `needs_human_review`.

Report structure: Overview (counts, root cause summary) → Needs Human Review → Real Regressions → Environment/False Alarm details. All sections include Jenkins URLs.

Image analysis uses manifest-based spawn via the `image-comparison-reviewer` agent: the script emits a manifest and the calling agent dispatches it.

## Execution Rules (for Claude)

**All HTTP calls to Jenkins must go through `jenkins.mjs`** — not curl, wget, Python
requests, httpie, or any inline script. The Jenkins server may require proxy or TLS
settings that only Node's fetch stack provides. Bypassing jenkins.mjs with any external
HTTP client will hang silently or fail on auth.

**Never use heredoc (`<<'EOF'`) for inline scripts.** If a temp script is needed,
write it to a file with the Write tool, then execute it as a separate command.

**To query a specific Jenkins view and count failing jobs:**
```bash
bash skills/jenkins/scripts/run.sh --ci <label> jobs --view SNOW_JOBS
```
The output includes `summary.failing` directly — no JSON parsing needed.

## Analyze Failed Jobs

Analyzes all failing jobs in a Jenkins view: fetches console logs and image comparison
artifacts, applies configurable rubrics to auto-classify false alarms, then assembles
a report with optional Feishu + Teams notifications.

### Run

```bash
bash skills/jenkins/scripts/analyze-view.sh --ci <label> [--view <viewName>] [--rubrics '<json>']
```

**Examples:**
```bash
# Analyze all failing jobs in SNOW_JOBS view
bash skills/jenkins/scripts/analyze-view.sh --ci android_ci --view SNOW_JOBS

# Custom pixel threshold
bash skills/jenkins/scripts/analyze-view.sh --ci android_ci --view SNOW_JOBS \
  --rubrics '{"imageComparison":{"maxDiffPixels":50,"maxDriftPercent":1.0,"pixelCountPatterns":[]}}'

# Use orchestrator bridge (agent session)
bash skills/jenkins/scripts/analyze-view.sh --ci android_ci --view SNOW_JOBS

```

### Notifications

Set `FEISHU_CHAT_ID` and/or `TEAMS_WEBHOOK_URL` in `.env` for automatic notifications.

### Output

Results are written to `output/jenkins/<view>/<YYYY-MM-DD-HHMMSS>/`:
- Per-job `analysis.json` — console failures, image comparison results, downloaded images
- Per-job `verdict.json` — LLM classification result
- `report.json` — aggregated summary with `realFailures`, `falseAlarms`, `unknowns`

### SPAWN_ORCHESTRATOR Mode (parallel Agent sub-agents)

The script emits two special lines and exits:

```
SPAWN_ORCHESTRATOR: /path/to/spawn_manifest.json
SPAWN_RESUME_CMD: node .../generate-report.mjs /path/to/runDir --view ... --ci ...
```

**When you see `SPAWN_ORCHESTRATOR:` in the output, follow these steps exactly:**

1. Read the manifest file at the path shown after `SPAWN_ORCHESTRATOR:`.

2. Spawn parallel sub-agents via the Agent tool — **all in one message, one agent per
   entry in `manifest.requests`**. Each sub-agent receives:
   - The `task` string from `manifest.requests[N].dispatch.args.task`
   - The `output_file` path from `manifest.requests[N].dispatch.args.output_file`

3. Each sub-agent must:
   a. Read the task prompt carefully.
   b. If the prompt says `needsVisualInspection: true`, also use the Read tool to view
      the image files listed in the task (multimodal visual inspection of PNG diffs).
   c. Write a verdict JSON file to `output_file`:
      ```json
      {"verdict":"false_alarm|real_failure|unknown","reason":"one sentence explanation"}
      ```

4. After **all** sub-agents complete, run the `SPAWN_RESUME_CMD` shown in the output.

### Rubrics

Default rubric (pixel-drift threshold):
```json
{
  "imageComparison": {
    "maxDiffPixels": 100,
    "maxDriftPercent": 1.0,
    "falseAlarmKeywords": ["anti-aliasing", "sub-pixel", "rendering difference"]
  }
}
```

Verdict logic:
- `false_alarm` — pixel count < `maxDiffPixels`, or a `falseAlarmKeyword` matched
- `real_failure` — pixel count >= `maxDiffPixels`, or general console failures present
- `unknown` — could not determine pixel count AND no keyword matched (needs human review)
- `unknown` — ZERO failures detected in a red build (unrecognized failure mode)

## Notes

- `--view` lists jobs in a named view (flat views only; nested folder views are not recursed).
- API responses are output as JSON. The `jobs` command includes a `summary` field:
  `{ failing, passing, building, disabled, never_run }`.
- For parameterized builds, use `--params` with a JSON string.
- See `docs/entrypoints.md` for runtime entrypoint reference.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "jenkins" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
