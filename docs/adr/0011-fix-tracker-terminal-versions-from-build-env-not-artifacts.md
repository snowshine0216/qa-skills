# fix-tracker derives terminal containment from build evidence and embedded artifacts

Status: Superseded by ADR 0053 (2026-11-17).

The final output is a route-defined set of terminal targets, each with every retained
containing Jenkins match and the history observed by previous sweeps. Build environment
versions remain useful display metadata, but neither a build number nor an image tag proves
containment. A fix is **Built** only when every required target has a successful match.

## Superseding correction (2026-09-03)

The earlier image `APPLICATION_VERSION` equality bridge is superseded. Container image tags and
the embedded web-dossier WAR run on independent counters. Image containment is proven by reading
the image build's container-repository checkout and selecting the configured artifact from
`artifacts_info.json`; the embedded artifact's commit (or, for cross-repository MojoJS,
embedded web-dossier version) is the correlation fact.

MojoJS is not terminal at its stage-1 build. Its evidence chain is: MojoJS source commit →
MojoJS build version → web-dossier manifest → BIWeb manifest → MojoJS version/commit (with the
published `.zip.commithash` sidecar only as a fallback) → containing web-dossier WAR → x86 image
whose `artifacts_info.json` embeds that WAR. JFrog access uses `JFROG_TOKEN`, loaded through the
repository environment boundary. The resolver returns all Jenkins matches still retained and
persists their union after later retention removes a row; it never invents unobserved history.

## The situation: the web-dossier build does not work how a tracker would assume

The obvious model — "the web-dossier merge triggers a build; read the build's
artifacts for the war and the image version" — is wrong on every clause, as
verified against the live `web-dossier-.-m2021-.-stage-1-dev` job and
`mstr-kiai/web-dossier@m2021` on 2026-07-01:

- **War/image are not Jenkins artifacts.** `artifacts_info.json` declares the
  war output going to **Nexus** with `outputs.temp_war.version =
  #{ENV['APPLICATION_VERSION']}` (and `BUILD_TAG` / `ghprbActualCommit`
  variants). The live build's `artifacts[]` array is empty. The meaningful war
  version lives in the build's **injected env**, not an artifact filename.
- **The image is a different job.** The war job (`…-.-stage-1-dev`) emits no
  image. The docker image is built by a separate job family
  `container-web-dossier-.-<release>-.-stage-1-docker` (with `-arm64` / `-cgr`
  variants). One tracked fix therefore spans **two** terminal jobs.
- **Builds batch many merges.** A single `stage-1-dev` build's `changeSet` held
  8 items — auto-version-bump commits by `svc-corp-jenkins` plus unrelated
  human pushes. The build number does not identify a fix; "the build right
  after my merge" may contain a dozen other fixes and may not be the first to
  include mine.
- **A different Jenkins instance.** The job lives on
  `jenkins.internal.microstrategy.com`, not the pre-configured `web_dossier_ci`
  (`tec-l-1081462`, which 404s for this job). A new `mstr_internal`
  `jenkins.mjs` instance is required.

## Why this model (and what was rejected)

- **Rejected: read artifacts.** There are no war/image artifacts to read; the
  war goes to Nexus and the image to a registry. Reading `artifacts[]` returns
  nothing. This is the intuitive approach and it simply does not apply here.
- **Rejected: latest build after the merge timestamp.** Because builds batch
  and are triggered by GitHub push (not one-build-per-merge), timestamp order
  is unreliable — the correct build is "the first whose git checkout
  (`changeSet`) actually contains the web-dossier hop commit," found by scanning
  recent builds' `changeSet[items[commitId]]`.
- **Rejected: link-only (surface the `/changes` URL, mark versions "manual").**
  This was the fallback if `mstr_internal` had no API token. It was declined
  because the whole point of the tracker is to report the *actual* war + image
  versions; a link does not satisfy that. The 403 (not an SSO redirect)
  confirmed token auth works, so link-only is unnecessary.
- **Chosen: env + tag across two correlated jobs.** War version = the matched
  war build's `APPLICATION_VERSION` (via `injectedEnvVars`/parameters); image
  version = the matched `stage-1-docker` build's docker tag; each build selected
  by merge-commit-in-`changeSet`; **Built** gated on both succeeding. The x86
  image is canonical; `arm64`/`cgr` are shown but non-gating.

