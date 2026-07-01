# fix-tracker — Design

- **Date:** 2026-07-01
- **Status:** Draft — grilled against live repos/Jenkins/Jira on 2026-07-01
- **Author:** brainstorming + grill-with-docs session
- **Reference pattern:** the mstr-eks-api env-health dashboard (poller → cached
  snapshot → static auto-refreshing HTML). This skill mirrors that UX in Node,
  but **decouples collection (cron sweep) from viewing (thin server)**.
- **Glossary:** terms (`tracked fix`, `root PR`, `hop`, `version trail`,
  `terminal build`, `build correlation`, `human-gated hop`) are defined in
  [`CONTEXT.md`](../../../CONTEXT.md) → *fix-tracker*.
- **Decision record:** [ADR 0011](../../adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md)
  — terminal war/image versions come from Jenkins build env across two
  correlated jobs, not artifacts.

## 1. Goal

Track a fix as it propagates through the mstr-modules → web-dossier build
chain and serve an auto-refreshing board of every tracked fix's progress.

Worked example (BCIN-8897), traced end-to-end and verified:

1. **Root PR** — `mstr-modules/react-object-browser#457` bumps its own
   `production/package.json` `version` `3.16.72 → 3.16.73`
   (`@mstr/react-object-browser`). Human code fix.
2. **Human-gated hop** — `mstr-modules/react-report-editor#1584`
   (`"BCIN-8897; bump"`) sets `@mstr/react-object-browser ^3.16.72 → ^3.16.73`
   and publishes report-editor **`1.2607.22`** (its own `package.json`
   `version` at merge commit). Manual SE PR.
3. **Automated hop** — web-dossier commit `6be12ea0` by `svc-corp-jenkins`:
   `update react-report-editor version from 1.2607.21 to 1.2607.22` in
   `production/src/react/package.json`. **No PR** — CI automation.
4. **Terminal build** — the war + image Jenkins jobs whose git checkout
   includes `6be12ea0` produce the shippable artifacts.

**Output per fix:** the **version trail** (`react-object-browser@3.16.73 →
react-report-editor@1.2607.22`) + **war version** (`APPLICATION_VERSION`) +
**image version** (docker tag).

**Input:** a Jira key (parse root PR from bot comments) or a PR URL.

## 2. Grounded facts (verified 2026-07-01)

These drove the design; an implementer should not re-derive them from scratch.

- **npm registry / version source.** Modules publish to jfrog artifactory
  (`jfrog.internal.microstrategy.com/.../mstr-npm-ci-virtual`), but the tracker
  reads versions from **git `package.json`** (the manifest is the source of
  truth for "what this PR published/consumed"), never the registry.
- **Manifest paths are repo-specific.** object-browser & report-editor:
  `production/package.json`; web-dossier consumes react modules in
  `production/src/react/package.json`.
- **Versions are heterogeneous, opaque strings.** object-browser semver
  (`3.16.73`), report-editor calendar (`1.2607.22`). The tracker only
  **equality-matches** versions; it never parses or orders them.
- **Jira bot.** `svc-corp-jira-reader` auto-comments in a fixed format:
  `Pull request merged into <branch> by <user>: <url>` and
  `New pull request created by <user> for <branch>: <url>`. It covers
  `mstr-modules` PRs; **web-dossier is not covered** (its hop is a
  `svc-corp-jenkins` commit found by version-match).
- **Terminal is two jobs on `mstr_internal`** (`jenkins.internal.microstrategy.com`,
  a NEW `jenkins.mjs` instance, added to `.env`, auth verified — 403 → token OK):
  - war: `web-dossier-.-<release>-.-stage-1-dev` — a FreeStyleBuild, war
    uploaded to **Nexus** (`artifacts_info.json` → `outputs.temp_war.version =
    #{ENV['APPLICATION_VERSION']}` / `BUILD_TAG`). **Not** a Jenkins artifact.
  - image: `container-web-dossier-.-<release>-.-stage-1-docker` (x86 canonical;
    `-arm64`, `-cgr` are optional variants).
- **Builds batch many merges.** A single `stage-1-dev` build's `changeSet` held
  8 items (auto-version-bumps by `svc-corp-jenkins` + human pushes), so build
  number does not identify a fix — see **build correlation** (§5.4).
- **`artifacts_info.json`** in web-dossier is the build contract: `npm_info`
  auto-monitors only a few pipelines (e.g. `ai-chatbot`) — **report-editor is
  NOT auto-monitored there**; it is a plain `package.json` dependency, bumped
  by the CI auto-commit.

## 3. Non-goals (YAGNI)

- **No chat alerting** (Feishu/Teams). Notification is **in-app only**: the
  board's tab-title badge + on-page advance/stall highlights.
