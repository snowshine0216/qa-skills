---
name: build-inclusion
disable-model-invocation: true
description: Find the latest server or Report Editor build containing a PR, or prove a merged PR is in the env or app you are about to verify (commit ancestry from devops image components, devops installation snapshot tags for binsource, the web-dossier RRE, qualification-panel, admin-rest and homescreen-admin pins, iOS Info.plist commit_id, or a served-JS fingerprint for mojojs), flag a needed metadata update, and say what to do when it is not (VERIFY, CONFIRM_IN_UI, INSTALL_APP, AWAIT_ENV_UPGRADE, WAITING_FOR_BUILD, UNKNOWN). Verbs find, check and upgrade (gated). Human-invoked only.
version: 0.2.0
command: bash skills/build-inclusion/scripts/run.sh
---

# build-inclusion

Before you verify a fix, run `check` to prove the merged PR is in the build
you will test. "Not deployed yet" is a decision (`AWAIT_ENV_UPGRADE`,
`INSTALL_APP`, `WAITING_FOR_BUILD`), not a blocker. The caller passes the PR
URLs; this skill does not read Jira. It runs only when a human asks for it
(`disable-model-invocation: true` for Claude Code, `agents/openai.yaml`
`allow_implicit_invocation: false` for Codex).

Run `find` when the caller supplies a server or React Report Editor PR without
an env or container.

```bash
bash skills/build-inclusion/scripts/run.sh find \
  --pr https://github.com/mstr-kiai/server/pull/15559 \
  --pr https://github.com/mstr-modules/react-report-editor/pull/1921 --json
```

## `find`

```
find --pr <github-pr-url> [--pr ...] [--branch <branch>] [--json]
```

`find` supports `mstr-kiai/server` and
`mstr-modules/react-report-editor`. Without `--branch`, each PR uses its merged
base branch. The lookup evaluates the latest successful jobs and latest
published container at query time.

For a server PR, the result keeps three build identities separate.

- **server build** is the latest successful `server-.-<branch>-.-stage-1-release-linux`
  build. It reports the server binary version, Jenkins build number and source
  commit ancestry.
- **iserver image** is the latest successful
  `container-iserver-.-<branch>-.-stage-1-docker` build. It reports the exact
  successful `iserver` tag from `METRICS_DOCKER`, the Jenkins build number, and
  the `BIN_linux_release` version and commit pinned by that image's immutable
  `artifacts_info.json`.
- **published container** is devops' latest published product container for the
  branch. It reports the embedded server build when the component records it,
  canonical `iserver` image tag, and product container build number from
  `docker/tags`.

These stages can advance independently. A Jenkins UBI tag, a canonical product
image tag, and a product container build are reported as distinct values. A
failed stage is `unknown` without hiding evidence from the other stages. In
JSON, the PR-level `verdict` is the `publishedContainer.verdict`. The standalone
`serverBuild` and `iserverImage` carry their own verdicts.

For a React Report Editor PR, the published-container stage reuses the existing
web-dossier exact-package-pin route. It reports the pinned RRE version, the
web-dossier image tag and the product container build number.

`--json` emits `build-inclusion/find/v1`. A build evidence read failure returns
exit 3 and preserves the results from other sources. A completed lookup returns
exit 0, including when the latest build does not contain the PR.

## `check`

```bash
bash skills/build-inclusion/scripts/run.sh check --env TEC_L_1183620 --key BCFR-6784 \
  --pr https://github.com/mstr-kiai/server/pull/15127 --json
```

```
check --pr <github-pr-url> [--pr ...] [--key <ISSUE-KEY>]
      --env <SLOT> | --container <version>
      [--ios-app <path> | --ios-device <name|udid>] [--branch <branch>] [--json]
```

**Branch.** Envs run different release branches (`m2021` mainline, `m2612`
and other release branches). Without `--branch`, `check` reads the branch
from the target's image tags (`m2612-.-11.6.1200.00680` is `m2612`), and
uses `m2021` only when no tag names one (an iOS-only target, say). The
result reports `branch` and `branchSource` (`flag`, `target`, or
`default`), plus `branchError` when reading the target's branch failed. The latest container, the upgrade hint, and the iOS fetch hint
all use that branch. A PR merged into a different branch gets a `warning`:
a fix on another branch reaches the target only by a cherry-pick.

For each PR it reads the merge commit (an unmerged PR is `unknown`, reason
`PR not merged`), picks the route
by repository, finds the deployed commit or fingerprint, and compares.