## Consequences

- **The terminal reader is Jenkins-shaped, not artifact-shaped.** It calls the
  builds API with `tree=builds[number,result,changeSet[items[commitId]]]`, then
  the per-build `injectedEnvVars`/parameters — two reads per Building fix per
  sweep, until Built (then cached). This is the correctness-critical surface and
  is covered by fixture tests.
- **A hard dependency on the `mstr_internal` instance + token.** Recorded in
  `.env` (`JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}`) and the topology's
  `terminal.ci`. If that instance ever becomes SSO-only, the terminal stage
  degrades to link-only and the "war + image version" goal is not met — a known
  cliff.
- **Two open extraction points remain** (tracked in the spec §13): the exact
  location of the docker **tag** in the `stage-1-docker` build, and whether the
  war build reliably exposes `injectedEnvVars` (EnvInject) vs needing the
  `BUILD_TAG` fallback. Both are encoded as pure parsers with captured
  fixtures so the format assumption is testable and swappable.
- **"Built" is deliberately conjunctive.** A fix whose war built but whose image
  has not is **Building**, not Built — because the shippable unit is the image.
  Gating on the war alone was considered and rejected for that reason.

## Correction (2026-07-01, first live run against `mstr_internal`)

Tracking `BCIN-8897` end-to-end exposed three defects in the terminal reader. The
war-side model above holds; the **image-side correlation assumption did not**, and two
plumbing bugs blocked correlation entirely. Fixed together:

- **`--tree` was silently dropped.** The shared `skills/jenkins/scripts/jenkins.mjs` CLI
  had no `--tree` flag, so `status --job … --tree 'builds[…]'` fell through to the
  hardcoded job-summary tree (`lastBuild` only, no `builds` array). `correlateBuild` thus
  always saw an empty list → war/image **always** `null`, even when the build existed
  (the war build for `BCIN-8897` was `#33951 SUCCESS`, version `11.6.0700.01415`, present
  the whole time). Fixed by adding a `--tree` passthrough to the shared CLI's job-level
  `status`. This resolves the spec-§13 "`--tree` passthrough" follow-up.
- **The image job cannot be correlated by the web-dossier commit.** Contrary to the
  decision above, the `container-web-dossier-.-<release>-.-stage-1-docker` job's
  `changeSet` tracks its *own* SCM (`update artifacts_info.json file …` commits), **not**
  web-dossier source — the web-dossier merge commit appears in neither its `changeSet`
  nor its `COMMIT_IDS`/`APPLICATION_COMMIT_HASH` params. It **cannot** be found by commit.
  It **can** be found by version: the war and image builds of the same web-dossier build
  share `APPLICATION_VERSION`. So the image is now located by **`APPLICATION_VERSION`
  equality-match against the war build's version** (`correlateBuildByVersion` /
  `findImageBuildByVersion`) — the same version-equality-match used across the fix chain,
  and consistent with this skill's "never parse/order versions" rule. Consequence: image
  resolution now **depends on** the war build resolving first (no war version → no image
  lookup). The war side is unchanged (still merge-commit-in-`changeSet`, confirmed
  working). For `BCIN-8897`: war `11.6.0700.01415` → image `#26567 SUCCESS`, docker tag
  `m2021-.-11.6.0700.01415`.
- **The docker tag resolves the §13 open item, but the value is ANSI-polluted.**
  `METRICS_DOCKER[0].DOCKER_BUILD_TAG` is the tag (e.g. `m2021-.-11.6.0700.01415`), but the
  live `METRICS_DOCKER` JSON string ships with a trailing ANSI reset (`\x1b[0m`) before the
  closing `]`, so `JSON.parse` throws and the tag was silently lost. `parseDockerTag` now
  prefers a clean parse and falls back to a regex extraction of the first
  `DOCKER_BUILD_TAG`, tolerant of that pollution. The war-side `APPLICATION_VERSION` comes
  from the build's `ParametersAction` (not `injectedEnvVars`, which 404s), closing the
  other §13 open item.

## Correction (2026-07-02, second live run against `mstr_internal` — build retention)

Re-tracking `BCIN-8897` a day later exposed that the war-side model — "the first build
whose `changeSet` contains the web-dossier merge commit" — is **not durable against
Jenkins' build-discarder**, and that the `WINDOW_DEFAULT` window is a red herring:

