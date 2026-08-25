# CI-green (Tracer)

The gate is **this proving-run POST's** queue item on the named CI job destination.
Identify it from the Jenkins `Location` / `queueUrl` returned by that POST, then
`queue-item --url` until an executable exists. Do not use `lastSuccessfulBuild`,
`lastCompletedBuild`, `queue.items[0]`, or a leftover sibling on the same WDIO branch.

**One trigger.** Never retrigger. Persist `ci_trigger.json` (`queueUrl`, `job`,
optional `buildNumber`) so a crash-window resume does not POST again.

Trigger (`jenkins.mjs --ci web_dossier_ci build --job "<destination>" --params '…'`):

```json
{
  "Branch": "BCED-5250-item-info-description",
  "Tester": "<eligible Automation user>",
  "TestURL": "<resolved Automation environment URL>",
  "Password": "",
  "ExtraArgs": ""
}
```

Do not pass `ConfigFile` or `tcList`. Stored job defaults plus the `ci_job`
must-match carry those. `ExtraArgs` is required so the Jenkinsfile Binding has
`ExtraArgs` (empty string is enough). Poll `status --job --build` until
`building === false` and `result` is set. Queue time counts. No skill-side
timeout cap.

Stored ConfigFile is snapshotted at POST time. Jenkinsfile `properties {}`
rewrites the job default afterward, so `job --job` after the run is not identity.
Details: [proving-run-blockers.md](proving-run-blockers.md).

**Green:** `result === SUCCESS` and that build's ParametersAction has
`Branch` = `BCED-5250-item-info-description`,
`ConfigFile` = `ItemInfo_Description.config.xml`, and `tcList` empty or absent.

`Tester` / `TestURL` / `Password` / `ExtraArgs` are trigger fields, not pass-bar
fields.

**Not green:** `FAILURE` / `UNSTABLE` / `ABORTED` / missing result / still
building / wrong ParametersAction identity. Do not parse console marks. Do not
require Allure (present on FAILURE too).

**CI-red:** `ci_run` fails (exit 3). No `HALT_REASON:`. No second POST. Do not
finalize.