- **No multi-release-line fan-out in v1.** One tracked fix follows the single
  release line its web-dossier merge targets (base branch, e.g. `m2021`).
  Cherry-picks to patch branches → separate tracked-fix variants (v2).
- **No terminal beyond web-dossier.** web-dossier is the only terminal app.
- **No chains deeper than 2 upstream hops** (leaf → report-editor →
  web-dossier, or leaf → web-dossier). `react-report-editor` is the sole
  intermediate aggregator.
- **No npm-registry / Nexus API calls.** Versions from git; war/image versions
  from Jenkins.
- **No write actions.** The tracker observes only — never merges, bumps, or
  triggers builds.
- **No auth on the viewer.** Local internal tooling.

## 4. Identity & entry

- **Tracked fix = one root PR + its single chain**, keyed
  `output/fix-tracker/state/<owner>__<repo>__<number>.json`. The Jira issue is
  a **grouping label** (may yield >1 tracked fix only for truly independent
  chains). See CONTEXT.md.
- **`add <KEY>`** → parse the issue's bot comments into PR events
  `(repo, number, base_branch, action)`; group by topology; **root =
  most-upstream repo present**; the rest are pre-discovered hops. **`add
  <PR-url>`** → that PR is the root, no grouping label.
- **JQL seed** (`FIX_TRACKER_JQL`, optional): each sweep queries the JQL and
  adds new matching issues. A seeded issue with **no resolvable root PR yet**
  shows as a **Queued (awaiting PR)** entry and is re-checked every sweep;
  it promotes to a real card when the first `mstr-modules` PR-merge comment
  appears. JQL errors are advisory (logged, never crash the sweep).

## 5. Resolution (per tracked fix)

### 5.1 Chain walk

Using the committed **topology** (§7), walk root → downstream to the terminal:

1. **Published version of a node** = its own `package.json` `version` at the
   hop's merge commit (root: object-browser `3.16.73`; report-editor:
   `1.2607.22`).
2. **Downstream bump** = the change in the downstream repo whose `package.json`
   diff sets `<upstream.package>` to that exact version. It is either a
   **human PR** (Jira-bot-provided for mstr-modules) or an **automated commit**
   (web-dossier `svc-corp-jenkins`, found via the commit history of the
   downstream manifest — message `update <module> version from X to Y`, or the
   diff).
3. Repeat to the terminal (web-dossier). Completed hops (resolved merged
   change + version) are cached in the state file and never re-fetched.

Version-string exact-match is the **authority**; the Jira key (present in PR
titles) is only a search accelerator / tie-breaker.

### 5.2 Adapters (effects)

- `github.mjs` — wrap `gh`: PR view/diff, file contents at ref, commit history
  for a path (`repos/.../commits?path=&sha=`), commit diff.
- `jenkins.mjs` — wrap `skills/jenkins/scripts/jenkins.mjs --ci mstr_internal`:
  job builds with changeSet, build `injectedEnvVars`/parameters, build result.
- `jira.mjs` — wrap `jira-cli` `issue view <KEY> --comments N --plain`; parse
  the `svc-corp-jira-reader` lines.

### 5.3 Terminal (war + image)

For the fix's release line (web-dossier merge base branch), from topology:
`{ war_job, image_job }` on `mstr_internal`.

- **war version** = the matched war build's `APPLICATION_VERSION` env (via the
  build's `injectedEnvVars`/parameters), fallback `BUILD_TAG`.
- **image version** = the matched `stage-1-docker` build's docker tag.
- **Built ✓** = *both* the war build and the x86 image build that include the
  merge commit have `result == SUCCESS`.

### 5.4 Build correlation

The matched build = the **first** build of the job whose `changeSet` contains
the web-dossier hop commit (`6be12ea0`). Query recent builds with
`tree=builds[number,result,changeSet[items[commitId]]]{0,N}` and scan for the
commit. If not found within the window, the fix is either still building
(no build yet) or built beyond the window (rare; surfaced as
`built (beyond window)`), never silently "done".

## 6. Board — normalized columns + strips

Active columns (fixed, chain-length-independent):

**Source Fixed → Propagating → Building → Built ✓**, plus a **Stalled** column.

| Column | Sub-state (drill-down) | Gate |
|---|---|---|
| Source Fixed | root merged; downstream human bump not merged | human |
| Propagating | report-editor merged; web-dossier auto-bump commit not seen | automated |
| Building | web-dossier bumped; war and/or image build running/queued | automated |
| Built ✓ | war **and** x86 image both `SUCCESS` | — |
| Stalled | see §6.1 | — |

Two strips frame the columns: a **Queued (awaiting PR)** strip (JQL-seeded, no
root PR yet) and a **Recently shipped** collapsed strip (archived Built fixes).

