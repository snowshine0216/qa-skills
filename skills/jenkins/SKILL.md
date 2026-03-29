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
jenkins.mjs --ci <label> jobs [--pattern <glob>]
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

## Notes

- API responses are output as JSON.
- For parameterized builds, use `--params` with a JSON string.
- See `docs/entrypoints.md` for runtime entrypoint reference.
