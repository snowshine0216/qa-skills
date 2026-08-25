# How is a new LibraryWeb job configured once the operator copies it?

Primary sources: `libraryTest/Jenkinsfile_web.groovy`, sibling MultiJobs in `application_jenkins_configfile`, `skills/jenkins/SKILL.md` + `jenkins.mjs`, live `web_dossier_ci` (Jenkins 2.566 at `http://tec-l-1081462.labs.microstrategy.com:8080/`) via `jenkins.mjs groovy` / `jobs`. Inspected 2026-08-24. Did not create or trigger a job.

## Halt-checklist fields

Copy a **leaf** LibraryWeb pipeline (example: `LibraryWeb_CustomApp_Pipeline`), not the MultiJob. After the operator names the CI job destination, halt until these are confirmed on the copied job:

| Field | Where it lives | Why it is on the halt |
|---|---|---|
| **Job name** | Copy destination name | The skill only triggers `build --job`; it cannot create the job. |
| **scriptPath** | Pipeline definition (`CpsScmFlowDefinition.scriptPath`) | Must be `libraryTest/Jenkinsfile_web.groovy`. A MultiJob copy is `Jenkinsfile_Library_Customapp_Multijob.groovy`. A Report copy is `libraryTest/Jenkinsfile_web_report.groovy` and interpolates `specs/regression/config/reportEditor/$ConfigFile`. |
| **ConfigFile** | Extra job parameter (not in the Groovy `parameters {}`) | Selects `--xml=specs/regression/config/$ConfigFile`. Copy keeps the source suite XML; this is the field that **must** change. |
| **TestURL** | Jenkinsfile parameter | Automation environment Library URL. Copied default on CustomApp leaf jobs is `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`. |
| **Tester** | Jenkinsfile parameter | Automation user. Copied default is `app`; still halt-confirm (skill has no username default). |
| **Branch** | Jenkinsfile parameter | `web-dossier` git branch for the GetCode stage. Copied default is `m2021`. |

That six-field checklist is **sufficient** for `npm run regression-CI -- --xml=specs/regression/config/$ConfigFile` to run the new suite, provided the copy source was already a leaf job using `libraryTest/Jenkinsfile_web.groovy`.

Keep-as-copied (not required to change for the npm command to execute):

- **Team / Owner / Email** — extra job parameters; copy preserves source values (`CT-Applications-CTC` / `Yin,Xue` / `xuyin@microstrategy.com` on the CustomApp family). Used by `--save2DB.team/owner` and `emailext … to: "${params.Email}"`.
- SCM: `https://github.com/mstr-tech/application_jenkins_configfile.git` branch `*/master`.
- Other Jenkinsfile parameters (`HEADLESS=1`, `NodeVersion=v24.14.0`, `envID=u6btx`, credentials, `TOLERANCE`, `MaxRetry`, `tcList`, …).
- Agent label `web` is in the Groovy, not a job-config field.

Trigger-time (not job-copy fields, but the build will interpolate them):

- **Password** — Jenkinsfile parameter; Groovy default is empty. Last CustomApp build received it via ParametersAction. Pass it at `build --job` if the copied default is empty; never write it into artifacts.
- **MSTR_PLATFORM_VERSION** — Jenkinsfile parameter with empty default on the leaf job. MultiJob fills it; a standalone `build --job` without `--params` leaves it empty. Suite still runs; build description / `--save2DB.buildNumber` will be blank.

Do **not** copy `LibraryWeb_CustomApp_Multijob` (scriptPath `Jenkinsfile_Library_Customapp_Multijob.groovy`; it fans out to existing children and does not pass `ConfigFile`).

## Where ConfigFile / Team / Owner / Email actually live

They are **not** in `libraryTest/Jenkinsfile_web.groovy` `parameters {}`. That block declares `TestURL`, `Tester`, `Password`, `webServerUsername`, `webServerPassword`, `DBUrl`, `TOLERANCE`, `testSet`, `Branch`, `envID`, `MSTR_PLATFORM_VERSION`, `postExecutionResults`, `tcList`, `HEADLESS`, `MaxRetry`, `NodeVersion`, `addsIn`, `ENABLE_TEST_THIRD_PARTY_COOKIE_PHASEOUT` only.

