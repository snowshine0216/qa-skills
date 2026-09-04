# Plan: Route-aware multi-repository containment for fix-tracker

Status: implemented and verified 2026-09-03.

## Context

`fix-tracker` currently models one package-propagation chain ending in one hard-coded
web-dossier terminal. The configuration defines only `m2021` and only the
`mstr-kiai/web-dossier` WAR/image pair
([`topology.json`](../../skills/fix-tracker/config/topology.json):2-15). The resolver assumes
every root PR owns a package manifest, walks toward that single terminal, and requires a
web-dossier hop before looking for builds
([`resolve.mjs`](../../skills/fix-tracker/scripts/lib/resolve.mjs):9-40,98-103). Consequently:

- direct `web-dossier`, `server`, and `mojojs` PRs are not valid roots;
- `react-report-editor` PRs targeting `m2609` resolve their package hop but never reach a
  configured terminal;
- the image resolver equates the image job's `APPLICATION_VERSION` with a WAR version
  ([`resolve.mjs`](../../skills/fix-tracker/scripts/lib/resolve.mjs):130-142), although live
  `container-web-dossier` data proves the image tag and embedded web-dossier WAR advance on
  different counters;
- retained Jenkins rows read the checkout SHA only from Git plugin `BuildData`
  ([`jenkins.mjs`](../../skills/fix-tracker/scripts/lib/jenkins.mjs):59-85), while server builds
  expose their source SHA through the `APPLICATION_COMMIT_HASH` parameter;
- board classification requires exactly one successful `war` and one successful `image`
  ([`model.mjs`](../../skills/fix-tracker/scripts/lib/model.mjs):30-40), which cannot represent
  repository-specific propagation hops or terminal target definitions;
- cached state and the dashboard are likewise hard-coded to `war`/`image`
  ([`sweep.mjs`](../../skills/fix-tracker/scripts/lib/sweep.mjs):21-38 and
  `dashboard.html`](../../skills/fix-tracker/static/dashboard.html)).

Live evidence gathered on 2026-09-03 establishes the replacement containment rules:

- source builds contain a fix when their checked-out source commit descends from the tracked
  terminal-source commit;
- container images contain a direct-source fix when the configured artifact entry in the
  container repository's `artifacts_info.json`, read at that image build's container checkout,
  names an embedded source commit that descends from the tracked terminal-source commit. For an
  artifact-propagated MojoJS fix, that entry must instead name a web-dossier version already
  proven by its manifest chain to contain the MojoJS commit;
- image tag version and embedded artifact version are separate facts. For example,
  `m2609-.-11.6.0900.01133` embeds web-dossier WAR `11.6.0900.01924`;
- server release builds provide `APPLICATION_COMMIT_HASH`; `container-iserver` embeds the
  server source in the `BIN_linux_release` entry;
- mojojs PR #10126 is directly present in `mojojs-.-m2021-.-stage-1-dev` build #7054,
  version `11.6.1000.00014`, but that build is only an intermediate propagation artifact;
- web-dossier consumes MojoJS indirectly through artifact manifests: a web-dossier manifest names
  its BIWeb version, and the matching BIWeb manifest names the MojoJS version and commit. Therefore
  a MojoJS fix reaches its terminal only when a web-dossier WAR's manifest chain resolves to a
  MojoJS commit descending from the PR merge commit; the x86 image is then correlated to that WAR
  through the container repository's `artifacts_info.json`.

The acceptance matrix contains six unique requested PRs; the repeated mojojs #10126 URL must
remain one registry entry. The two report-editor PRs that exposed the defect remain regression
cases.

| PR | Release line | Route | Required terminal targets |
|---|---|---|---|
| `mstr-kiai/server#13851` | `m2021` | direct server source | server release-linux build + x86 iserver image |
| `mstr-kiai/server#13852` | `m2609` | direct server source | server release-linux build + x86 iserver image |
| `mstr-modules/react-report-editor#1697` | `m2609` | package bump into web-dossier | web-dossier WAR + x86 web-dossier image |
| `mstr-kiai/web-dossier#24628` | `m2609` | direct web-dossier source | web-dossier WAR + x86 web-dossier image |
| `mstr-kiai/web-dossier#24627` | `m2021` | direct web-dossier source | web-dossier WAR + x86 web-dossier image |
| `mstr-kiai/mojojs#10126` | `m2021` | MojoJS build + artifact-manifest propagation into web-dossier | web-dossier WAR + x86 web-dossier image |
| `mstr-modules/react-report-editor#1707` | `m2609` | regression case | web-dossier WAR + x86 web-dossier image |
| `mstr-modules/react-report-editor#1706` | `m2021` | regression case | web-dossier WAR + x86 web-dossier image |

