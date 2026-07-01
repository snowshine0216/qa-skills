# fix-tracker reads terminal war/image versions from Jenkins build env across two correlated jobs, not from artifacts

The `fix-tracker` skill's final output for a tracked fix is a **war version**
and an **image version**. It obtains them by reading a **build environment
variable** (`APPLICATION_VERSION`, fallback `BUILD_TAG`) from one Jenkins job
and a **docker tag** from a *second* Jenkins job, selecting *which* build of
each by finding the one whose `changeSet` contains the web-dossier merge
commit, and declaring the fix **Built** only when **both** jobs report
`SUCCESS`. It does **not** read Jenkins archived artifacts, and it does **not**
pick "the latest build after the merge."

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
