# CI-green

The gate is **this POST's** queue item on the named CI job destination.
Identify it from the Jenkins `Location` / `queueUrl` returned by that POST, then
`queue-item --url` until an executable exists. Do not use `lastSuccessfulBuild`,
`lastCompletedBuild`, `queue.items[0]`, or a leftover sibling on the same branch.

**One trigger.** Never retrigger. Persist `ci_trigger.json` (`queueUrl`, `job`,
optional `buildNumber`) so a crash-window resume does not POST again.

Trigger (`jenkins.mjs --ci` with the configured CI label / `defaults.ci_label`):

```json
{
  "Branch": "<contract ci.head>",
  "Tester": "<primary automation user>",
  "TestURL": "<resolved Library URL>",
  "Password": "",
  "ExtraArgs": ""
}
```

Do not pass `ConfigFile` or `tcList`. Stored job defaults plus the `ci_job`
must-match carry those.

## ExtraArgs Binding

The Jenkinsfile reads bare `ExtraArgs`, not `params.ExtraArgs`.
`buildWithParameters` with a subset omits unspecified empty defaults from the
build Binding. The trigger POST includes `ExtraArgs: ""` so the Binding has
`ExtraArgs` (empty string is enough).

Poll `status --job --build` until `building === false` and `result` is set.
Queue time counts. No skill-side timeout cap.

## Jenkinsfile `properties {}` ConfigFile reset

Stored ConfigFile is snapshotted at POST time. Jenkinsfile `properties {}`
rewrites the job default afterward, so `job --job` after the run is not identity.
`ci_job` must-match and the first POST need stored ConfigFile equal to the
contract config basename at trigger time. Identity is this build's
ParametersAction, not the job after the run.

**Green:** `result === SUCCESS` and that build's ParametersAction has
`Branch` = contract `ci.head`,
`ConfigFile` = the contract config basename (`ci.config_file`), and `tcList`
empty or absent.

`Tester` / `TestURL` / `Password` / `ExtraArgs` are trigger fields, not pass-bar
fields.

**Not green:** `FAILURE` / `UNSTABLE` / `ABORTED` / missing result / still
building / wrong ParametersAction identity. Do not parse console marks. Do not
require Allure (present on FAILURE too).

**CI-red:** `ci_run` fails (exit 3). No `HALT_REASON:`. No second POST. Do not
finalize.
