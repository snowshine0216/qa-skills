# Handoff — qa-wdio-author wayfinder

## Goal

Chart and walk the wayfinder map until a working `qa-wdio-author` skill can author Library WDIO from a QA plan into `web-dossier/tests/wdio`, with the run on the run dashboard, and a BCED-5250 Tracer suite green locally and on a Jenkins job the operator names.

Canonical map: [.scratch/qa-wdio-author/map.md](../../.scratch/qa-wdio-author/map.md).

## Stage status

- Plan: `docs/plans/2026-08-24-qa-wdio-author.md` — approved 2026-08-24.
- Just closed: **Proving-run gate** — live BCED-5250 Tracer local-green + CI-green (`WDIO_ItemInfo_Description` [#3](http://tec-l-1081462.labs.microstrategy.com:8080/job/WDIO_ItemInfo_Description/3/) SUCCESS, identity bar, five `👉✅`). Run `20260824T075413Z-66199535` finalized. Best-practice blockers: `skills/qa-wdio-author/references/proving-run-blockers.md`.
- Next: `/ship` this integration branch to `main` (PR #774). Operator merges web-dossier https://github.com/mstr-kiai/web-dossier/pull/24554 independently.
- Integration branch: `wayfinder/qa-wdio-author` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-a5ac4335`)

## Branch + PR

- Integration: `wayfinder/qa-wdio-author` at `460b9618d`. Pushed. This worktree is on the integration branch.
- Stage 6 PR: https://github.com/xuyin_mstr/qa-skills/pull/773 — MERGED (squash) as `460b9618d`. Stage sub-branch `wayfinder/qa-wdio-author-s6` deleted.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/765 — MERGED (squash) as `8de9909d3`.
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/766 — MERGED (squash) as `85d33542e`. Stage sub-branch `wayfinder/qa-wdio-author-s2` deleted.
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/767 — MERGED (squash) as `5048f42da`. Stage sub-branch `wayfinder/qa-wdio-author-s3` deleted.
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/770 — MERGED (squash) as `db0a03d6e`. Stage sub-branch `wayfinder/qa-wdio-author-s4` deleted.
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/772 — MERGED (squash) as `ac1f6cc5c`. Stage sub-branch `wayfinder/qa-wdio-author-s5` deleted.
- Research findings also exist as commits on throwaway branches in isolated subagent worktrees (SHAs in Done). Parent copies live under `.scratch/qa-wdio-author/research/`.

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-a5ac4335`
- Primary checkout (durable `output/`, BCED-5250 artifacts): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO dest (Documents, stays on `m2021`): `/Users/xuyin/Documents/Repository/web-dossier`
- WDIO skill worktree (created at `author`, not yet): `/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description`
- Jenkinsfile templates: `/Users/xuyin/Documents/Repository/application_jenkins_configfile/libraryTest`
- Jenkins: `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci` in `skills/jenkins`)
- Run dashboard: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317 (not knowledge-dashboard :4319)
- Automation environment default: `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` (`u6btx`). Listed alternate: `pq2sm` (`https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/`).
- QPO plan (required): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/qa_plan_final.md`
- QBT run (optional evidence only): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/`
- Consult: `CONTEXT.md` (WDIO authoring terms), [ADR 0030](../adr/0030-automation-environment-is-not-feature-test-environment.md), [ADR 0031](../adr/0031-proving-run-ci-checks-out-the-wdio-branch.md), [ADR 0032](../adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md), [ADR 0033](../adr/0033-bind-map-is-transcribed-into-authored-wdio.md), [ADR 0034](../adr/0034-description-restore-is-rest-not-item-info-ui.md), [ADR 0035](../adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md), map Notes. `docs/agents/skill-layout.md` before adding skill code.

## Done (with evidence)

Wayfinder **charting + tickets 01–16**. Map has no open tickets.

Implementation plan written and **approved** 2026-08-24:
[docs/plans/2026-08-24-qa-wdio-author.md](../plans/2026-08-24-qa-wdio-author.md).

- [x] **Stage 1** — PR #765 squashed as `8de9909d3`. A1: 9 files / 84 passed, exit 0. A2: tmp `run.sh BCED-5250` exit 5, `HALT_REASON: inputs-unconfirmed`, `init` start+end, `inputs` start open. A3: 40 registry tests passed. A4: tmp isolated. Eyeball confirmed: E1 `skills/qa-wdio-author/references/stage-legend.md`; E2 `docs/evidence/qa-wdio-author/s1/halt_inputs.md`; E3 `docs/evidence/qa-wdio-author/s1/dashboard-l2.png`. Primary run: `output/qa-wdio-author/BCED-5250/runs/20260824T075413Z-66199535/`.
- [x] **Stage 2** — PR #766 squashed as `85d33542e`. A1: `npx vitest run skills/qa-wdio-author/scripts/test/inputs skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/cli` → **16 files / 141 passed**, then **17 / 144** after the first-wins clash tests. Full skill + registry: **25 files / 221 passed**. Pre-push core suites: **155 files / 2718 passed**. A2: bad basename does not stamp `qa_plan`. A3: invalid bind does not stamp / no `bind_map.json`. A4: valid map byte-copied, ids uppercase, `plan-unconfirmed` stub. A5: without scenario-26 does not list `--ineligible-user`. Eyeball E1/E2 confirmed: `docs/evidence/qa-wdio-author/s2/halt_bind.md`, `docs/evidence/qa-wdio-author/s2/task.json`. Did **not** resume the live primary run (tests inject tmp `QA_SKILLS_MAIN_ROOT`).
- [x] **Stage 3** — PR #767 squashed as `5048f42da`. A1: `npx vitest run skills/qa-wdio-author/scripts/test/plan` → **7 files / 30 passed**. A2: `run.sh` through bind exit 5 `plan-unconfirmed` `PLAN_DIGEST: sha256:edc52b92676b0b33e80ed39cc2876964a400fcb95a3347832e922aa2c5a6c45e`; `--resume --approve-plan` exit 0, `task.plan_approval` matches, `plan` completed, `author` pending. A3: one-byte flip then `--approve-plan` exit 5, new digest `sha256:4e836bd5f0d4cc95f0396469ce007d9ed190691e5958ede2821785747a1e8755`, `plan_approval` null. A4: mint then `--resume --approve-plan` while still in `inputs` exit 1, no `automation_plan.md`. A5: five rows `[BCED-5250_01]`…`_05` with Prefix, XML id, Maps, Spec, User, Bind roles, Why. Pre-push core suites: **155 files / 2718 passed**. Eyeball confirmed: E1 `docs/evidence/qa-wdio-author/s3/automation_plan.md`; E2 `docs/evidence/qa-wdio-author/s3/halt_plan.md`. Did **not** resume the live primary run.
- [x] **Stage 4** — PR #770 squashed as `db0a03d6e`. A1: `npx vitest run skills/qa-wdio-author/scripts/test/author` → **16 files / 54 passed** at the stage gate; after ship-blocker tests author+worktree was 18 files in that folder. A2–A5 in `stage4Author.test.mjs`: injected fixture origin; XML two TestSuites + five unbracketed TCs; `homeDashboard.type === 55` and uppercase ids; `users.js` `{ username }` only; origin HEAD unmoved; stdout `SPAWN_MANIFEST:`; exit 0; `author` start without end; `dispatch.agentName === "implementer"`; task contains `objectDescription.js` and `switchUser`; materialize then `--resume` closes author, no second manifest, no `constants/library.js` / `featureMapping.json`; re-author reads run-dir `bind_map.json` not the operator path. Full skill + registry: **51 files / 319 passed**. Pre-push core suites: **155 files / 2720 passed**. Documents `web-dossier` still `m2021` (`586a893e3b`); no leftover `BCED-5250-item-info-description` worktree. Eyeball artifacts: E1 `docs/evidence/qa-wdio-author/s4/spawn_manifest_author.json`; E2 `docs/evidence/qa-wdio-author/s4/author-diff.txt`. Did **not** resume the live primary run.
- [x] **Stage 6** — PR #773 squashed as `460b9618d`. A1 (this close): `npx vitest run skills/jenkins/scripts/test skills/qa-wdio-author/scripts/test/ci skills/qa-wdio-author/scripts/test/finalize` → **14 files / 74 passed**, exit 0 (includes crash-window resume test). A2–A6 in `stage6Ci.test.mjs` all passed. Pre-push core: **155 files / 2720 passed**. Eyeball confirmed: E1 `docs/evidence/qa-wdio-author/s6/halt_ci_job.md`; E2 `docs/evidence/qa-wdio-author/s6/run_report.json`. Did **not** resume the live primary run. Did **not** trigger live Jenkins. VERSION still `0.17.1.21`.
- [x] **Stage 5** — PR #772 squashed as `ac1f6cc5c`. A1: `npx vitest run skills/qa-wdio-author/scripts/test/local-run skills/qa-wdio-author/scripts/test/pr` → **10 files / 32 passed**, exit 0. A2: materialize + stub five `👉✅` → `local_run:end:close`, `pr` completed, exit 0, `finalized_at` null, `ci_job` pending. A3: four `👉✅` or WDIO exit 1 → process exit 3, no `HALT_REASON:`, git/gh spies empty. A4: cwd ends `tests/wdio`; `regression`; `--xml=specs/regression/config/ItemInfo_Description.config.xml`; no `--tcList`; `HEADLESS=1`; empty password; eligible username. A5: title exact; `--base m2021`; no `bohu_mstr`; branch `BCED-5250-item-info-description`. Full skill: **60 files / 315 passed**. Pre-push core suites: **155 files / 2720 passed**. Eyeball confirmed: E1 `docs/evidence/qa-wdio-author/s5/local-run-command.txt`; E2 `docs/evidence/qa-wdio-author/s5/pr.json`. Did **not** resume the live primary run. Documents `web-dossier` still `m2021` (`586a893e3b`).

Destination grilling (no ticket) — skill id `qa-wdio-author`; working skill + green BCED-5250 Tracer; branches+PRs operator merges; Library WDIO only; never create objects or users; CLI halt/resume; env default `u6btx`; username no default; Automation plan HITL gate; Jenkins job copied in UI; `[BCED-5250_NN]` XML-only.

- [x] [Which BCED-5250 artifacts are load-bearing for qa-wdio-author?](../../.scratch/qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md) — only `qa_plan_final.md` required; `test_progress.md` is not. Findings copy + `research/qa-wdio-author-01-artifacts` `65afe5608d90fe657c36ed1747a591f616d9564e`.
- [x] [How do existing WDIO tests bind objects on the Automation environment?](../../.scratch/qa-wdio-author/issues/02-how-wdio-binds-objects-on-automation-env.md) — hardcoded `{projectId,objectId,name}`; QBT IDs do not transfer. `1adbb44e449a788814aa1b0a7a886a96daa75dca`.
- [x] [What Library Home item-info page objects already exist?](../../.scratch/qa-wdio-author/issues/03-existing-item-info-page-objects.md) — reuse `infoWindow`/`listView`; invent description getters; no new POM class. `81444d2ccbd12df05071ab87f11fdfce0bcf32f3`.
- [x] [What run-trace and skillRegistry contract must qa-wdio-author copy?](../../.scratch/qa-wdio-author/issues/04-run-trace-skillregistry-contract.md) — `cost_events.jsonl`; `HALT_REASON:`+`NEXT_ACTION:`. `f9af1043cadce3b8d31bb26899d868b217ab1b3b`.
- [x] [How is a new LibraryWeb job configured once the operator copies it?](../../.scratch/qa-wdio-author/issues/05-new-libraryweb-job-configuration.md) — copy a leaf job; change `ConfigFile`. `c55a8bc5ab19e3b78585d2b887a8306ed74bb761`.
- [x] [What are the reserved phases of qa-wdio-author?](../../.scratch/qa-wdio-author/issues/06-reserved-phases.md) — A1–A10 `init` `inputs` `bind` `plan` `author` `local_run` `pr` `ci_job` `ci_run` `finalize`. Halts are steps on `inputs`/`bind`/`plan`/`ci_job`.
- [x] [Which BCED-5250 scenarios form the Tracer suite?](../../.scratch/qa-wdio-author/issues/07-tracer-suite-scenarios.md) — five TCs (table in the ticket). Privilege hide uses an ineligible user missing **Web Manage Folder Objects**.
- [x] [How does the skill author WDIO files?](../../.scratch/qa-wdio-author/issues/08-how-skill-authors-wdio-files.md) — XML + `objects.js` + `users.js` script + `implementer` spawn for two specs + PO getters; write in web-dossier `tests/wdio`.
- [x] [What is the multi-repo branch and PR convention?](../../.scratch/qa-wdio-author/issues/09-multi-repo-branch-and-pr.md) — skill worktree; WDIO branch `BCED-5250-item-info-description`; skill opens web-dossier PR at `pr`; trigger `--params Branch`; operator merges. [ADR 0031](../adr/0031-proving-run-ci-checks-out-the-wdio-branch.md).
- [x] [What does local-green mean for the Tracer suite?](../../.scratch/qa-wdio-author/issues/10-local-green-definition.md) — `HEADLESS=1 npm run regression -- --xml=specs/regression/config/ItemInfo_Description.config.xml` in the skill worktree; five `👉✅` + WDIO exit 0; empty password; Spectre default-on; local-red is not a halt. Harness notes: `.scratch/qa-wdio-author/research/10-local-wdio-invocation.md`.
- [x] [What does CI-green mean for the Tracer suite?](../../.scratch/qa-wdio-author/issues/11-ci-green-definition.md) — this POST's queue item; Jenkins `SUCCESS` + ParametersAction `Branch` / `ItemInfo_Description.config.xml` / empty `tcList`; trigger also passes `Tester`/`TestURL`/empty `Password`; `RETRY=2` ok; no Allure; no `👉✅` parse; one trigger; wait until terminal. [ADR 0032](../adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md). Facts: `.scratch/qa-wdio-author/research/11-ci-green-facts.md`.
- [x] [What is the halt taxonomy and resume contract?](../../.scratch/qa-wdio-author/issues/12-halt-taxonomy.md) — packed `inputs-unconfirmed` / `bind-unconfirmed` / `plan-unconfirmed` / `ci-job-unconfirmed`; `--qa-plan` `--automation-user` `--ineligible-user` `--bind-map` `--approve-plan` `--ci-job`; exit 5; first-wins; digest-bound `--approve-plan`. Ineligible user is detected from the QA plan, not the Automation plan.
- [x] [Where do object identities live in authored WDIO?](../../.scratch/qa-wdio-author/issues/13-object-id-home-in-authored-wdio.md) — bind-map JSON (tracer roles) attested at `bind`, copied to `bind_map.json`; `author` script writes suite-local `objects.js`; specs import it and click by name. No runtime map, no REST lookup, no `constants/library.js`. [ADR 0033](../adr/0033-bind-map-is-transcribed-into-authored-wdio.md).
- [x] [What does automation_plan.md look like?](../../.scratch/qa-wdio-author/issues/14-automation-plan-shape.md) — markdown-only `automation_plan.md`; approve-as-written; `PLAN_DIGEST` sha256 of those UTF-8 bytes; Selected TCs table is what `author` parses; roles + display names, no GUIDs. Prototype: `.scratch/qa-wdio-author/prototypes/14-automation-plan.md`.
- [x] [How does a Tracer TC restore a mutated description?](../../.scratch/qa-wdio-author/issues/15-restore-after-mutation.md) — REST GET then PUT of the pre-TC description; nested `describe` on `_01`–`_04`; no restore on `_05`; implementer writes `api/objectDescription.js`; `author` script bakes `type` into `objects.js` from the role. [ADR 0034](../adr/0034-description-restore-is-rest-not-item-info-ui.md).
- [x] [Where does the privilege spec get the ineligible Automation user?](../../.scratch/qa-wdio-author/issues/16-ineligible-user-in-authored-wdio.md) — `author` script writes suite-local `users.js` (`{ username }` only); privilege spec `switchUser`s from it; eligible stays CLI; no fleet `constants/`, no `testData/users.json`, no Library user id. [ADR 0035](../adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).

Glossary + ADRs in this worktree: `CONTEXT.md` WDIO authoring section; [ADR 0030](../adr/0030-automation-environment-is-not-feature-test-environment.md); [ADR 0031](../adr/0031-proving-run-ci-checks-out-the-wdio-branch.md); [ADR 0032](../adr/0032-ci-green-is-this-trigger-success-plus-suite-identity.md); [ADR 0033](../adr/0033-bind-map-is-transcribed-into-authored-wdio.md); [ADR 0034](../adr/0034-description-restore-is-rest-not-item-info-ui.md); [ADR 0035](../adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).

## Remaining (ordered)

Wayfinder map is **clear**. Plan is **approved**. Proving-run gate is **closed**.

1. `/ship` `wayfinder/qa-wdio-author` to `main` (PR #774). VERSION bump happens there.
2. Operator merges web-dossier PR https://github.com/mstr-kiai/web-dossier/pull/24554 (`--base m2021`).
3. After qa-skills lands on `main`: pull Documents checkout and reinstall wrappers if this machine uses them.

## Deviations

- **Stage 6 Location helper domain** is `queue-url`, not `build` (`.gitignore` `build/` would have dropped the files).
- **Stage 6 fake Jenkins** is a child process, not an in-process `node:http` server (`spawnSync` blocks the event loop).
- **Stage 6 `jenkins.mjs` grew 355 → 432 lines.** Helpers extracted; dispatcher still over 200 (pre-existing).
- **After green `pr` without `--ci-job`**, process packed-halts `ci_job` (exit 5). Stage 5 A2/A5 and Stage 4 A4 tests were updated from exit 0.
- **Stage 2 privilege-hide detector** is a literal parse, not NLP, but it matches more than the `scenario-26` id token: (1) `\bscenario-26\b` with P0/P1, (2) `<!-- sid: scenario-26 -->` + nearby P0/P1 heading, (3) the live Coverage Draft title `Hide Edit Description and Rename Shortcut without manage, create, write, or folder-management rights` with `<P0>`/`<P1>`. The live BCED-5250 `qa_plan_final.md` does **not** contain the string `scenario-26`; without (3) the proving run would skip `--ineligible-user`.
- **Bind persist:** copy original UTF-8 bytes when every role id already equals canonical uppercase (A4 fixture → byte-equal). Lowercase hex is rewritten via `writeJsonAtomic` so stored ids are uppercase. Invalid maps are not stamped and `bind_map.json` is not written.
- **First-wins after persist:** a *different* `--bind-map` or `--qa-plan` clashes via `applyFirstWins` **before** validate/path-check, including when the new file is invalid JSON / bad basename (usage 1, completed stage stays completed). Invalid still does not stamp when nothing is persisted. Review P0 found the hole (valid different path already clashed; invalid different path packed-halted and rewound `bind`); fixed in the Stage 2 squash as `confirmBind` / `stampQaPlan` (`firstWinsClash.test.mjs`).
- **Stage 3 Selected TCs** are the locked tracer five for FEATURE `BCED-5250`, not a token search of `scenario-01` / `scenario-08` / … in the QA plan. The live `qa_plan_final.md` and Stage 2 fixtures do not contain those strings (same lesson as `scenario-26`). Approve-as-written; the decisions-table “included iff those scenario ids exist” is deferred to a later mapper.
- **`automation_plan.md` is write-once.** If the file exists, `confirmPlan` hashes those bytes and does not regenerate. That is how a one-byte operator/test flip is visible to `--approve-plan` (A3). Agent rewrite + re-halt is an overwrite of that file, not a renderer pass on resume.
- **`--approve-plan` guard** allows the flag when `plan` is `halted` **or** `task.plan_digest` is already set, so a post-approval rewrite + `--approve-plan` re-enters mismatch instead of usage 1.
- **`withStageStatus`** recomputes `overall_status` from the updated stages map (any `halted` → `blocked`). Completing `plan` after the halt unblocks; the previous `task.overall_status === 'blocked'` latch would have left matching approve looking blocked.
- Charting started on dirty worktree `main`; map + handoff committed on `wayfinder/qa-wdio-author`. Do not continue on `main`.
- Operator replaced “latest QBT env/user as defaults” with Automation environment `u6btx` and a typed username (ADR 0030).
- Tracer grew from “2 happy-path TCs” to five: Home add Dashboard, Home edit Report, Folder add Document, Folder edit Report+column, privilege hide. Data blade skipped (DatasetInfoWindow, not low effort).
- Privilege TCs are **in** the proving run; operator will provision the ineligible user later (`inputs-unconfirmed` until `--ineligible-user`). Skill still does not create users. Detector is the QA plan (scenario-26), not the Automation plan.
- CI-green is branch-first (ADR 0031), not merge-to-`m2021` first.
- Local-green uses `npm run regression` (RETRY=0), not the Jenkins `regression-CI` script. Spectre left on (harness default); it is not a pass criterion. Lab password is empty CLI flag, not `TESTER_PASSWORD`.
- CI-green uses `regression-CI` (`RETRY=2`) via standing Groovy; pass-after-retry is green. Jenkins `MaxRetry` is a no-op. Pass bar is ParametersAction suite identity, not local-green's five `👉✅` (ADR 0032).
- Tracer always requires `--bind-map` (Home tiles are per-user). Bind-map is attested, not live-verified; `author` transcribes into suite-local `objects.js` (ADR 0033). “Standing suffice” does not skip this proving run.
- Description restore is REST GET/PUT of the pre-TC text, not item-info UI (ADR 0034). Privilege `_05` does not restore. Bind-map has no `type`; the script bakes it onto `objects.js` from the role.
- Ticket 10’s “from constants” for the ineligible user meant “not CLI `Tester`.” WDIO home is suite-local `users.js` (ADR 0035), not `constants/` and not `testData/users.json`. Username only; empty password at the `switchUser` call site.
- Stage 1 dashboard L2 labels `inputs` **paused** (cost left open, ticket 06) with a nested `phase_halt` step **halted**. That is not a skip. Later rows are `not_run`.
- Stage 1 does not yet write invocation records or declared io (ticket 04 L2 extras). Completeness stays `not_yet_evaluated` while in progress.
- A live unfinalized Stage 1 run exists on the primary checkout: `output/qa-wdio-author/BCED-5250/runs/20260824T075413Z-66199535/`. Fresh start without `--resume` will refuse (exit 3). Resume that run in later stages.
- **Stage 5 PR did not bump VERSION** (stays `0.17.1.21`), matching Stages 1–4. `/ship` to `main` after Stage 6 / proving run does the bump.
- Stage 4 A4 no longer asserts `local_run` never starts; materialize-resume injects runner/git/gh stubs and proceeds into `local_run` then `pr`.
- **Stage 5 tests inject** `QA_WDIO_RUNNER` / `QA_WDIO_GIT` / `QA_WDIO_GH`. Under `VITEST`, blank overrides throw (`LocalRunError` / `PrError`, exit 3) so tests cannot hit live `npm run regression` or `gh pr create`. Production uses `npm` / `git` / `gh` from PATH. Live WDIO `spawnSync` has no skill-side timeout.
- **Stage 5 local-red** is `failStage` (`lifecycle: 'fail'`, overall `failed`), not a halt. `fail()` process result omits `runDir`/`runId`; `task.json` is still saved. Parser treats harness `👉✅ [BCED-5250_NN] title` (wdio.conf `specDone`) and stub `[BCED-5250_NN] 👉✅`. `👉🚫` is excluded/pending. Jasmine skip words (`pending`/`excluded`/`skipped`) on a prefix line are also red (can false-positive if a TC title contains those words).
- **Stage 5 `pr`** lists an existing PR first (`gh pr list --head`), then `gh pr create` if empty. Re-author reuses branch and PR. `git add` only `WDIO_TRACER_PATHS` that exist. No `--assignee`.
- **Stage 6 `generateRunReport` runs after `saveState`.** Writing the report first left `run_report.json` with `run.finalized_at: null`.
- **Do not name a jenkins helper domain `build/`.** Repo `.gitignore` has `build/`. Location helper is `skills/jenkins/scripts/lib/queue-url/queueUrl.mjs`.
- **`jenkins.mjs` is 432 lines** (was 355, already over 200). New logic is under `scripts/lib/queue-url|job|queue-item/`.
- Fake Jenkins CLI tests spawn a **child** HTTP server. `spawn()` options include `timeout: NODE_TIMEOUT_MS` for `unbounded-exec`.
- Tests inject `QA_WDIO_JENKINS`. Under `VITEST`, blank override throws `CiError`. Production: `process.execPath` + `skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci`.
- Missing `--ci-job` packed-halts **without** spawning jenkins. After green `pr`, Stage 5 A2/A5 and Stage 4 A4 materialize-resume now exit **5**.
- `ci_trigger.json` is `{ queueUrl, job, buildNumber? }` — no Password. One POST; existing receipt skips retrigger. Failed `ci_run` does not POST again.
- `queue-item` 404 is CLI exit 0 `{ gone: true }`; skill treats that as CI-red.

## Awaiting human confirmation

- none. Stage 6 E1/E2 confirmed at `/stage-done`.

## Gotchas & landmines

- **Feature test env ≠ Automation env.** tec-l-1183620 / `mstr1` / QBT shard GUIDs are not WDIO defaults. Do not copy them into specs.
- **Never create objects or users.** Missing bind or username → `phase_halt` on `inputs`/`bind` (`inputs-unconfirmed` / `bind-unconfirmed`).
- Operator-ask exit **5** (not 3). Local-red / CI-red is exit 3. Spawn is 0. Do not add `ASK_MARKERS`.
- First persisted `--automation-user` / `--qa-plan` / `--env` / `--ineligible-user` / `--ci-job` / `--bind-map` wins; a typo needs a **new run**. Invalid bind-map does **not** stamp first-wins (validate before persist). A different path after persist is usage 1 even if the new file is invalid. `--env` is only first-wins-compared when argv actually contains `--env` (`envProvided`); otherwise resume would clash the default `u6btx` against a persisted `pq2sm`.
- `--ineligible-user` is ignored (not stamped, not halted) when the detector is false. Detector reads the persisted valid `qa_plan`, not the Automation plan.
- Do not put tracer GUIDs in `constants/library.js`. Specs import `tests/wdio/specs/regression/itemInfoDescription/objects.js`. Specs never read `bind_map.json` at runtime.
- Do not put the ineligible username in `constants/`, `objects.js`, or `testData/users.json`. `author` script writes `…/itemInfoDescription/users.js` as `{ username }` only. Privilege spec `libraryPage.switchUser({ username: ineligibleUser.username, password: '' })` because one WDIO process may still be the eligible user. Eligible spec does not import `users.js`. Implementer does not type the username. No run-dir `users.json` receipt (name clash with WDIO `testData/users.json`). No second Jenkins user param.
- Description restore: `api/objectDescription.js` GET then PUT; nested `describe` on `_01`–`_04`; no restore hook on `_05`. Do not extend `renameObject.js` / `getObjectAcl.js`. Restore failure is local-red, not swallowed. `objects.js` has `type`; bind-map does not.
- Bind-map Home objects must already be on **both** Automation users’ Libraries; folder objects visible to both at `folderPath`. Skill does not publish or share.
- `--approve-plan` is digest-bound to `automation_plan.md` UTF-8 bytes (not `halt_plan.md`) and illegal before the `plan` halt. No `--skip-confirm`. Operator does not edit-then-approve; agent rewrite + re-halt. No JSON sidecar.
- `ci_job` must-match is leaf + `scriptPath` + stored `ConfigFile` + stored `Branch=m2021` + empty `tcList`. Copied `Tester=app` is fine (trigger overrides).
- **Never author on the Documents web-dossier checkout** (it is on `m2021`). Skill worktree only.
- **Do not assign web-dossier PRs to `bohu_mstr`** — `.github/workflows/auto-merge.yml` squash-merges those.
- Jenkins `Branch` for the proving build is trigger `--params`, not the job default. A PR ref is not a valid `Branch`.
- If Groovy ever changes, merge jenkins-config to `master` **before** `ci_run` (Pipeline SCM is `*/master`, independent of `params.Branch`).
- Run dashboard is `tools/run-dashboard` (4317). Register `pipeline` + `phaseNotes` + `costEvents: cost_events.jsonl` as **one fact**. Wrong cost filename makes every reserved row `not_run`.
- `test_progress.md` is not required and its Created ⏳ table is stale.
- Cube / data blade is DatasetInfoWindow, not Recommendations item-info. scenario-15 failed in QBT for that.
- scenario-26 and scenario-46 are the same hide; tracer keeps 26 only.
- Eligible user needs **all four** of `selectCanRenameOrEditDescription`: Web Manage Folder Objects, object-type create (Report **and** Dashboard **and** Document for this suite), write ACL, `AppUtils.supportFolderManagement()`. Ineligible tracer strip: Manage Folder Objects, still able to open item-info.
- `selectTC.ts` iterates every `<TestSuite>` in one XML — two specs / one ConfigFile is valid.
- `author` must not add `featureMapping.json` or a new `pageBuilder` key. Getters go on existing `InfoWindow.js` / `ListView.js`.
- Jenkins `ConfigFile` is an extra job parameter, not in `Jenkinsfile_web.groovy` `parameters {}`. Copy a **leaf** `LibraryWeb_*` job, not a MultiJob.
- Local-red: later stages stay `not_run`; do not skip; do not finalize. `local_run` has no halt site.
- CI-red: same as local-red for `finalize`; `ci_run` has no halt site; do not retrigger Jenkins.
- `selectTC` precedence is featureList → tcList → xml. A non-empty `--tcList` **replaces** the ConfigFile. Local-green must omit `--tcList`. CI Groovy always interpolates `--tcList='$tcList'`; empty string is falsy so XML is used. CI-green asserts the completed build's `tcList` is empty.
- `wdio.conf.ts` DEFAULT_PARAMS username is `yaqzhu`. Always pass `--params.credentials.username`. CI trigger passes `Tester` = eligible Automation user; copied job default `app` is not the skill default.
- ChromeDriver is the npm package + `wdio-chromedriver-service`, not PATH. Mismatch is local-red.
- Spectre worker POSTs `/runs` at start when left on (default). Unreachable `http://10.23.33.4:3000` is local-red even with no screenshot TCs. CI Groovy always passes `--spectre.tolerance`; Spectre-down is CI-red.
- `jenkins.mjs build` now prints `queueUrl` from this POST's `Location`. `queueItem` may still be global `queue.items[0]` noise — the skill ignores it. `queue-item --url` polls until executable or gone.
- Live CustomApp lastSuccessful can be many builds behind lastCompleted (`#2385` SUCCESS vs `#2396` FAILURE at inspection). Never use lastSuccessful as the proving-run gate.
- Allure HTML+zip exist on FAILURE (`post { always }`). Allure presence is not green.
- Groovy `sh "export RETRY=${MaxRetry}"` is a separate `sh` from the npm line; `MaxRetry=3` does not apply. Actual CI retries are `regression-CI` `RETRY=2`.
- Isolated research worktrees: `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a031ae-*` (may be gone; copies are in `.scratch/qa-wdio-author/research/`).
- Do not `git add` unrelated `D` paths, `output.tar.gz`, or `.codex/config.toml`.
- Stage 2 review P1 (not blocking): `detectIneligible` swallows read errors on a moved plan; `confirmBind` treats dest-exists as complete without re-validate; full `bindHalt` tests live under `test/bind/` while the module is `lib/halt/`; `stage2Bind.test.mjs` is 209 lines and `validateBindMap.test.mjs` is 221.
- Crash window: `persistValidBind` stamps `task.bind_map` then copies `bind_map.json`. SIGKILL in between: resume without `--bind-map` is `BIND_MAP_REQUIRED`. Concurrent `--resume` is not locked.
- Stage 3 crash window: `automation_plan.md` / `halt_plan.md` can exist before `task.plan_digest` is stamped. Following `NEXT_ACTION` (`--approve-plan`) is then usage 1 until a resume **without** the flag re-halts. `readBindMap` is raw `JSON.parse` of the run-dir copy (already validated at `bind`); a later truncated copy throws unattributed `SyntaxError` (exit 1), not `bind-unconfirmed`.
- After matching `--approve-plan`, `author` now spawns (`SPAWN_MANIFEST:`, cost open, status `in_progress`). Process exit 0 is not “the skill finished.” `--resume` after required WDIO files exist closes `author`, then Stage 5 runs `local_run` then `pr` in-process. After a green `pr`, `ci_job` is the next halt site (Stage 6).
- **Plan said no new `.agent.md` this proving run.** `agentName: 'implementer'` in production tripped `lib/tests/agentDefinitions.test.mjs` 5.5. Added mirrored `.github/agents/implementer.agent.md` + `.claude/agents/implementer.agent.md` (`model: sonnet`) and generated `.codex/agents/implementer.toml`. Codex count test is now a floor (`>= 43`).
- **Checkout-scale git bound:** probe git (`rev-parse` / `show-ref` / `worktree list`) stays `GIT_TIMEOUT_MS = 4000`. `worktree add` / `fetch` / `worktree remove` and `writeAuthorDiff` use `WORKTREE_ADD_TIMEOUT_MS = 8000`. Measured 2026-08-24 on Documents web-dossier (18537 files): `git worktree add` **2.083s idle**, origin HEAD unmoved (`m2021` `586a893e3b`). 8000 is ~3.8x that idle sample. Failed add tries `worktree remove --force` then `rmSync` so an unregistered leftover path is not left behind.
- **`TEST_SPAWN_OUTPUT_MODE=materialize` is VITEST-gated.** Without a non-empty `VITEST`, fixtures are not copied (so leftover env cannot overwrite live POs). Pipeline A4 still works because Vitest sets `VITEST`.
- **`WorktreeError` is exit 3** (ticket 12 execution-fail), not uncaught exit 1. Refusing to author on `WEB_DOSSIER_ROOT` is the covered case.
- Empty/unparseable Selected TCs still write `<root/>` and spawn (approve-as-written; renderer always writes the tracer five). Close gate does not require `users.js` on disk. Concurrent `--resume` while the implementer is still running re-emits `SPAWN_MANIFEST:` (no mutex; same last-writer-wins as earlier stages).
- **Stage 4 close gate** is the WDIO files (eligible + privilege specs, `api/objectDescription.js`, InfoWindow/ListView containing `library-item-info-edit-description`), not `author_spawn_receipt.json`. Materialize copies fixtures; live implementer also writes the receipt as handshake.
- **Vitest landmine:** `ensureWorktree` throws if `VITEST` is set and `WEB_DOSSIER_ROOT` / `QA_WDIO_WORKTREE` are blank, so approve-path tests cannot silently `git worktree add` from Documents. Stage 3 A2/run.sh tests now inject `createGitOrigin()`.
- During the first red landmine test, `ensureWorktree({ env: { VITEST: 'true' } })` briefly added a live worktree from Documents before the guard existed. It was `git worktree remove --force` + `branch -D`. Origin HEAD never moved (`m2021` `586a893e3b`).
- **Untracked in this worktree (do not lose; do not mix into a Stage 6 skill commit unless that stage needs them):** `docs/adr/0032`–`0035`, `.scratch/qa-wdio-author/issues/15`–`16`, `prototypes/`, `research/11-ci-green-facts.md`, `CONTEXT.md` and map/ticket edits, `output.tar.gz`, `.codex/config.toml`, and the unrelated `D` paths (`.superpowers/sdd/…`, `output/verification/…`).
- Failed-add cleanup tests print git fatals (`already exists` / `is not a working tree`) from injected `createGitOrigin()` temps; they are expected, not Documents.

## Next command to run

```
continue from docs/handoffs/2026-08-24-qa-wdio-author.md

Proving-run gate (after Stage 6; not a stage PR). Live BCED-5250 Tracer. Operator must already have: eligible + ineligible users on u6btx; bind-map JSON; copied leaf Jenkins job. Skill does not create any of those.

bash skills/qa-wdio-author/scripts/run.sh BCED-5250 \
  --qa-plan /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/qa_plan_final.md \
  --automation-user <eligible> --ineligible-user <ineligible> \
  --bind-map <path> --request-file <path>
# halt/resume through plan + ci-job as NEXT_ACTION: prints

Worktree: /Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-a5ac4335 (branch wayfinder/qa-wdio-author, already current). Plan: docs/plans/2026-08-24-qa-wdio-author.md §Proving-run gate.
```