**Card:** Jira key + summary · root PR · version trail
(`object-browser@3.16.73 → report-editor@1.2607.22 → web-dossier bumped`) ·
"waiting on <repo>" · war + image once built. **Drill-down:** per-hop table
(repo · PR/commit · published version · merged-at · status) + terminal detail
(war build # · `APPLICATION_VERSION` · image build # · docker tag ·
`/changes` links; arm64/cgr variants listed here, non-gating).

### 6.1 Stalled — two reasons (drives the tab badge)

- **needs-push (amber)** — parked at a **human-gated** hop (root merged, no
  downstream human bump merged) longer than `FIX_TRACKER_STALL_HOURS`
  (default **24**). Actionable by a person.
- **broken (red)** — an **automated** hop failed: web-dossier auto-bump not
  seen within `FIX_TRACKER_AUTO_STALL_HOURS` after report-editor merged, **or**
  a matched terminal build `result ∈ {FAILURE, ABORTED, UNSTABLE}`.

Tab-title badge counts (needs-push + broken). Cards advanced since the last
snapshot get a green flash; newly-stalled get amber/red. Within-threshold
in-flight fixes sit quietly.

## 7. Topology (committed) & state

`skills/fix-tracker/config/topology.json` — versioned, discovered-then-cached:

```json
{
  "terminal": {
    "repo": "mstr-kiai/web-dossier",
    "ci": "mstr_internal",
    "consumes_manifest": "production/src/react/package.json",
    "release_lines": {
      "m2021": {
        "war_job": "web-dossier-.-m2021-.-stage-1-dev",
        "image_job": "container-web-dossier-.-m2021-.-stage-1-docker",
        "image_variants": [
          "container-web-dossier-.-m2021-.-stage-1-docker-arm64",
          "container-web-dossier-.-m2021-.-stage-1-docker-cgr"
        ]
      }
    }
  },
  "aggregators": {
    "mstr-modules/react-report-editor": {
      "package": "@mstr/react-report-editor",
      "manifest": "production/package.json",
      "downstream": "mstr-kiai/web-dossier"
    }
  },
  "modules": {
    "mstr-modules/react-object-browser": {
      "package": "@mstr/react-object-browser",
      "manifest": "production/package.json",
      "downstream": "mstr-modules/react-report-editor"
    }
  }
}
```

**Generalization (new leaf module N):** read N's `package.json` `name`; find
its downstream by searching the aggregators' manifests
(`react-report-editor` `production/package.json`, then web-dossier
`production/src/react/package.json`) for that package id; append the resolved
hop. Unresolved → `needs_manual_link`. Depth ≤ 2 (§3).

**Runtime state (machine-local, `output/fix-tracker/`):**

- `registry.json` — watch list `[{ key?, root_pr, release_line, added_at, source }]`.
- `state/<owner>__<repo>__<number>.json` — resolved trail, hop statuses, build
  detail, timestamps (completed-hop cache).
- `snapshot.json` — the whole board, rebuilt each sweep (atomic write).

## 8. Architecture (pure core, effects at edges)

| Unit | File | Pure/Effect | Responsibility |
|---|---|---|---|
| Model + classifier | `scripts/lib/model.mjs` | Pure | column/stall enums; `classifyFix(hops, build, now) → column+reason` |
| Version parsers | `scripts/lib/discovery.mjs` | Pure | parse `version`/dep-version from manifest & diff; `versionMatch`; parse bot-comment lines; parse `update <mod> version from X to Y` |
| Topology | `scripts/lib/topology.mjs` | Pure | lookup; `withDiscoveredHop` (returns new topology) |
| GitHub adapter | `scripts/lib/github.mjs` | Effect | `gh` wrappers |
| Jenkins adapter | `scripts/lib/jenkins.mjs` | Effect | `mstr_internal` builds, env, correlation |
| Jira adapter | `scripts/lib/jira.mjs` | Effect | `jira-cli`; JQL seed |
| Resolver | `scripts/lib/resolve.mjs` | Effect | chain walk + terminal + topology append |
| Registry | `scripts/lib/registry.mjs` | Effect | watch list + JQL seed merge + archive |
| Sweep | `scripts/lib/sweep.mjs` | Effect | one pass over registry → `snapshot.json` |
| Viewer | `scripts/server.mjs`, `static/dashboard.html` | Effect | `GET /`, `/api/snapshot`, `/api/fix/:key` |
| CLI | `scripts/cli.mjs` | Effect | `sweep`/`serve`/`add`/`remove`/`list`/`resolve` + main guard |

Tests mirror sources under `scripts/test/`.

## 9. Lifecycle — cron sweep + thin viewer

- **`fix-tracker sweep`** — one pass: refresh incomplete hops, correlate builds
  for Building fixes, promote Queued, archive Built>`FIX_TRACKER_ARCHIVE_DAYS`
  (default 3), write `snapshot.json`. Bounded concurrency; per-fix failures
  isolated (that card shows `error`/`needs_manual_link`); whole-sweep exception
  keeps the previous snapshot.
