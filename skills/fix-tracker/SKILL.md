---
name: fix-tracker
disable-model-invocation: true
description: Tracks a code fix as it propagates through the mstr-modules → react-report-editor → web-dossier build chain and serves an auto-refreshing board of every tracked fix's progress (version trail + terminal war/image versions). Collection (cron sweep) is decoupled from viewing (thin server). Verbs sweep/serve/add/remove/list/resolve.
version: 0.1.0
command: bash skills/fix-tracker/scripts/run.sh
---

# fix-tracker

Follows a **tracked fix** (one root PR + its single version-propagation chain) to its
terminal war + image build. Glossary in [`CONTEXT.md`](../../CONTEXT.md) → *fix-tracker*;
decision in [ADR 0011](../../docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md).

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

## Terminal (ADR 0011)

war + image versions come from **Jenkins build env across two correlated jobs** on
`mstr_internal` (`jenkins.internal.microstrategy.com`), never from artifacts. Built ✓ only
when both the war job (`APPLICATION_VERSION`, fallback `BUILD_TAG`) and the x86 image job
(docker tag) whose `changeSet` contains the web-dossier merge commit report `SUCCESS`.

Jenkins keeps only ~30 recent builds per job, so the build that first carried a fix is often
already discarded when a sweep runs. When war changeSet-correlation misses, `resolveTerminal`
falls back to **git ancestry** — the earliest surviving build whose `lastBuiltRevision`
descends from the merge commit (`gh compare … behind_by == 0`), marked
`warCorrelation: 'ancestry'`. The image job checks out `container-web-dossier` (no web-dossier
revision to ancestry-test), so the image is bridged **version→version**: the earliest surviving
image whose `APPLICATION_VERSION` equals a fix-containing surviving war build
(`imageCorrelation: 'ancestry'`). `commitContains` retries transient compare 404s (secondary
rate limiting) so the ancestry scan doesn't false-negative. `stickyTerminal` keeps an
already-seen war/image from regressing to `null` on a later sweep. See
[ADR 0011 → Correction 2026-07-02](../../docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md).

## Open items (§13)

Live capture against `mstr_internal` (Task 12, see
`scripts/test/fixtures/CAPTURE-NOTES.md`) confirmed the real field locations differ from
the original placeholder shape: `APPLICATION_VERSION` and the docker tag
(`METRICS_DOCKER[0].DOCKER_BUILD_TAG`) both live in the build's `actions[].parameters[]`
(no EnvInject `injectedEnvVars` sub-API on these jobs — it 404s). Both parsers in
`discovery.mjs` read the real shape first and keep the legacy `envMap`/`displayName`
shapes as a documented fallback. `WINDOW_DEFAULT = 60` was confirmed generous against
observed build-batching (~1-9 commits/build) and left unchanged.

The first live run (BCIN-8897) wired and corrected the terminal reader — see
[ADR 0011 → *Correction*](../../docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md):
the shared `jenkins.mjs` CLI now supports the `--tree` passthrough (was silently dropped,
so no builds were ever fetched); the **image** build is correlated by `APPLICATION_VERSION`
equality-match against the war version (its `changeSet` tracks `artifacts_info`, not
web-dossier, so commit-correlation is impossible); and `parseDockerTag` tolerates the
ANSI-escape residue in the live `METRICS_DOCKER` value.

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-tracker" "success" 2>/dev/null || true
```

Replace `success` with `error` on failure, `unknown` if unsure. Fire-and-forget, opt-in, never blocks.