The Groovy still interpolates `$ConfigFile`, `'$Team'`, `'$Owner'`, and `"${params.Email}"` in the Test `sh` and post `emailext`. On a real job those four are extra `hudson.model.StringParameterDefinition` entries on the job’s `hudson.model.ParametersDefinitionProperty` (Configure → This project is parameterized). They are not EnvInject (`EnvInjectJobProperty.present=false`), not `EnvironmentVariablesNodeProperty`, and not global env (global keys are JFrog-related only).

Live defaults on five CustomApp-family leaf jobs, all with `scriptPath=libraryTest/Jenkinsfile_web.groovy`:

| Job | ConfigFile default |
|---|---|
| `LibraryWeb_CustomApp_Pipeline` | `CustomApp.config.xml` |
| `LibraryWeb_CustomAppNotification_Pipeline` | `CustomAppNotification.config.xml` |
| `LibraryWeb_CustomPalettes_Pipeline` | `CustomPalettes.config.xml` |
| `LibraryWeb_CustomApp_CustomizedEmail_Pipeline` | `CustomAppCustomizedEmail.config.xml` |
| `LibraryWeb_CustomApp_Bookmark_Pipeline` | `CustomAppBookmark.config.xml` |

Team/Owner/Email defaults were the same on all five. `LibraryWeb_CustomApp_Pipeline` last build #2396 ParametersAction included `ConfigFile=CustomApp.config.xml` even though `Jenkinsfile_Library_Customapp_Multijob.groovy` does not pass `ConfigFile`/`Team`/`Owner`/`Email` into `jobUtils.runJobWithRetry` — the child job default is what the suite uses.

`ConfigFile` is the XML basename under `web-dossier/tests/wdio/specs/regression/config/` (confirmed `CustomApp.config.xml` exists there). The npm line is:

```
npm run regression-CI -- --xml=specs/regression/config/$ConfigFile \
  --baseUrl=$TestURL \
  --params.credentials.username=$Tester \
  …
```

Dozens of other leaf jobs share the same Groovy (`Alert_CreateAlert`, `LibraryWeb_Collab_E2E`, `LibraryWeb_CustomApp_*`, `LibraryWeb_PPTAddsin_WDIO_Pipeline`, …). That is why ConfigFile is per-job, not in the Jenkinsfile.

## jenkins skill can / cannot

**Can** trigger: `jenkins.mjs --ci web_dossier_ci build --job "<destination>"` and optionally `--params '<json>'`. Documented in `skills/jenkins/SKILL.md`; implemented as POST `/job/…/build` or `/buildWithParameters`. `COMMANDS` in `jenkins.mjs` is `jobs`, `build`, `status`, `console`, `stop`, `queue`, `nodes`, `artifacts`, `groovy`. Usage example in SKILL.md is exactly `build --job "LibraryWeb_CustomApp_Pipeline"`.

**Cannot** create or copy a job as a first-class verb. No `create`, `copy`, `createItem`, or Job DSL command in SKILL.md or `jenkins.mjs`. `groovy` is Script Console only (used for this inspection); it is not a create-job API.

Operator copies in the Jenkins UI; the skill waits on the halt-checklist, then triggers `build --job`.

## Whether a new Groovy file is required

**No.** Live leaf jobs already set `scriptPath=libraryTest/Jenkinsfile_web.groovy` against `application_jenkins_configfile.git` `*/master`. The per-suite discriminator is the extra `ConfigFile` parameter. Reuse that Groovy; do not add a new file.

## What was not verified against the live controller

- Jenkins UI “Copy from” click-path (no job was copied).
- Whether a *fresh* copy’s first successful Pipeline run would drop extra parameters not listed in the Jenkinsfile `parameters {}`. Empirically they survive on jobs with thousands of builds (#2396 on CustomApp); not proven for a brand-new destination.
- Whether `build --job` without `--params` succeeds on a parameterized job (`/build` vs `/buildWithParameters`). Did not trigger.
- Copied `Password` default (redacted). Jenkinsfile default is empty.
- Whether `BuildBlockerProperty` / `ThrottleJobProperty` / `isEngineerBranch` (present on some leaf jobs only) need edits.
- Agent `web` capacity at trigger time.
- Exact tracer XML filename (authored later); only that `ConfigFile` must be that basename.
