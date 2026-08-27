# CI-green facts (LibraryWeb leaf jobs)

Inspected 2026-08-24. Sources: `libraryTest/Jenkinsfile_web.groovy`, `tests/wdio/package.json` / `wdio.conf.ts` / `selectTC.ts`, `skills/jenkins/scripts/jenkins.mjs`, live `LibraryWeb_CustomApp_Pipeline` on `web_dossier_ci`. Did not trigger a build.

## What Jenkins actually gates on

`Jenkinsfile_web.groovy` Test `sh` runs:

```
npm run regression-CI -- --xml=specs/regression/config/$ConfigFile \
  --baseUrl=$TestURL \
  --params.credentials.username=$Tester \
  --params.credentials.password=$Password \
  … --tcList='$tcList' …
```

No `catchError` / `unstable`. JUnit publisher is commented out. WDIO non-zero → Pipeline `ERROR: script returned exit code 1` → `Finished: FAILURE`. WDIO zero → `success` post → `SUCCESS`.

Live CustomApp last 15: 2385 SUCCESS, then 2386–2396 all FAILURE. **No UNSTABLE** in loaded history.

## lastSuccessful is stale

`LibraryWeb_CustomApp_Pipeline` at inspection: `lastBuild` / `lastCompletedBuild` = **#2396 FAILURE**; `lastSuccessfulBuild` = **#2385 SUCCESS**. Using lastSuccessful would credit an 11-build-old CustomApp run, not the proving-run trigger.

## Allure exists on red builds

`post { always { allure …; archiveArtifacts 'tests/wdio/reports/allure-raw/**/*' } }`. Failure #2396 still generated Allure HTML, created `allure-report.zip`, and archived 272 allure-raw files. Allure presence is not a pass signal.

## Retries

`npm run regression-CI` is `cross-env RETRY=2 MAX_INSTANCES=2 HEADLESS=1` (`specFileRetries`). Console on #2396 shows `run_1` / `run_2` / `run_3` and `6 retries`. A spec that passes on a later run is a pass.

Groovy `sh "export RETRY=${MaxRetry}"` is a **separate** `sh` from the npm line; the export does not apply. Job param `MaxRetry=3` is a no-op. Do not change Groovy for the tracer (reuse standing file).

## Suite identity lives on ParametersAction

Build #2385 and #2396 both recorded `Branch=m2021`, `ConfigFile=CustomApp.config.xml`, `tcList=` (empty), `Tester=app`, `TestURL=https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`.

`selectTC` treats empty `tcList` as falsy, so `--tcList=''` still uses XML. A **non-empty** `tcList` replaces the ConfigFile.

`bail: 0` still fails the WDIO process if any spec file fails after retries. CustomApp #2396: `Spec Files: 5 passed, 6 retries, 3 failed, 8 total` → FAILURE. Jenkins SUCCESS means the whole XML passed, not “at least one TC”.

A SUCCESS on the wrong `ConfigFile` (copy-source CustomApp) would still be Jenkins-green without the tracer TCs.

## How the skill can observe

`jenkins.mjs build` POSTs `buildWithParameters` and prints `queue.items[0]` from the **global** queue — not this job’s queue item, and it does not wait. `status --last` is lastCompleted, not “the build we triggered”. Identify the proving-run build by polling the destination job until a new build exists whose ParametersAction `Branch` is the WDIO branch, then wait for `result`.

`status --build N` returns Jenkins `result`. `console` can show `👉✅` / WDIO summary, but `MAX_INSTANCES=2` interleaves worker logs.