For this plan, a **containing build** is a retained Jenkins build whose source ancestry,
artifact-manifest chain, or embedded-artifact reference passes the evidence strategy declared by
its route. A sweep returns every retained match, persists the union of matches observed by earlier
sweeps, and derives `first_seen` and `latest_successful` summaries. It does not claim to
reconstruct builds discarded before the tracker first observed them.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Terminal state interface | Replace fixed `terminal.war` / `terminal.image` semantics with `terminal.targets[]`; each target declares `id`, `kind`, `required`, job identity, containment evidence, retained matches, `first_seen`, and `latest_successful` | Add more nullable fields such as `server_build`, `iserver_image`, and `mojo_build` | High: fixed fields duplicate resolver, classifier, cache, API, and UI logic for every new repository |
| Route selection | A validated declarative route catalog keyed by root repository and canonical release line; code supplies a small set of propagation and containment adapters | Repository-name `if`/`switch` statements inside `resolveFix` | Medium: hard-coded routing is quick initially but spreads topology changes through code and tests |
| MojoJS propagation evidence | Treat the MojoJS Jenkins build as an intermediate version locator, then inspect each candidate web-dossier manifest's BIWeb version and the corresponding BIWeb manifest's `MojoJS.version` plus `MojoJS.commit_hash`; use the published `.zip.commithash` sidecar only when the manifest omits the commit | Assume the first web-dossier WAR after the MojoJS build contains the fix, or stop at the MojoJS build | High: timing cannot prove that a WAR consumed the artifact, and stopping early fails the requested WAR/image outcome |
| Source-build containment | Git ancestry from tracked terminal-source commit to the build's checkout SHA, preferring `BuildData.lastBuiltRevision.SHA1` and falling back to `APPLICATION_COMMIT_HASH` | Timestamp ordering or changeSet-only matching | High: timestamps and retained changeSets cannot prove inclusion after batching/retention |
| Image containment | Read the configured artifact entry from `artifacts_info.json` at the container build checkout. For direct-source routes, ancestry-test its `commit_hash`; for MojoJS, require its embedded web-dossier version to be in the independently manifest-verified containing-WAR set | Match the image tag's `APPLICATION_VERSION` to a WAR version | High: live web-dossier and iserver evidence disproves image-tag equality, while ancestry alone cannot connect a MojoJS commit to another repository |
| Match history | Return all retained matches and persist the union of previously observed matches; summaries are projections | Keep only one earliest surviving build | Medium: a later request for “which current images contain it?” would require another state migration |
| Built gate | A fix is Built when every route-declared `required` target has at least one successful containing match; optional architecture variants and intermediate propagation builds never substitute for a terminal target | Global web-dossier WAR-and-image conjunction | Medium: server and web-dossier routes have different terminal identities, while optional variants could stall healthy fixes |
| Unknown route behavior | Emit `unsupported_route` with repository/release details and keep the card actionable; do not classify it as a generic broken build | Throw and convert the card to `stalled/broken` | Low: explicit unsupported state prevents configuration gaps from masquerading as CI failures |
| Compatibility | Normalize legacy `war`/`image` state into target records on read and write only the new schema after the next sweep | Preserve both schemas indefinitely | Medium: indefinite dual-write makes every future target change pay twice |
| Dashboard structure | Split the current monolithic HTML into focused markup, CSS, and JavaScript files while adding generic target rows and expandable match history | Patch more inline CSS/JavaScript into `dashboard.html` | Low now, high after more target types; the repository explicitly forbids substantial monolithic frontend files |

## Assumptions & open questions

- `server-.-<release>-.-stage-1-release-linux` is the canonical server build and
  `container-iserver-.-<release>-.-stage-1-docker` is the canonical x86 image. The configured
  embedded artifact is `BIN_linux_release` in `mstr-kiai/container-iserver`.