| Repository | Deployed evidence | Method |
|---|---|---|
| `mstr-kiai/server` | `iserver` image, component with `git_repo=mstr-kiai/server` | `sha` |
| `mstr-kiai/web-dossier` | `web-dossier` image component | `sha` |
| `mstr-kiai/biweb` | `biweb` image component | `sha` |
| `mstr-modules/react-report-editor` | web-dossier commit, `production/src/react/package.json` exact `@mstr/react-report-editor` pin, tag `v<ver>` | `sha` |
| `mstr-kiai/mojojs` | served `<LIBRARY_URL>/javascript/mojo/js/source/<path>` for each PR file under `production/code/mojo/js/source/` | `fingerprint` |
| `mstr-kiai/dossier-mobile` | iOS `.app` `Info.plist` `commit_id` | `sha` |
| `mstr-kiai/binsource` | `iserver` image (`*.PDS`, no component commit), devops tag `<container>_installation_start` | `sha` (snapshot) |
| `mstr-modules/react-qualification-panel` | web-dossier's RRE pin, then RRE tag `v<rre>` `production/package.json` exact `@mstr/react-qualification-panel` pin, tag `v<ver>` | `sha` |
| `mstr-kiai/admin-rest` | web-dossier commit, `artifacts_info.json` `dependencies.admin-rest` Nexus pin, time of the pin bump | `pin` |
| `mstr-kiai/workstation-homescreen-admin` | `admin-hub` component commit of the web-dossier image, admin-hub `artifacts_info.json` `dependencies.workstation-homescreen-admin` Nexus pin, time of the pin bump | `pin` |
| `mstr-kiai/workstation-settings` | none: ships in the Workstation app | `unknown` with that reason |
| `mstr-kiai/productstrings` | none: plugins pull the `<APP>/Strings.fdb` bundle at build time, and no deployed build records which bundle it holds. Lists the PR's changed files in `evidence.changedFiles`. Merges into `next`, so `next` raises no branch warning | `ui`: `unknown` with action `CONFIRM_IN_UI` |
| anything else | none | `unknown` |

- **`sha`**: GitHub `compare/<merge>...<deployed>`. `ahead` or `identical`
  means included. `behind` or `diverged` means not included. This is an
  ancestry test, not an identity test, so a newer deployed build still passes.
  Both refs are checked first: the merge SHA must be 7-40 lower-case hex, and
  the deployed ref such a SHA or a `v<digits and dots>` tag. Anything else
  (including a prerelease RRE pin) is `unknown` with the reason. A
  `<version>_installation_start` tag is also accepted (binsource).
- **snapshot** (binsource): devops tags every repository at each full
  installation build as `<container>_installation_start`. For 11.6.1200.0146
  those tags equal the server, web-dossier, and biweb image commits exactly.
  The skill finds the oldest consecutive container that ran the deployed
  `iserver` tag (container-only builds reuse it), then the newest installation
  tag at or below that container on the tag's version line, and compares.
  Container-only builds carry no installation tag and read the last one before
  them, which is older: the route can miss a fix, not invent one. When that
  bound cannot be established the PR is `unknown`: the walk back hits an
  unreadable version, the start of the line, or 21 containers with the same
  tag, or the image was built on an older line than the container that first
  ran it (that line may have newer snapshots). Evidence: `imageBuiltAt`,
  `snapshot`.
- **`pin`** (admin-rest): admin-rest ships in the Library REST jar of the
  web-dossier image, as the Nexus build pinned in web-dossier's
  `artifacts_info.json`. A Jenkins monitor bumps the pin about hourly
  ("admin-rest: from A to B"). No GitHub source maps a build number to a
  commit, so the verdict rests on when the bump reached web-dossier (the last
  300 changes to the file are searched): merged after the bump is
  `not-included`; merged at least 6 hours before is `included`; in between is
  `unknown`. A PR merged into another branch than the pin's is `unknown`, and
  so is a bump that moved the pin back to an older build. This verdict comes
  from timing, not from commit ancestry. workstation-homescreen-admin (the
  Workstation/WebStation application-settings plugin) uses the same rule one
  hop over: admin-hub pins its Nexus build (ci bumps
  "workstation-homescreen-admin: from A to B"), and the pin and bump history
  are read at the `admin-hub` component commit the web-dossier image records.
  Evidence names the pinner in `pinnedBy` / `pinnedByCommit`.
