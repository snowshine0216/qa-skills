# qa-wdio-author: Library WDIO from a QA plan

Label: `wayfinder:map`

## Destination

A working `qa-wdio-author` skill in this repo that authors Library WDIO from a QA plan into `web-dossier/tests/wdio`, with the whole run visible on the run dashboard, and a BCED-5250 Tracer suite that has passed locally and on a CI job destination the operator names. The skill opens PRs (web-dossier, and jenkins-config only if a Groovy file must change); the operator merges. The map carries implementation through that gate.

## Notes

- Domain: `qa-wdio-author`. Use `CONTEXT.md` terms: Automation environment, Feature test environment, Automation user, Automation ineligible user, Bind map, Automation plan, Tracer suite, CI job destination, WDIO branch, TC title prefix, Description restore. See [ADR 0030](../../docs/adr/0030-automation-environment-is-not-feature-test-environment.md), [ADR 0031](../../docs/adr/0031-proving-run-ci-checks-out-the-wdio-branch.md), [ADR 0032](../../docs/adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md), [ADR 0033](../../docs/adr/0033-bind-map-is-transcribed-into-authored-wdio.md), [ADR 0034](../../docs/adr/0034-description-restore-is-rest-not-item-info-ui.md), and [ADR 0035](../../docs/adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).
- Consult every session: `CONTEXT.md`, `tools/run-dashboard/README.md`, `lib/run-trace/`, `docs/agents/skill-layout.md`, `skills/jenkins/SKILL.md`, `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio` (especially `CLAUDE.md` if present), `/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest`.
- This effort **includes** implementation through the BCED-5250 Tracer suite local+CI green gate. Parent stays orchestrator. Code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Mutable runs: `output/qa-wdio-author/<FEATURE>/runs/<run-id>/` on the primary checkout.
- Operator interface: CLI + halt/resume like QPO. Dashboard shows the halt; it cannot submit answers.
- Required input: feature key. Automation environment printed default `u6btx`; listed alternate `pq2sm`. Automation user: no username default; halt until typed. Password never in artifacts. CI job destination prompted once when putting the suite on CI, not at start.
- Standing case default: in-scope Library P0/P1 with real object IDs on the Automation environment; skip impossibles (missing user, surface mismatch). Failed QBT cases that look like product defects still get TCs.
- WDIO practice: spec + page object + `pageBuilder.js` + per-suite `*.config.xml`. TC titles `[BCED-5250_NN]`. XML-only; do not add `featureMapping.json` for the pilot. `author` = script (XML + suite-local `objects.js` from the bind-map, including `type` from the role + suite-local `users.js` from `--ineligible-user` when Selected TCs include `User=ineligible`) + `implementer` spawn for spec/PO + `api/objectDescription.js`; write in the skill worktree's `tests/wdio` ([How does the skill author WDIO files?](issues/08-how-skill-authors-wdio-files.md), [Where do object identities live in authored WDIO?](issues/13-object-id-home-in-authored-wdio.md), [How does a Tracer TC restore a mutated description?](issues/15-restore-after-mutation.md), [Where does the privilege spec get the ineligible Automation user?](issues/16-ineligible-user-in-authored-wdio.md), [What is the multi-repo branch and PR convention?](issues/09-multi-repo-branch-and-pr.md)).
- Jenkins: `web_dossier_ci` at `http://tec-l-1081462.labs.microstrategy.com:8080/`. Reuse `libraryTest/Jenkinsfile_web.groovy`. Operator copies the job in the UI; skill waits; then trigger via the existing jenkins skill with `--params Branch` = the WDIO branch ([What is the multi-repo branch and PR convention?](issues/09-multi-repo-branch-and-pr.md)).
- Never create MicroStrategy objects or users. Halt if a needed object is missing.
- Library WDIO only. Other surfaces in the QA plan are skip-with-reason in the Automation plan.
- Required plan file is QPO `qa_plan_final.md`. `test_progress.md` is not required ([Which BCED-5250 artifacts are load-bearing for qa-wdio-author?](issues/01-which-artifacts-are-load-bearing.md)).
- Cost channel is `cost_events.jsonl`. Halts use `HALT_REASON:` + `NEXT_ACTION:` ([What run-trace and skillRegistry contract must qa-wdio-author copy?](issues/04-run-trace-skillregistry-contract.md)). Tokens and flags: [What is the halt taxonomy and resume contract?](issues/12-halt-taxonomy.md).
- Reserved stages A1–A10: `init` → `inputs` → `bind` → `plan` → `author` → `local_run` → `pr` → `ci_job` → `ci_run` → `finalize`. One vocabulary; halt/spawn are steps, not extra rows ([What are the reserved phases of qa-wdio-author?](issues/06-reserved-phases.md)).
- Reuse `libraryTest/Jenkinsfile_web.groovy`. Copy a leaf LibraryWeb job; change `ConfigFile` ([How is a new LibraryWeb job configured once the operator copies it?](issues/05-new-libraryweb-job-configuration.md)).
- Local-green is `HEADLESS=1 npm run regression -- --xml=specs/regression/config/ItemInfo_Description.config.xml` in the skill worktree, five `👉✅`, WDIO exit 0. Empty password; no `TESTER_PASSWORD`. Spectre left on. ([What does local-green mean for the Tracer suite?](issues/10-local-green-definition.md)).
- CI-green is this proving-run POST's queue item on the named destination: Jenkins `SUCCESS` plus ParametersAction `Branch` / tracer `ConfigFile` / empty `tcList`. Not lastSuccessful, not Allure, not `👉✅`. [ADR 0032](../../docs/adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md). ([What does CI-green mean for the Tracer suite?](issues/11-ci-green-definition.md)).