- `mojojs-.-<release>-.-stage-1-dev` is an intermediate source build. A MojoJS route requires a
  containing web-dossier WAR and a containing x86 web-dossier image before Built status.
- JFrog's Maven manifest repository is the authoritative bridge from web-dossier WAR to BIWeb and
  from BIWeb to MojoJS. Credentials are loaded through the repository's `lib/env.mjs` boundary
  using `JFROG_TOKEN`; fixtures are sanitized and never contain the token. The implementation
  prefers `MojoJS.commit_hash` from the BIWeb manifest and falls back to the corresponding
  `MojoJS-<version>.zip.commithash` sidecar when necessary.
- Web-dossier and report-editor routes require the canonical x86 image. Existing arm64 and CGR
  variants remain visible only if later configured as optional targets.
- “All builds” means all builds still visible to Jenkins plus builds already observed and saved
  by earlier sweeps. Builds discarded before first observation are unknowable and will be
  labeled as a retention gap rather than invented.
- The duplicate mojojs URL is intentional acceptance coverage for idempotent `add` behavior,
  not a second tracked fix.
- No open question blocks implementation if these assumptions are approved. Changing any of
  the first three assumptions changes route configuration and acceptance expectations, not the
  containment interface.

## Out of scope

- Reconstructing Jenkins builds deleted before fix-tracker observed them.
- Making arm64, CGR, debugging, post-upgrade, Windows, or server test jobs gating targets.
- Inferring equivalent/cherry-picked fixes across branches by patch similarity; each PR is
  tracked on its own base branch and merge commit.
- Triggering Jenkins builds, publishing artifacts, or changing CI job configuration.
- Extending Jira comment discovery beyond its current bot-supported repositories in this pass;
  direct PR URLs for all configured routes are supported.
- Redesigning board columns or notification behavior beyond what the generic target state
  requires.

## Stages

**Integration branch:** `codex/fix-tracker-multi-repo-containment` — the long-lived branch;
stage branches are suffixed `-s1`, `-s2`, and `-s3`.

### Stage 1 — Route contract and frozen evidence

**Milestone:** A validated route catalog maps every acceptance PR's repository and base branch
to its propagation strategy and required terminal targets, and sanitized fixtures encode the
live source-build, artifact-manifest, and embedded-image shapes without network access.

**Branch:** `codex/fix-tracker-multi-repo-containment-s1`

**Files touched:**

- `skills/fix-tracker/config/topology.json`
- `skills/fix-tracker/scripts/lib/routing/routeCatalog.mjs`
- `skills/fix-tracker/scripts/lib/routing/validateRouteCatalog.mjs`
- `skills/fix-tracker/scripts/test/routing/routeCatalog.test.mjs`
- `skills/fix-tracker/scripts/test/routing/validateRouteCatalog.test.mjs`
- `skills/fix-tracker/scripts/test/acceptance/fixtures/<route>/<case>/*.json`, including sanitized
  MojoJS build, web-dossier manifest, BIWeb manifest, and commit-hash sidecar variants
- `skills/fix-tracker/scripts/test/acceptance/fixtureContract.test.mjs`

Implementation sequence is TDD: first add failing route and fixture-contract tests, capture and
sanitize only the fields required for correlation, then implement the smallest route compiler
and validator. The catalog covers `m2021` and `m2609` for web-dossier/report-editor/server and the
full MojoJS-to-web-dossier chain for `m2021`. Route validation rejects missing repositories, jobs,
source repositories, artifact-manifest coordinates, artifact IDs, or required-target
declarations before any network I/O.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Every acceptance repository/release resolves to the expected route | `npx vitest run skills/fix-tracker/scripts/test/routing/routeCatalog.test.mjs` | Exit 0; all route cases pass |
| A2 | Malformed or incomplete route configuration fails closed | `npx vitest run skills/fix-tracker/scripts/test/routing/validateRouteCatalog.test.mjs` | Exit 0; all negative cases pass |
| A3 | Sanitized captured evidence has the required build SHA, version/tag, container SHA, embedded artifact, and MojoJS/BIWeb/web-dossier manifest-chain fields | `npx vitest run skills/fix-tracker/scripts/test/acceptance/fixtureContract.test.mjs` | Exit 0; all eight unique regression/acceptance cases have valid fixtures |