- **RRE dependency** (react-qualification-panel): web-dossier pins RRE, and
  the RRE tag pins `@mstr/react-qualification-panel` exactly. The PR is
  compared with the panel's `v<ver>` tag; a range or missing pin at either hop
  is `unknown` with the reason. Evidence adds `package` and `packageVersion`.
- **`fingerprint`**: identifiers that the PR patch adds to a file and that are
  absent from its removed lines. The PR is included when each one occurs in the
  served (minified) file at least as often as in the file at the merge commit.
  Comments are stripped from the merge file only, by a tokenizer that skips
  string, template, and regex literals; the served file is counted as served.
  A token absent from the merge file is ignored. A file with no distinctive
  token left is `unknown` (never `included`), and any `unknown` file makes the
  PR `unknown` unless another file is `not-included`.
- **Image tags to commits**: an env slot gives image tags only. The skill walks
  devops `docker/tags` down (at most 40 versions per start) until an entry
  with the same name and tag appears. That entry's components carry the
  commits. It starts from devops' newest container and newest official build
  for the tag's branch, the one on the tag's version line first: after a
  release-line rollover (newest container 11.7.0100.0001) an env on
  11.6.1200.* is found from the official build 11.6.1200.0146. An EKS slot's
  `spec.buildNumber` is the only start. A version devops cannot read (HTTP
  500 for an unknown version) is skipped and listed in `walkSkipped`; five
  in a row stop the walk. `--container <ver>` reads that version directly.
  Transient devops failures (other 5xx, network errors) are retried 3 times
  with backoff; the unknown-version 500 is not. When no container lists the
  env's exact tag (an env built between two containers), the newest
  same-branch, same-line build below it stands in, recorded as
  `evidence.nearestBelow`: it can prove `included` (the deployed build is
  newer), never `not-included`, which becomes `unknown`.
- **iOS**: `--ios-app` reads a `.app` directly. `--ios-device` finds
  `com.microstrategy.ipad` on that simulator. A booted device answers through
  `simctl get_app_container`. On a shut-down device the skill reads the bundle
  directory, so it never boots, installs, or launches anything.

### Verdicts and next action

Each PR gets `included`, `not-included`, or `unknown`, with its `method` and
evidence (merge SHA, deployed commit or token counts, compare status, and
source URLs). A key is `included` only when every PR is included.

When something is missing, `check` also evaluates the newest build: the latest
container for the resolved branch (devops `version/official/latest`) and the
newest iOS build fetched by `mobile-app` (`output/mobile-builds/ios/<branch>/latest`).

| Condition | nextAction |
|---|---|
| every PR included | `VERIFY` |
| a mobile PR is missing from the installed app but present in the latest fetched build | `INSTALL_APP` (hint: `mobile-app ios-install`) |
| the env lacks it and the latest container has it | `AWAIT_ENV_UPGRADE`: wait for the env's scheduled upgrade (the default). The hint prints only the plan command (`upgrade` without `--allow-upgrade`); an on-demand upgrade requires owner approval |
| no build has it yet | `WAITING_FOR_BUILD`: re-check later; do **not** mark the ticket blocked |
| a merged PR has no build evidence by design (`ui` route: productstrings) | `CONFIRM_IN_UI`: confirm each changed string in the served UI (new text shown, old text gone). That UI check is the inclusion proof; do **not** mark the ticket blocked |
| evidence is missing, or a PR is not merged | `UNKNOWN`: `missing[]` says which evidence (an unmerged PR reads `PR not merged`) |

When PRs disagree, the key's action follows this precedence:
`WAITING_FOR_BUILD` > `UNKNOWN` > `AWAIT_ENV_UPGRADE` > `INSTALL_APP` > `CONFIRM_IN_UI` > `VERIFY`.
The printed hint still lists every distinct per-PR action (after the winner,
as `| also <ACTION>: ...`), so an env upgrade and an app install both show.

**Metadata update.** A binsource PR that adds or bumps
`INCREMENTAL_UPDATE="<ver>"` in a `*.PDS` file carries
`requires: { metadataUpdate: "<ver>", files }`, and the result lists every
such PR in a top-level `requires[]`. The hint and the text report say so
whatever the next action is: the new properties exist in a project only after
"Update Metadata" to that version, a container upgrade does not run it, and
admin-rest drops project settings the metadata does not define. `nextAction`
is not changed, because the skill cannot read an env's metadata version. A
`*.PDS` file whose patch GitHub omits (large diff) makes it
`requires.unknown`, never silently absent.

