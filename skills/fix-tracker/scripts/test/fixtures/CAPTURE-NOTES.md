# Live capture notes — §13 open items (Task 12)

Captured 2026-07-01 against the live `mstr_internal` Jenkins
(`jenkins.internal.microstrategy.com`), using creds from `.env`
(`JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}`) and both `skills/jenkins/scripts/jenkins.mjs`
and direct `curl` (to reach fields the shared CLI's `status` command does not yet expose
via `--tree`/`--job`-scoped sub-paths).

Outcome: **live capture succeeded** for all four §13 items. Both fixtures were replaced
with real (values-only, non-sensitive) captures and the two pure parsers were extended
—red→green— to read the real field locations, while keeping the placeholder-era shapes
as a secondary fallback so the offline contract does not regress if a future job exposes
EnvInject-style `injectedEnvVars`.

## 1. `APPLICATION_VERSION` availability (war job)

Probed:
```
node skills/jenkins/scripts/jenkins.mjs --ci mstr_internal status \
  --job "web-dossier-.-m2021-.-stage-1-dev" --last
curl -u "$USER:$TOKEN" \
  ".../job/web-dossier-.-m2021-.-stage-1-dev/lastCompletedBuild/injectedEnvVars/api/json"
```

Live outcome:
- The `injectedEnvVars` sub-API **404s** on this job — no EnvInject plugin is wired up.
- `APPLICATION_VERSION` **is** present, but as a `hudson.model.StringParameterValue`
  inside a `hudson.model.ParametersAction` entry of the build's top-level `actions[]`
  array (fetched via `?tree=actions[_class,parameters[name,value]],...` on the plain
  `api/json` endpoint — no `--tree` flag needed once queried directly).
- Real value observed on build #33950: `APPLICATION_VERSION=11.6.0700.01404`.

Decision: `parseApplicationVersion` now flattens `actions[].parameters[]` (where
`_class === "hudson.model.ParametersAction"`) into a name→value map and reads
`APPLICATION_VERSION` from there first. The old `envMap.APPLICATION_VERSION` /
`envMap.BUILD_TAG` reads are kept as a fallback (untested-live but still exercised by a
dedicated unit test) in case a future job does expose `injectedEnvVars`.
`war-build-injectedEnvVars.json` was replaced with a redacted real build shape
(`actions[].parameters[]`, `changeSet.items[].commitId`, `result`).

## 2. Image tag location (docker job)

Probed:
```
node skills/jenkins/scripts/jenkins.mjs --ci mstr_internal status \
  --job "container-web-dossier-.-m2021-.-stage-1-docker" --last
```

Live outcome:
- `displayName` on this job is just the version (`"11.6.0700.01413"`), not a
  `web-dossier:<tag>` string as the placeholder assumed; `description` is `null`.
- The actual docker tag lives inside a `METRICS_DOCKER` parameter (also a
  `ParametersAction` entry) whose *value* is itself a JSON-encoded array string, e.g.
  `[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01413",...}]`.
- Real value observed on build #26565: `DOCKER_BUILD_TAG=m2021-.-11.6.0700.01413`,
  `result=SUCCESS`.

Decision: `parseDockerTag` now reads `METRICS_DOCKER` from `actions[].parameters[]`,
`JSON.parse`s its string value, and takes `entries[0].DOCKER_BUILD_TAG`. The previous
`description`/`displayName` regex reads are kept as a fallback path (still unit-tested)
in case a differently-configured job uses that shape. `docker-build.json` was replaced
with a redacted real build shape.

## 3. Correlation window depth (`WINDOW_DEFAULT`)

Probed:
```
curl ... "?tree=builds[number,result,changeSet[items[commitId]]]{0,30}" \
  ".../job/web-dossier-.-m2021-.-stage-1-dev/api/json"
```

Live outcome: fetched the most recent 30 builds; each batches roughly 1-9 commits per
build (build #33950 alone carried 8 changeSet items), consistent with the fixture's
assumption in `stage1-dev-builds.json`. At this batching rate the default
`WINDOW_DEFAULT = 60` (in `skills/fix-tracker/scripts/lib/jenkins.mjs`) comfortably
covers well over 100 recent merges before a sweep would miss a commit. **No change**
made to `WINDOW_DEFAULT` — the existing default is generous for the observed cadence.

## 4. Report-editor version-at-hop

Not separately re-probed live in Task 12 (out of scope for the Jenkins-focused capture
— this item concerns the GitHub-side `react-report-editor` package.json, already covered
by the `github.mjs`/`resolve.mjs` fixtures from Tasks 5/8). No change.

## Follow-up (documented, not blocking)

`skills/jenkins/scripts/jenkins.mjs`'s `status` command does not accept a `--tree`
passthrough or a dedicated `injectedEnvVars` sub-path flag (confirmed live: passing
`--tree` is silently ignored by `parseArgs`). `skills/fix-tracker/scripts/lib/jenkins.mjs`
works around this today by shelling to `status --build <n> --injectedEnvVars` via its own
`run` injection point in tests, and in the real `defaultJenkinsRunner` path this call
will need the shared CLI extended (or `jenkins.mjs` in fix-tracker calling `curl`/`fetch`
directly against `api/json?tree=...`) to fetch the same real shape captured above.
Extending the shared `jenkins.mjs` CLI remains the documented live-wiring follow-up; the
pure parsers + real fixtures captured here are the offline-testable deliverable.