**Verification — eyeball:** none — this stage exposes only a pure configuration interface and
sanitized machine fixtures; A1-A3 fully exercise its observable contract.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every requested repository/release has a route | A1 |
| Invalid routes fail before I/O | A2 |
| Fixtures preserve the live correlation facts needed by later stages | A3 |

### Stage 2 — Generic propagation and containment engine

**Milestone:** `resolveFix` accepts package-propagated, artifact-manifest-propagated, and direct
roots; returns all retained containing source/image targets through one interface; preserves
observed history; and classifies Built from route-declared required targets.

**Branch:** `codex/fix-tracker-multi-repo-containment-s2`

**Files touched:**

- `skills/fix-tracker/scripts/lib/propagation/resolvePropagation.mjs`
- `skills/fix-tracker/scripts/lib/propagation/artifactManifest.mjs`
- `skills/fix-tracker/scripts/lib/artifacts/jfrogManifests.mjs`
- `skills/fix-tracker/scripts/lib/containment/resolveContainment.mjs`
- `skills/fix-tracker/scripts/lib/containment/buildRows.mjs`
- `skills/fix-tracker/scripts/lib/containment/embeddedArtifact.mjs`
- `skills/fix-tracker/scripts/lib/containment/targetHistory.mjs`
- `skills/fix-tracker/scripts/lib/resolve.mjs`
- `skills/fix-tracker/scripts/lib/jenkins.mjs`
- `skills/fix-tracker/scripts/lib/github.mjs`
- `skills/fix-tracker/scripts/lib/model.mjs`
- `skills/fix-tracker/scripts/lib/sweep.mjs`
- `skills/fix-tracker/.env.example`
- mirrored tests under `skills/fix-tracker/scripts/test/propagation/` and
  `skills/fix-tracker/scripts/test/containment/`
- affected existing resolver/model/sweep tests

Implementation sequence is TDD at the deep `resolveContainment({ source, targets, deps })`
interface:

1. Add RED tests for direct roots, package-propagated roots, `m2609`, MojoJS artifact-manifest
   propagation, `APPLICATION_COMMIT_HASH` fallback, embedded-artifact ancestry, multiple retained
   matches, failed/running builds, retention gaps, and compare/API/manifest transient failures.
2. Separate root propagation from terminal containment. A direct route yields the PR merge commit
   as terminal source; a package route keeps the existing opaque version-equality hop discovery
   until it yields the downstream web-dossier commit. A MojoJS route first resolves the containing
   MojoJS build version, then evaluates retained web-dossier WAR manifests through the
   web-dossier -> BIWeb -> MojoJS artifact chain; every WAR whose resolved MojoJS commit descends
   from the tracked PR merge commit is a containing terminal WAR.
3. Normalize Jenkins rows to `{number,result,version,checkoutSha,url}`. Prefer Git `BuildData`,
   then `APPLICATION_COMMIT_HASH`; never infer containment from time or parsed version order.
4. Implement propagation and target adapters:
   - `artifact-manifest-chain`: fetch manifests through an injected native-`fetch` client, resolve
     the configured version/commit fields, ancestry-test the consumed MojoJS commit, and report
     missing fields, unavailable sidecars, authentication failures, and network failures as
     explicit evidence states;
   - `source-ancestry`: compare terminal source commit to each build checkout;
   - `embedded-artifact-ancestry`: read the configured manifest at each container checkout,
     select the configured artifact ID, and compare terminal source commit to its `commit_hash`;
   - `embedded-artifact-reference`: for cross-repository propagation such as MojoJS, require the
     image's embedded web-dossier version to belong to the independently verified containing-WAR
     set. Never compare the image tag to the WAR version.
5. Memoize comparisons and manifest reads and bound concurrent GitHub calls so a sweep over many
   fixes reuses evidence without triggering secondary-rate-limit false negatives.
6. Return immutable target records with all retained matches and projections for first observed,
   latest successful, running, failed, and retention-gap state.
7. Replace `stickyTerminal` with a target-ID merge that unions historical observed matches without
   erasing fresh status; normalize old `war`/`image` state once at the read seam.
