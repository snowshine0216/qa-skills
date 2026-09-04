---
name: fix-tracker
disable-model-invocation: true
description: Tracks configured source, package, and artifact-manifest fixes to every retained containing terminal build/image and serves an auto-refreshing evidence board. Collection is decoupled from viewing. Verbs sweep/serve/add/remove/list/resolve.
version: 0.1.0
command: bash skills/fix-tracker/scripts/run.sh
---

# fix-tracker

Follows a **tracked fix** to route-declared terminal targets. Supported roots are web-dossier,
react-report-editor, server, and MojoJS on the release lines in `config/topology.json`.

## Verbs

| Verb | Purpose |
|---|---|
| `sweep` | One collection pass: refresh incomplete hops, correlate terminal builds, promote Queued, archive Built, write `output/fix-tracker/snapshot.json`. Run by launchd cron. |
| `serve` | Thin viewer — `GET /`, `/api/snapshot`, `/api/fix/:key`. Port `FIX_TRACKER_PORT` (8787). |
| `add <JIRA-KEY \| PR-URL>` | Enqueue a tracked fix. A KEY parses the issue's `svc-corp-jira-reader` comments into root PRs; a PR URL is the root directly. |
| `remove <state-key>` | Drop a tracked fix (`owner__repo__number`). |
| `list` | Print the registry. |
| `resolve <state-key>` | Print one fix's resolved JSON without the server. |

## Setup

1. Add `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` + optional `FIX_TRACKER_*` to `.env` (see `.env.example`).
2. Install the sweep cron: `bash skills/fix-tracker/scripts/fixtracker-cron.sh install-cron`.
3. View the board: `bash skills/fix-tracker/scripts/run.sh serve`.

## Containment (ADR 0011)

Each route declares required targets. A source build is containing when its checkout descends
from the tracked commit. An image is containing when its container checkout's
`artifacts_info.json` records the configured embedded artifact; image tags and embedded WAR
versions are separate facts. The board shows all retained matches plus historical matches seen
by earlier sweeps. Built means every required target has a successful containing match.

MojoJS is an artifact-manifest route: MojoJS build → web-dossier manifest → BIWeb manifest →
MojoJS commit, then a containing web-dossier WAR and x86 image. Set `JFROG_TOKEN` in `.env`.

Jenkins retention limits live rows; the tracker does not reconstruct discarded rows. It records
the union of retained matches observed over time. Build metadata such as `APPLICATION_VERSION`
and docker tags is displayed, but is not used as containment equality evidence. See
[ADR 0011](../../docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md).

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-tracker" "success" 2>/dev/null || true
```

Replace `success` with `error` on failure, `unknown` if unsure. Fire-and-forget, opt-in, never blocks.
