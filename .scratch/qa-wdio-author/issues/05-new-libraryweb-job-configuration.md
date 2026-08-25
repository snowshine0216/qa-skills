# How is a new LibraryWeb job configured once the operator copies it?

Type: research
Status: resolved
Blocked by:

## Question

After the operator copies a job on `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci`) to a CI job destination they name, which fields must be set so `npm run regression-CI -- --xml=specs/regression/config/$ConfigFile` runs the new suite?

`libraryTest/Jenkinsfile_web.groovy` interpolates `ConfigFile`, `Team`, `Owner`, `Email` but does not declare them in `parameters {}`. Where do those live on a real job? What halt-checklist is sufficient (job name, scriptPath, ConfigFile, TestURL, Tester, Branch)?

Confirm the qa-skills jenkins skill can trigger `build --job` and cannot create the job as a first-class verb. Reuse `libraryTest/Jenkinsfile_web.groovy`; do not invent a new Groovy file unless a primary source requires it.

Sources: `/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest/`, sibling MultiJobs, `skills/jenkins/SKILL.md`.

## Answer

After the operator copies a **leaf** LibraryWeb job (e.g. `LibraryWeb_CustomApp_Pipeline`, not the MultiJob) to a named destination on `web_dossier_ci`, the halt-checklist of **job name, scriptPath=`libraryTest/Jenkinsfile_web.groovy`, ConfigFile, TestURL, Tester, Branch** is sufficient. `ConfigFile`/`Team`/`Owner`/`Email` are extra `StringParameterDefinition`s on the job (Configure → parameterized), not in the Groovy `parameters {}`. Copy keeps the source XML so **ConfigFile is the field that must change**. The jenkins skill can `build --job` and has no create/copy verb; no new Groovy file is required. Live controller was authenticated; UI copy itself was not exercised.

Findings: [05-new-libraryweb-job-configuration.md](../research/05-new-libraryweb-job-configuration.md) on `research/qa-wdio-author-05-jenkins-job` (`c55a8bc5ab19e3b78585d2b887a8306ed74bb761`).