## Decisions so far

- Destination grilling (this charting session, no ticket) — skill id `qa-wdio-author`; working skill + green BCED-5250 Tracer suite, not spec-only; branches+PRs the operator merges; Library WDIO only; never create objects or users; CLI halt/resume; Automation environment default `u6btx`; Automation user typed per run; Automation plan is a hard HITL gate; case default P0/P1 with IDs skip impossibles; Jenkins job copied in UI; `[BCED-5250_NN]` XML-only; CI job destination prompted at CI time.
- [Which BCED-5250 artifacts are load-bearing for qa-wdio-author?](issues/01-which-artifacts-are-load-bearing.md) — only `qa_plan_final.md` is required; `test_progress.md` is not; QBT env/user/IDs do not transfer.
- [How do existing WDIO tests bind objects on the Automation environment?](issues/02-how-wdio-binds-objects-on-automation-env.md) — hardcoded `{projectId, objectId, name}`; no per-env lookup; QBT IDs do not transfer; reuse standing u6btx objects or halt for a bind map.
- [What Library Home item-info page objects already exist?](issues/03-existing-item-info-page-objects.md) — reuse `infoWindow` / `recommendations` / `listView`; invent description + inline-edit getters; no new POM class; XML-only spec folder.
- [What run-trace and skillRegistry contract must qa-wdio-author copy?](issues/04-run-trace-skillregistry-contract.md) — mint `output/qa-wdio-author/<FEATURE>/runs/`; `cost_events.jsonl`; `skillRegistry` triple; `HALT_REASON:` + `NEXT_ACTION:`.
- [How is a new LibraryWeb job configured once the operator copies it?](issues/05-new-libraryweb-job-configuration.md) — copy a leaf job; `scriptPath=libraryTest/Jenkinsfile_web.groovy`; change `ConfigFile`; jenkins skill can trigger, not create.
- [What are the reserved phases of qa-wdio-author?](issues/06-reserved-phases.md) — ten rows, gate===stage: `init` `inputs` `bind` `plan` `author` `local_run` `pr` `ci_job` `ci_run` `finalize` (A1–A10). Halts are steps on `inputs`/`bind`/`plan`/`ci_job`. No post-completion. Local-red leaves later rows `not_run` and does not finalize.
- [Which BCED-5250 scenarios form the Tracer suite?](issues/07-tracer-suite-scenarios.md) — five TCs: Home add Dashboard, Home edit Report, Folder add Document, Folder edit Report + column, privilege hide with ineligible user missing Manage Folder Objects. Data blade / cubes / rename / scenario-46 skipped.
- [How does the skill author WDIO files?](issues/08-how-skill-authors-wdio-files.md) — script writes XML + suite-local `objects.js` + `users.js` (when Selected TCs include `User=ineligible`); implementer spawn writes two specs + getters on existing InfoWindow/ListView + `api/objectDescription.js`; files live in web-dossier `tests/wdio`; run dir is receipts only.
- [What is the multi-repo branch and PR convention?](issues/09-multi-repo-branch-and-pr.md) — skill worktree + WDIO branch `BCED-5250-item-info-description`; skill opens web-dossier PR at `pr`; trigger `--params Branch`; operator merges; no auto-merge. [ADR 0031](../../docs/adr/0031-proving-run-ci-checks-out-the-wdio-branch.md).
- [What does local-green mean for the Tracer suite?](issues/10-local-green-definition.md) — `HEADLESS=1 npm run regression -- --xml=…ItemInfo_Description.config.xml` in the skill worktree; five `👉✅` + exit 0; empty password; Spectre default-on; local-red is not a halt.
- [What does CI-green mean for the Tracer suite?](issues/11-ci-green-definition.md) — this POST's queue item; `SUCCESS` + ParametersAction `Branch` / `ItemInfo_Description.config.xml` / empty `tcList`; `RETRY=2` ok; no Allure; no `👉✅` parse. [ADR 0032](../../docs/adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md).
- [What is the halt taxonomy and resume contract?](issues/12-halt-taxonomy.md) — packed `inputs-unconfirmed` / `bind-unconfirmed` / `plan-unconfirmed` / `ci-job-unconfirmed`; `--qa-plan` `--automation-user` `--ineligible-user` `--bind-map` `--approve-plan` `--ci-job`; exit 5; first-wins; digest-bound plan approval.
- [Where do object identities live in authored WDIO?](issues/13-object-id-home-in-authored-wdio.md) — bind-map JSON (tracer roles) attested at `bind`, copied to `bind_map.json`; `author` script writes suite-local `objects.js`; specs import it and click by name. No runtime map, no REST lookup, no `constants/library.js`. [ADR 0033](../../docs/adr/0033-bind-map-is-transcribed-into-authored-wdio.md).
- [What does automation_plan.md look like?](issues/14-automation-plan-shape.md) — one markdown file, approve-as-written, digest sha256 of those bytes; Selected TCs table is what `author` parses; bind roles + display names, no GUIDs; grouped skips; authoring-targets section; QBT note only when it surprises.
- [How does a Tracer TC restore a mutated description?](issues/15-restore-after-mutation.md) — REST GET then PUT of the pre-TC description; nested `describe` on `_01`–`_04`; no restore on `_05`; `api/objectDescription.js`; `type` baked into `objects.js` from the role. [ADR 0034](../../docs/adr/0034-description-restore-is-rest-not-item-info-ui.md).
- [Where does the privilege spec get the ineligible Automation user?](issues/16-ineligible-user-in-authored-wdio.md) — `author` script writes suite-local `users.js` (`{ username }` only); privilege spec `switchUser`s from it; eligible stays CLI; no fleet `constants/`, no `testData/users.json`, no Library user id. [ADR 0035](../../docs/adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).

## Not yet specified

- Bind-map schema for non-tracer Library suites (tracer roles are the proving-run contract).
- Spectre screenshot baselines for the tracer.
- Eval/benchmark for the skill after the proving run.

## Out of scope

- Creating MicroStrategy objects (reports, dossiers, documents, cubes, filters, folders).
- Creating Library users.
- Non-Library surfaces (iOS, Android, Workstation, BI Web, History List, I-Server).
- Authoring all 65 BCED-5250 scenarios as this map's exit gate.
- Auto-merge to protected main.
- Jenkins `createItem` / Job DSL / CasC job creation.
- Adding the tracer to `featureMapping.json` / PR full regression.
- The knowledge dashboard (`tools/knowledge-dashboard`); the run dashboard is `tools/run-dashboard`.
- Extending qa-browser-test to emit WDIO (this is a sibling skill).
- Filing product defects from WDIO failures.
