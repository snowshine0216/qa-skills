---
name: jenkins
description: Interact with named Jenkins CI instances via REST API — supports multiple instances (android_ci, web_dossier_ci) via --ci flag
command: bash skills/jenkins/scripts/run.sh
---

# Jenkins

Interact with one or more Jenkins CI/CD instances through REST API.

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

### Trigger build

```bash
jenkins.mjs --ci <label> build --job "my-job"
jenkins.mjs --ci <label> build --job "my-job" --params '{"BRANCH":"main","ENV":"dev"}'
```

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

Requires a vision-capable LLM bridge (`api` or `copilot`). Set `SPAWN_BRIDGE=api` with `ANTHROPIC_API_KEY`, or `SPAWN_BRIDGE=copilot` with appropriate config.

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

## Notes

- `--view` lists jobs in a named view (flat views only; nested folder views are not recursed).
- API responses are output as JSON. The `jobs` command includes a `summary` field:
  `{ failing, passing, building, disabled, never_run }`.
- For parameterized builds, use `--params` with a JSON string.
- See `docs/entrypoints.md` for runtime entrypoint reference.