If the target and the latest container run the same image tag, the latest
verdict reuses the target's verdict (`sameBuild: true`). A mojojs PR that is
missing from the env, when the latest container ships a different web-dossier,
is `UNKNOWN`: a container that is not deployed has no served files to
fingerprint.

### Output and exit codes

The result goes to stdout as text, or as JSON (schema
`build-inclusion/check/v1`) with `--json`. With `--key` it is also written to
`output/build-inclusion/<KEY>/inclusion.json` at the primary checkout
(`QA_SKILLS_MAIN_ROOT` overrides).

| Exit | Meaning |
|---|---|
| 0 | decision made (any nextAction) |
| 1 | usage or config error (bad flags, missing slot keys) |
| 3 | an evidence read failed (ssh, gh, devops, curl, plutil). The result is still printed, and the failing PRs carry `error`. |

## `upgrade`

```
upgrade --env <SLOT> --version <container-version|latest> [--branch <branch>] [--allow-upgrade]
```

Without `--branch`, the plan stays on the branch the env already runs (read
from its image tags, like `check`). If that read fails, the verb exits 1 and
asks for `--branch`. An EKS upgrade to an explicit build needs no branch.

The default is to wait for the env's own scheduled upgrade. Without
`--allow-upgrade` the verb prints the plan and exits **4**. An on-demand
upgrade requires the env owner's approval: never pass `--allow-upgrade` on your
own because `check` said `AWAIT_ENV_UPGRADE`.

- **k3s/local MCP**: env_manage `POST /environment/version` with `env_ip`,
  `env_user`, and `env_pwd` from the slot, plus `branch`, `version`,
  `verbose=false`, and `wait=false`, then a poll hint for `GET /environment/`.
  The API takes the password as a query parameter, so every printed URL shows
  `env_pwd=***`.
- **EKS**: `bash skills/eks-env/scripts/apply-jfrog-images.sh <alias> --build <ver>`,
  or `--branch <branch>` when the version is `latest`.

## Limits

- Inclusion is a code-ancestry test. It says nothing about metadata or
  configuration state: an `included` PR whose property set needs a metadata
  update (see `requires`) is still invisible until the env's metadata is
  updated.
- The `pin` route trusts that the pinned admin-rest build was the newest one
  when the bump landed. If admin-rest builds failed for more than 6 hours
  before a bump, a PR merged in that window can read `included` while
  missing.
- Image tags come from the requested spec (the k3s deployment/statefulset
  template, or EKS `spec.imageTags`), not from running pods. During a rollout
  the requested tag may not be running yet, so right after an upgrade check pod
  readiness and `GET /api/status` (`isIServerConfigured`) before trusting an
  `included`.

## Env slots

Set these in `.env` (see `.env.example`). `<SLOT>` is the `--env` value in
upper case, with dashes written as underscores.

| Key | Use |
|---|---|
| `QA_ENV_<SLOT>_KIND` | `k3s` or `eks` |
| `QA_ENV_<SLOT>_HOST`, `_SSH_USER`, `_SSH_PASS` | k3s: `sshpass -e ssh` reads `deploy,sts` images through `sudo kubectl`. The password goes through `SSHPASS` and ssh stdin, never argv. |
| `QA_ENV_<SLOT>_NAMESPACE` | k3s namespace (default `microstrategy`) |
| `QA_ENV_<SLOT>_EKS_ALIAS` | eks: alias resolved by `skills/eks-env/scripts/resolve-ns.sh`. Reads `spec.imageTags` and `spec.buildNumber`. |
| `QA_ENV_<SLOT>_LIBRARY_URL`, `_PROXY` | Library base URL for the mojojs fingerprint, and an optional HTTP proxy (handed to curl as `HTTPS_PROXY`/`HTTP_PROXY` in its environment, never argv) |
| `QA_ENV_<SLOT>_ENV_MANAGE_URL` | env_manage base (default `http://10.23.35.208:8073`) |

## Layout

- `scripts/cli.mjs`: entry. `scripts/lib/*.mjs` holds the pure core: routes,
  verdicts, fingerprint, container walk, plans, and rendering.
- `scripts/lib/io/*.mjs`: I/O edges (gh, devops, ssh/kubectl, plutil/simctl,
  curl, output). Each takes an injected runner or fetch.
- `scripts/test/`: vitest, mirroring `scripts/lib/`.
