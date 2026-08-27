# What does CI-green mean for the Tracer suite?

Type: grilling
Status: resolved
Blocked by: 05, 07, 09

## Question

Which Jenkins build of the CI job destination counts as the CI exit gate?

Last build SUCCESS? The XML suite all passing? Allowed retries (`MaxRetry`)? Must Allure exist?

[What is the multi-repo branch and PR convention?](09-multi-repo-branch-and-pr.md) already chose **branch-first**: stored job `Branch` stays `m2021`; proving-run trigger passes `--params '{"Branch":"BCED-5250-item-info-description"}'`; CI-green does **not** wait for the web-dossier PR to merge. This ticket owns pass/fail of that build, not whether to use the WDIO branch.

The skill triggers via `skills/jenkins` `--ci web_dossier_ci`. It does not create the job.

Harness facts: [11-ci-green-facts.md](../research/11-ci-green-facts.md).

## Answer

CI-green is **this proving-run POST's queue item** on the named CI job destination becoming Jenkins `SUCCESS` with the tracer suite identity on that build's ParametersAction. [ADR 0032](../../../docs/adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md). Not `lastSuccessfulBuild`. Not Allure. Not console `👉✅`.

Groovy already runs `npm run regression-CI -- --xml=specs/regression/config/$ConfigFile … --tcList='$tcList'`. The skill does not invent a second CI command and does not change `libraryTest/Jenkinsfile_web.groovy`.

**Trigger** (`jenkins.mjs --ci web_dossier_ci build --job "<destination>" --params '…'`):

```json
{
  "Branch": "BCED-5250-item-info-description",
  "Tester": "<eligible Automation user>",
  "TestURL": "<resolved Automation environment URL>",
  "Password": ""
}
```

Do not pass `ConfigFile` or `tcList` (stored job default + `ci_job` halt-checklist). Later features: `Branch` = `<FEATURE>-<suite-slug>`. Never write a non-empty password into artifacts.

**Identity.** Follow **this POST's** queue item (`Location` header → executable → build number). A leftover sibling on the same WDIO branch is not this run's gate. Do not use `jenkins.mjs` `queue.items[0]` (global queue, no wait). Implementation may keep the queue URL from `Location`.

**Wait.** Once that executable exists, poll until it is terminal (`building=false` and `result` set). Queue time counts. No skill-side cap on a queued or running match. Fail `ci_run` only if this trigger never produces that executable.

**Green.** All of:

- Jenkins `result === SUCCESS` (not `FAILURE` / `UNSTABLE` / `ABORTED` / still-building)
- ParametersAction `Branch` = the WDIO branch
- ParametersAction `ConfigFile=ItemInfo_Description.config.xml`
- ParametersAction `tcList` empty or absent

`Tester` / `TestURL` / `Password` are passed at trigger; they are not extra pass-bar fields. A spec that fails then passes under `regression-CI` `RETRY=2` (`specFileRetries`; console `run_1`/`run_2`/`run_3`) is still green. Jenkins `MaxRetry` is a no-op (separate `sh`).

**Not green / not a second gate.** Allure HTML+zip (present on FAILURE). Console `👉✅` (that is local-green). `lastSuccessfulBuild` (live CustomApp lastSuccessful #2385 vs lastCompleted #2396 FAILURE).

**Red.** One trigger; do not retrigger. `ci_run` fails; `pr` already ran; `finalize` stays `not_run`. No halt site on `ci_run` (halt sites stay `inputs` / `bind` / `plan` / `ci_job`). Operator re-invokes the skill for another proving build.

## Comments

### Round 1 (agreed)

- **Which build:** This proving run's own triggered build on the named CI job destination. Identify it as a new build whose ParametersAction `Branch` is the WDIO branch. Not `lastSuccessfulBuild` (live CustomApp lastSuccessful #2385 vs lastCompleted #2396 FAILURE). Not `lastCompletedBuild` of an unrelated rebuild. Do not trust `jenkins.mjs` `queue.items[0]` (global queue, no wait).
- **Job result:** `SUCCESS` only. `FAILURE` / `UNSTABLE` / `ABORTED` / still-building are not green.
- **Pass bar:** `result=SUCCESS` and that build's ParametersAction has `Branch` = WDIO branch, `ConfigFile=ItemInfo_Description.config.xml`, empty `tcList`. Do not parse `👉✅`. Do not require Allure (HTML+zip exist on FAILURE).
- **Retries:** Pass-after-`RETRY=2` (`regression-CI` `specFileRetries`) is green. Do not change Groovy. Jenkins `MaxRetry` is a no-op. Local `RETRY=0` stays a `local_run` fact.
- **Trigger params besides `Branch`:** Pass `Tester` = eligible Automation user, `TestURL` = resolved Automation environment URL, `Password` empty. Do not pass `ConfigFile` or `tcList` (stored job default + halt-checklist). CI-green still asserts `ConfigFile`/`tcList` on the completed build.

### Round 2 (agreed)

- **Wait:** Once the matching build exists, poll until it is terminal (`building=false` and `result` set). Queue time counts; no skill-side cap on a queued or running match. Fail `ci_run` only if this trigger never produces a matching build.
- **Retry policy:** One trigger. That build is the gate. Do not retrigger Jenkins. `ci_run` fails on non-SUCCESS; `finalize` stays `not_run`; no new halt site. Operator re-invokes the skill for another proving build.

### Round 3 (agreed)

- **Identity:** The gate is the executable this POST enqueued (Jenkins `Location` / that queue item → build number). A leftover sibling on the same WDIO branch is not this run's gate. Today's `jenkins.mjs` `queue.items[0]` is not that; implementation may keep the queue URL from `Location`.