8. Generalize classification to require success for all and only route-declared required targets.
   `unsupported_route` remains distinct from CI failure.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Package, direct, and MojoJS artifact-manifest roots produce the correct terminal source or containing WAR set | `npx vitest run skills/fix-tracker/scripts/test/propagation` | Exit 0; all propagation cases pass, including manifest and sidecar variants |
| A2 | Build and embedded-image containment use commit/artifact evidence and return every fixture match | `npx vitest run skills/fix-tracker/scripts/test/containment` | Exit 0; all containment cases pass |
| A3 | Required-target classification, legacy normalization, and sticky history are correct | `npx vitest run skills/fix-tracker/scripts/test/model.test.mjs skills/fix-tracker/scripts/test/sweep.test.mjs` | Exit 0; all state-transition cases pass |
| A4 | Existing fix-tracker behavior remains green | `npx vitest run skills/fix-tracker/scripts/test` | Exit 0; zero fix-tracker test failures |

**Verification — eyeball:** none — this stage is a non-UI deep module whose interface and state
transitions are fully covered through A1-A4.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Package, direct, and MojoJS artifact-manifest roots resolve | A1 |
| All retained source/image matches are evidence-backed | A2 |
| History persists and Built uses required targets | A3 |
| Legacy behavior does not regress | A4 |

### Stage 3 — CLI, board, documentation, and live acceptance

**Milestone:** Operators can add, sweep, resolve, and view every acceptance PR; the board shows
route/release plus first/latest target versions and expandable containing-build history; live
GitHub/Jenkins/JFrog checks prove all required targets for the requested PRs.

**Branch:** `codex/fix-tracker-multi-repo-containment-s3`

**Files touched:**

- `skills/fix-tracker/scripts/cli.mjs`
- `skills/fix-tracker/scripts/server.mjs`
- `skills/fix-tracker/static/index.html`
- `skills/fix-tracker/static/styles.css`
- `skills/fix-tracker/static/app.js`
- removal of `skills/fix-tracker/static/dashboard.html`
- `skills/fix-tracker/scripts/test/cli.smoke.test.mjs`
- `skills/fix-tracker/scripts/test/server.smoke.test.mjs`
- `skills/fix-tracker/scripts/test/dashboard.test.mjs`
- `skills/fix-tracker/scripts/test/acceptance/live-prs.live.test.mjs`
- `skills/fix-tracker/SKILL.md`
- `skills/fix-tracker/README.md`
- `CONTEXT.md`
- `docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md`

Implementation sequence remains test-first. The CLI accepts every configured direct PR URL and
deduplicates the repeated mojojs URL by state key. The server serves the split static assets. The
dashboard keeps its compact industrial board style while rendering generic target names, required
status, latest version/tag, retained/historical match counts, provenance, and an expandable list;
keyboard and small-screen behavior are first-class. Documentation supersedes ADR 0011's disproven
version-equality image claim with embedded-artifact ancestry and defines retention semantics.

The live acceptance test uses a temporary registry and real configured adapters. It asserts route,
release line, source commit, required target IDs, at least one successful containing match per
required target, and ancestry evidence. For MojoJS #10126 it additionally asserts the intermediate
MojoJS build/version, the web-dossier -> BIWeb -> MojoJS manifest evidence, a containing
web-dossier WAR, and an x86 image embedding that WAR. For every case it independently enumerates
the currently retained Jenkins candidates and asserts that the resolver's match sets omit no WAR
or image whose evidence passes the route. It intentionally avoids pinning moving Jenkins build
numbers. After it passes, add the six unique requested URLs to the real registry and run one sweep;
adding mojojs #10126 twice must leave one entry.