- **launchd cron** runs `sweep` every `FIX_TRACKER_SWEEP_MINUTES` (default 15),
  the eks-operator-watch pattern — collection continues with no browser open.
- **`fix-tracker serve`** — a thin Node server: `GET /` serves the board with
  the refresh interval injected; `GET /api/snapshot` returns `snapshot.json`
  (before first sweep: `{ generated_at: null, fixes: [], initializing: true }`);
  `GET /api/fix/:key` does an on-demand live re-resolve (drill-down refresh).
  Port `FIX_TRACKER_PORT`.
- **`add`/`remove`/`list`/`resolve`** — registry ops; `resolve` prints one
  fix's JSON without the server.

## 10. Config (env / `.env`, no secrets in args)

| Key | Default | Purpose |
|---|---|---|
| `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` | — | terminal Jenkins instance (added) |
| `FIX_TRACKER_PORT` | 8787 | viewer port |
| `FIX_TRACKER_SWEEP_MINUTES` | 15 | cron cadence |
| `FIX_TRACKER_REFRESH_SECONDS` | 30 | UI auto-refresh (injected into page) |
| `FIX_TRACKER_STALL_HOURS` | 24 | needs-push threshold |
| `FIX_TRACKER_AUTO_STALL_HOURS` | 6 | broken (automated) threshold |
| `FIX_TRACKER_ARCHIVE_DAYS` | 3 | Built → Recently shipped |
| `FIX_TRACKER_JQL` | "" | seed query (empty = off) |

## 11. Testing (TDD, repo rules)

**Pure unit (no mocks):**

- `discovery.mjs` — parse `version`/dep-version from captured `package.json` +
  `gh pr diff` fixtures (object-browser #457, report-editor #1584); parse
  `svc-corp-jira-reader` comment lines; parse `update <mod> version from X to
  Y`; `versionMatch`.
- `model.mjs` — `classifyFix` truth table across hop-status × build-status ×
  elapsed → column + stall reason (needs-push/broken thresholds; Queued;
  archive).
- `topology.mjs` — lookup + immutable `withDiscoveredHop`.

**Integration (mock at the `gh`/`jenkins.mjs`/`jira-cli` boundary):**

- `resolve.mjs` over recorded BCIN-8897 fixtures → correct trail + waiting-on
  at each partial-progress point; automated web-dossier hop found via commit
  history.
- `jenkins.mjs` — build correlation picks the build whose changeSet holds the
  commit from a batched-changeSet fixture; `APPLICATION_VERSION` extraction.
- `sweep.mjs` — completed hop not re-fetched; JQL seed merged + Queued
  promotion; Built archived after N days; jql/network error swallowed.

**Route smoke (subprocess, per repo rule):**

- `spawnSync(node, ['scripts/cli.mjs', 'resolve', ...])` exercises the main guard.
- `GET /` → 200 text/html; `GET /api/snapshot` pre-sweep → `initializing: true`.

## 12. Build sequence (for the implementation plan)

1. `model.mjs` + `discovery.mjs` (pure, fixtures) — red→green.
2. `topology.mjs` + committed `config/topology.json` (m2021 chain seeded).
3. Adapters `github.mjs`, `jenkins.mjs`, `jira.mjs` (fixture integration tests).
4. `resolve.mjs` — chain walk + terminal + correlation + topology append.
5. `registry.mjs` (JQL seed, Queued, archive) + state files.
6. `sweep.mjs` → `snapshot.json`.
7. `server.mjs` + `static/dashboard.html`; `cli.mjs` verbs + main guard;
   launchd plist template.
8. `SKILL.md` (frontmatter `name`/`description`/`command: bash
   skills/fix-tracker/scripts/run.sh`), README, `.env.example`, telemetry
   epilogue.

## 13. Open items to confirm during implementation

- **Image tag location.** Where the `stage-1-docker` build exposes its docker
  tag (build `displayName` / a parameter / `injectedEnvVars` / console). Encode
  extraction as a pure parser + captured fixture. (Only unpinned output.)
- **`APPLICATION_VERSION` availability.** Confirm the war build exposes
  `injectedEnvVars` (EnvInject plugin) or build parameters carrying
  `APPLICATION_VERSION`; else fall back to `BUILD_TAG`.
- **Build-correlation window depth.** How many recent builds to scan for the
  merge commit before declaring `built (beyond window)`; page if needed.
- **report-editor published version at a hop.** Read from its own
  `package.json` `version` at the hop's merge commit (verified for #1584 =
  `1.2607.22`); confirm this holds for hops that don't touch `version` in the
  visible diff.
- **Sole intermediate aggregator.** Confirm `react-report-editor` is the only
  intermediate; if others exist, add them to `aggregators`.