- **The war job keeps only ~30 recent builds + `firstBuild`.** `web-dossier-.-m2021-.-stage-1-dev`
  reports `firstBuild: 6054`, `lastBuild: 33970`, but every build between `firstBuild` and the
  most recent ~30 is `404` — discarded. The build that first carried `BCIN-8897` (`#33929`,
  `APPLICATION_VERSION 11.6.0700.01312`) had aged out, and a discarded build's `changeSet` does
  **not** migrate to a surviving build, so `findWarBuild` returned `null` permanently.
- **`WINDOW_DEFAULT` cannot help.** `builds[…]{0,N}` is served from Jenkins' *lazy* build list,
  which exposes only ~30 recent records plus `firstBuild` regardless of `N` — measured: `{0,30}`
  returns 30 builds, `{0,60}`/`{0,100}`/`{0,200}` all return the same 31 (the newest 30 +
  `firstBuild`). The earlier "`{0,60}` returned builds spanning the whole history" observation was
  this lazy head+tail behavior, not a `--tree` range bug. No window value reaches a discarded build.
- **Fix (war): a git-ancestry fallback.** Because the merge commit lives permanently in the
  branch, any surviving build whose built revision (`lastBuiltRevision.SHA1`) descends from it
  still contains the fix. When `findWarBuild` (changeSet) misses, `resolveTerminal` reads each
  surviving build's `{gitSha, result, warVersion}` via `listWarBuilds` (`jenkins.mjs`) and uses
  `commitContains` (`github.mjs`, `gh compare base…head → behind_by == 0`) to pick the **earliest
  surviving build that contains the merge commit**. Self-healing — as builds age out it reports
  the next surviving one — and marked `warCorrelation: 'ancestry'` (the version stays a real
  `APPLICATION_VERSION`, so `warVersionSource` keeps its true `params` provenance). For
  `BCIN-8897`/object-browser#457: war recovered as `#33942 11.6.0700.01379 SUCCESS`.
- **Fix (image): a version→version ancestry bridge.** The
  `container-web-dossier-.-<release>-.-stage-1-docker` job checks out `container-web-dossier`
  (confirmed via `remoteUrls`), so its `lastBuiltRevision` / `APPLICATION_COMMIT_HASH` /
  `COMMIT_IDS` are container-repo commits — there is **no** web-dossier revision to ancestry-test
  directly. But an image build's `APPLICATION_VERSION` equals the war version it packaged, so an
  image "contains the fix" iff its version equals a surviving war build that ancestry-confirms the
  fix. When the exact war-version image has aged out, `resolveTerminal` bridges: the earliest
  surviving image (`listImageBuilds`) whose version matches a fix-containing war build, marked
  `imageCorrelation: 'ancestry'`. For `BCIN-8897`/object-browser#457: image recovered as
  `#26596 11.6.0700.01444 SUCCESS` → card is **Built**, not Stalled. (Supersedes the earlier
  "image is genuinely retention-limited — no code fix" note: it *is* recoverable via the war
  bridge, as long as some surviving image maps to a fix-containing surviving war.)
- **Fix (correctness of the ancestry check itself): retry transient compare 404s.** GitHub's
  `compare` endpoint intermittently returns `404` under secondary rate limiting even when both
  commits exist and the base IS an ancestor (the identical call alternately 404'd and returned
  `behind_by: 0` in live testing). A genuine "not contained" is a `200` with `behind_by > 0`,
  never a 404 — so `commitContains` now **retries a not-found with backoff** and only concludes
  `false` on a persistent 404 in an accessible repo. Without this the ancestry scan produced
  false negatives (it reported newer builds as *not* containing the fix, which is what first made
  object-browser#457 look un-buildable even though the merge commit is an ancestor of `m2021`
  HEAD, `behind_by 0`).
- **Fix (defense-in-depth): sticky terminal.** A non-Built fix is re-resolved every sweep, and a
  build can be discarded *between* sweeps, so a war/image already seen could flip back to `null`.
  `stickyTerminal` (`sweep.mjs`) carries a cached non-null war/image across a re-resolve — a
  cached value wins, both preventing null-erasure and keeping the reported (first-seen) version
  stable as builds age out.