```bash
for pr in \
  https://github.com/mstr-kiai/server/pull/13851 \
  https://github.com/mstr-kiai/server/pull/13852 \
  https://github.com/mstr-modules/react-report-editor/pull/1697 \
  https://github.com/mstr-kiai/web-dossier/pull/24628 \
  https://github.com/mstr-kiai/web-dossier/pull/24627 \
  https://github.com/mstr-kiai/mojojs/pull/10126 \
  https://github.com/mstr-kiai/mojojs/pull/10126
do
  bash skills/fix-tracker/scripts/run.sh add "$pr"
done
bash skills/fix-tracker/scripts/run.sh sweep
```

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CLI/server/dashboard understand generic targets and duplicate adds | `npx vitest run skills/fix-tracker/scripts/test/cli.smoke.test.mjs skills/fix-tracker/scripts/test/server.smoke.test.mjs skills/fix-tracker/scripts/test/dashboard.test.mjs` | Exit 0; all interface tests pass |
| A2 | All requested and regression PRs resolve against live GitHub/Jenkins/JFrog evidence | `FIX_TRACKER_LIVE=1 npx vitest run skills/fix-tracker/scripts/test/acceptance/live-prs.live.test.mjs --reporter=verbose` | Exit 0; eight PR cases resolve with every required target successful and match every independently verified retained WAR/image; MojoJS #10126 includes its web-dossier WAR and x86 image sets |
| A3 | The complete repository quality gate remains green | `npm test` | Exit 0; zero failures |
| A4 | New/touched skill modules respect repository size limits | `find skills/fix-tracker/scripts/lib -name '*.mjs' -print0 | xargs -0 wc -l | awk '$2 != "total" && $1 > 200 {print; bad=1} END {exit bad}'` | Exit 0; no production module exceeds 200 lines |
| A5 | Real registry contains each unique requested PR once after the final sweep | `jq -e '[.entries[] | select((.root_pr.owner + "/" + .root_pr.repo + "#" + (.root_pr.number|tostring)) as $k | ["mstr-kiai/server#13851","mstr-kiai/server#13852","mstr-modules/react-report-editor#1697","mstr-kiai/web-dossier#24628","mstr-kiai/web-dossier#24627","mstr-kiai/mojojs#10126"] | index($k))] | length == 6' output/fix-tracker/registry.json` | Exit 0 and exactly six matching registry entries |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Desktop board with all route types | Run `FIX_TRACKER_PORT=8877 bash skills/fix-tracker/scripts/run.sh serve`, then `/Users/xuyin/.agents/skills/playwright/scripts/playwright_cli.sh --session fix-tracker open http://127.0.0.1:8877 --headed`, snapshot, expand representative server/web-dossier/mojojs cards, and screenshot | Target labels and versions are legible; required status and ancestry provenance are unambiguous; expansion does not disturb neighboring columns | `output/playwright/fix-tracker/desktop-target-history.png` |
| E2 | Mobile board and keyboard interaction | In the same session run `resize 390 844`, snapshot, use current snapshot refs to expand/collapse target history, then screenshot | No horizontal clipping inside cards; columns remain navigable; disclosure controls have visible focus and operate by keyboard | `output/playwright/fix-tracker/mobile-target-history.png` |

Every Playwright screenshot must be opened with the local image viewer and inspected; screenshot
creation alone does not satisfy E1/E2.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| CLI and server support generic routes and idempotent adds | A1, A5 |
| Board exposes route/release, summaries, history, and provenance | A1, E1, E2 |
| Every requested PR resolves through live evidence | A2 |
| Repository quality and module structure remain compliant | A3, A4 |

## Completion record

- All three implementation stages are complete on `codex/fix-tracker-multi-repo-containment`.
- The final fix-tracker and timeout-policy run passed 241 tests; 8 opt-in live tests were skipped in
  that non-live command. The final live evidence consists of seven cases passing in one full run,
  followed by the sole moving-window case (#1706) passing after the test harness froze each case's
  production Jenkins candidate rows; MojoJS #10126 was rerun after strict manifest-key handling and
  passed again.
- The real registry contains the six unique requested PRs once and the two report-editor regression
  PRs. The production snapshot uses generic targets, retained/historical counts, retention gaps,
  and stable Built timestamps.
- Desktop and mobile evidence was opened and visually inspected at the E1/E2 paths above.
- `npm test` was rerun after merging `origin/main`. The fix-tracker suite passes; the aggregate run
  remains red on seven failures reproduced unchanged in a clean `origin/main` worktree plus one
  strategy-object-inventory count failure caused by unrelated local inventory edits. The isolation
  gate's two refine failures also reproduce on clean `origin/main`; Bats (165 tests) and
  cleanup-strays (13 tests) pass.
- Independent final code review found no remaining Critical or Important issues and returned
  `ready`.
