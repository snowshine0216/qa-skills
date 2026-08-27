# CI-green is this trigger's SUCCESS plus suite identity

qa-wdio-author's [[CI-green]] gate is the Jenkins executable **this proving-run POST** enqueued on the named [[CI job destination]], not `lastSuccessfulBuild`. That build is green iff `result === SUCCESS` and its ParametersAction has `Branch` = the [[WDIO branch]], `ConfigFile` the tracer XML, and empty `tcList`. Allure and console `👉✅` are inspection; local-green already required the five `👉✅`. See [What does CI-green mean for the Tracer suite?](../../.scratch/qa-wdio-author/issues/11-ci-green-definition.md).

## Considered Options

- `lastSuccessfulBuild` SUCCESS — rejected: live `LibraryWeb_CustomApp_Pipeline` lastSuccessful was #2385 while lastCompleted was #2396 FAILURE.
- SUCCESS plus five console `👉✅` (local-green parity) — rejected: Jenkins SUCCESS already means the whole XML passed after `specFileRetries`; the false-green is the wrong `ConfigFile`, which is on ParametersAction. `MAX_INSTANCES=2` interleaves console.
- Allure HTML must exist — rejected: `post { always }` generates Allure on FAILURE too.
- Jenkins SUCCESS alone — rejected: a copy still running `CustomApp.config.xml` would be green without the tracer.
- `RETRY=0` on CI / Groovy change — rejected: reuse `libraryTest/Jenkinsfile_web.groovy`; `npm run regression-CI` `RETRY=2` is standing. Jenkins `MaxRetry` is a no-op (separate `sh`).

## Consequences

- Follow this POST's queue item (`Location` header → executable). Do not use `jenkins.mjs` `queue.items[0]` (global queue). Do not take "first newer build whose `Branch` matches" (re-author can leave a sibling queued on the same [[WDIO branch]]).
- Trigger `--params` also passes `Tester` (eligible Automation user), `TestURL` (resolved Automation environment), `Password` empty, and `ExtraArgs` empty (Jenkinsfile Binding). Those are not extra pass-bar fields. Do not pass `ConfigFile` or `tcList` (stored job default + halt-checklist). After the pipeline `properties {}` block runs, stored ConfigFile reverts to the Jenkinsfile default; identity is this POST's ParametersAction.
- One trigger. Do not retrigger. Non-SUCCESS fails `ci_run`; `finalize` stays `not_run`; no halt site on `ci_run`.
- Poll until that build is terminal. Queue time counts. No skill-side cap on a queued or running match.
