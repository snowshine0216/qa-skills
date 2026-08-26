# Handoff — qa-wdio-author generic-v2

## Goal

Generalize `qa-wdio-author` from the BCED-5250 tracer into a contract-driven WDIO author: repository analysis, approved automation contract, optional dynamic binds, then author → local → PR → CI, with honest dashboard traces. Plan: [docs/plans/2026-08-26-qa-wdio-author-generic-v2.md](../plans/2026-08-26-qa-wdio-author-generic-v2.md).

## Stage status

- Plan: `docs/plans/2026-08-26-qa-wdio-author-generic-v2.md`
- Just closed: **Stage 4 — Dynamic local, PR, and CI gates** (PR [#783](https://github.com/xuyin_mstr/qa-skills/pull/783), squashed into `codex/qa-wdio-author-generic-v2` as `1a8234640`)
- Next: **Stage 5 — Complete trace, token/cost accounting, and dashboard truth**
  - Milestone: "Halted, planner-paused, author-paused, failed, and finalized v2 runs show the correct eleven-stage ledger, invocation/I/O/gate/LLM records, model and receipt provenance, wall time, token source/total, and honest USD status in the run dashboard; no dispatch is double-counted across resume."
- Remaining after that: Stage 6 — Skill rewrite, regression evals, and BCIN-9122 proving handoff
- Integration branch: `codex/qa-wdio-author-generic-v2` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`)

## Branch + PR

- Integration: `codex/qa-wdio-author-generic-v2` at `1a8234640`. This worktree is on the integration branch.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/778 — MERGED (squash) as `d072a855d`
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/779 — MERGED (squash) as `94866a8c1`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s2` deleted.
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/781 — MERGED (squash) as `93100e262`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s3` deleted.
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/783 — MERGED (squash) as `1a8234640`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s4` deleted.
- No integration→main PR yet (open only after Stage 6).

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`
- Primary checkout (durable `output/`): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO dest (Documents, stays on `m2021`): `/Users/xuyin/Documents/Repository/web-dossier`
- Env aliases live in `skills/qa-wdio-author/config/environments.json`; repo/CI defaults in `config/defaults.json`
- Run dashboard: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
- Jenkins: `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci` in `skills/jenkins`)
- BCIN-9122 proving inputs (Stage 6; do not mint against Documents checkout in Stage 5 tests): SQL View spec `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`, `TC81200_1`, env `pq2sm`, user `tqmsuser`
- Analyze SNAPSHOT checkout: `skills/qa-wdio-author/scripts/test/analyze/fixtures/sql-view-checkout/`
- Known pre-author v1 run to supersede later: `20260826T014221Z-de286737`
- Layout: `docs/agents/skill-layout.md`. Parent orchestrates; spawn `implementer` for code. TDD. Do not edit `.agents/` or `.claude/` skill copies. Agent defs live in `.github/agents/` and are mirrored.
- Two-suite fixtures for local/PR/CI: `loadContractFixture('tc-shape')` (SQL View, base `m2021`, head `codex/bcin-9122-report-sql-view`, `TC81200_1`, `tqmsuser`, pq2sm) vs `loadContractFixture('synthetic-release')` (folder-filter, base `release`, head `codex/feat-syn-folder-filter`, `TC90000_1`, `synuser`). Helper: `localRunSuites()` in `scripts/test/local-run/fixtures/suites.mjs`.

## Done (with evidence)

- [x] **Stage 1** — CLI, contract shell, dual pipeline. Merge `d072a855d` / PR #778. A1 19/156, A2 1/2, A3 1/3. E1 `docs/evidence/qa-wdio-author-generic-v2/s1/stage-legend.md`
- [x] **Stage 2 A1** — `npx vitest run skills/qa-wdio-author/scripts/test/analyze skills/qa-wdio-author/scripts/test/contract` → **9 files / 44 passed**, exit 0
- [x] **Stage 2 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/plan` → **7 files / 33 passed**, exit 0
- [x] **Stage 2 A3** — `npx vitest run skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/halt` → **13 files / 88 passed**, exit 0
- [x] **Stage 2 A4** — `npx vitest run lib/tests/agentDefinitions.test.mjs skills/qa-wdio-author/scripts/test/docs` → **5 files / 114 passed**, exit 0
- [x] **Stage 2 E1** — operator confirmed SQL View spec/config, `TC81200_1`, pq2sm, `tqmsuser`, bindings none. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s2/bcin-9122-automation-plan.md`
- [x] **Stage 2 E2** — operator confirmed declared-role skeleton only. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s2/dynamic-halt-bind.md`
- [x] **Stage 3 A1** — `npx vitest run skills/qa-wdio-author/scripts/test/author/refactorExisting.test.mjs` → **1 file / 4 passed**, exit 0
- [x] **Stage 3 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/author/createNew.test.mjs` → **1 file / 3 passed**, exit 0
- [x] **Stage 3 A3** — `npx vitest run skills/qa-wdio-author/scripts/test/author/completionGate.test.mjs skills/qa-wdio-author/scripts/test/author/worktree.test.mjs` → **2 files / 30 passed**, exit 0
- [x] **Stage 3 A4** — `npx vitest run lib/tests/credentialExposure.test.mjs skills/qa-wdio-author/scripts/test/author/credentialExposure.test.mjs` → **2 files / 8 passed**, exit 0
- [x] **Stage 3 E1** — operator confirmed BCIN-9122 / `TC81200_1` SQL View paths, `tqmsuser`, refactor, no BCED/item-description. Artifacts: `docs/evidence/qa-wdio-author-generic-v2/s3/spawn_manifest_author.json`, `docs/evidence/qa-wdio-author-generic-v2/s3/author.prompt.txt`
- [x] **Stage 3 E2** — operator confirmed allowlisted name-only diff (SQL View spec only). Artifacts: `docs/evidence/qa-wdio-author-generic-v2/s3/author-validation.json`, `docs/evidence/qa-wdio-author-generic-v2/s3/author-diff.txt`
- [x] **Stage 4 A1** — `npx vitest run skills/qa-wdio-author/scripts/test/local-run` → **8 files / 27 passed**, exit 0
- [x] **Stage 4 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/pr` → **4 files / 13 passed**, exit 0
- [x] **Stage 4 A3** — `npx vitest run skills/jenkins/scripts/test skills/qa-wdio-author/scripts/test/ci` → **16 files / 84 passed**, exit 0
- [x] **Stage 4 A4** — `npx vitest run skills/qa-wdio-author/scripts/test/finalize` → **1 file / 6 passed**, exit 0
- [x] **Stage 4 E1** — operator confirmed SQL View xml, pq2sm URL, `tqmsuser`, empty password, no ItemInfo/BCED. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s4/local-run-command.txt`
- [x] **Stage 4 E2** — operator confirmed contract head/title, base `m2021`, `reportSqlView.config.xml`, empty tcList, queue `item/99`, build `42`. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s4/execution-identity.json`
- [x] Pre-push core suites → **156 files / 2726 passed**
- Merge SHA: `1a8234640`

## Remaining (ordered)

- [ ] Stage 5 — complete trace, token/cost accounting, dashboard truth (`codex/qa-wdio-author-generic-v2-s5`)
- [ ] Stage 6 — skill rewrite, evals, BCIN-9122 proving handoff; then `/ship` integration → `main` (do not merge that PR from stage-done)

## Deviations

- Pipeline is `analyze → plan → bind → author`. Analyze may print `SPAWN_MANIFEST` and exit 0 for `qa-wdio-planner`; plan halt is exit 5; `--approve-plan` attests canonical contract digest, not markdown.
- Empty `binding_requirements` → bind `not_applicable`, no `bind_map.json`.
- Author artifacts live under `work/` (`spawn_manifest_author.json`, `author.prompt.txt`, `author_spawn_receipt.json`, `author-diff.txt`, `author-validation.json`).
- `driveAuthor` closes only when `evaluateAuthorCompletion` is ok. Missing receipt spawns. Receipt present + gate fail returns `{ fail }` (exit 3) and **does not** continue to local/PR/CI; author stays `in_progress` for `--resume`. `nextAfterAuthor` is the pure continue/spawn/fail seam.
- Mechanical helpers: create `config_path` only when the dest is **absent**. Existing ConfigFile bytes are never wholesale-replaced (implementer edits missing TCs). Spec bodies are never generated by helpers.
- Production `confirmAuthor` still defaults `checksOk: true` (real WDIO lint deferred; Stage 5 can inject a runner). Binding-module writer exists for declared `.js` + non-empty `binding_requirements` but create-new A2 only covered empty-bind create.
- Leftover tracer modules still on disk: `writeScriptFiles.mjs`, `renderObjectsJs.mjs`, `renderUsersJs.mjs`, `authoringTargets.mjs`, `tracerTcs.mjs`, `planCopy.mjs`, `bindRoleUsedBy.mjs`.
- Local/PR/CI/finalize pipeline tests plant `authorClosed` + stamped later stages; they do **not** drive full `runSkill` through analyze/author (`haltThenApprove` / `materializeResume` were removed from `scripts/test/local-run/fixtures/pipeline.mjs`).
- `prConstants.mjs` / `tracerAdd.mjs` deleted. Identity is `prIdentity(contract)`; git-add is the union of `declared_changes`, `config_path`, and `spec_paths` that exist. `ciConstants` keeps `CI_LABEL` / trigger filename / poll / `isEmptyTcList` only; ConfigFile, stored base, script path, and trigger head come from `contract.ci` via `ciIdentity.mjs`.
- `driveFinalize` refuses unless `local_run` and `ci_run` are both `completed`; v2 reports use `pipelineForRun` (eleven stages including `analyze`). E2 queue/build identity is canned (`QUEUE_URL` / `THIS_BUILD`), not a live Jenkins POST.
- Tracer-era author tests still fail on this SHA. They are not Stage 5 A-rows.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not mint analyze/author tests against Documents `web-dossier`. Use `scripts/test/analyze/fixtures/sql-view-checkout/` (excluded from Vitest as WDIO stubs). Create-new writes spec bodies only in temp origins at test runtime.
- `vitest.config.js` excludes `skills/qa-wdio-author/scripts/test/analyze/fixtures/**`.
- `runDriver` threads `requestText` from `run.operator_request.text` and `checkoutRoot` from `WEB_DOSSIER_ROOT` / `QA_WDIO_WORKTREE`. After author, `nextAfterAuthor` must spawn or fail before `driveLocalRun`.
- Worktree add requires `contract.head` and `contract.base`; tests inject `WEB_DOSSIER_ROOT` + `QA_WDIO_WORKTREE` + `VITEST=true`. Resolvers no longer fall back to Documents/Grok hardcoded paths.
- `writeAuthorDiff` diffs vs `origin/${base}` into `work/author-diff.txt`. Every changed path is allowlisted; do not filter `/password/i` out of path names.
- Spawn-timeout gate (`lib/tests/spawn-timeout-budget.test.mjs`) requires `TEST_TIMEOUT` as a numeric-literal expression (`SPAWN_TIMEOUT * 2 * 3 + 5000`), not `MAX_ATTEMPTS`.
- Full `npm test` hangs if Vitest collects Playwright `skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs` (pre-existing). Pre-push scope is `lib/tests/`, `lib/run-trace/tests/`, `test-support/tests/`, `tools/run-dashboard/tests/` only.
- qa-browser-test batch serial-fallback and CDT stageTrust range tests fail on integration too; not this workstream.
- Durable campaign output is the primary Documents checkout, not this worktree's `output/`. Stage 5 Playwright screenshots belong under `output/playwright/qa-wdio-author-generic-v2/` on that primary root.
- Edit `skills/` and agent sources under `.github/agents/`. Vitest excludes `.agents/skills` and `.claude/skills`.
- Parent stays orchestrator; spawn an implementer for each bounded slice. Do not commit secrets.
- Wrong-branch worktree tests print git `fatal: already exists` on stderr; the assertion still passes.
- Local-run stubs: `wdioStubSource({ caseIds, failId })` (default `TC81200_1`), `gitStubSource({ dirtyPath })`, `ghStubSource({ head })`. Plant later stages with `authorClosed` then stamp `local_run` / `pr` / `ci_run` as needed (`scripts/test/ci/fixtures/plant.mjs`).
- Password env is a **name** on `task.role_env.primary`; argv keeps `--params.credentials.password=` empty. Never persist the secret.
- Stage 5 must keep one cost attempt open across halt/resume (no duplicate open) and must not double-count LLM dispatch.

## Next command to run

```
git checkout -b codex/qa-wdio-author-generic-v2-s5
```
