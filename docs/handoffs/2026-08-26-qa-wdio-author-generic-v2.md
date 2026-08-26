# Handoff — qa-wdio-author generic-v2

## Goal

Generalize `qa-wdio-author` from the BCED-5250 tracer into a contract-driven WDIO author: repository analysis, approved automation contract, optional dynamic binds, then author → local → PR → CI, with honest dashboard traces. Plan: [docs/plans/2026-08-26-qa-wdio-author-generic-v2.md](../plans/2026-08-26-qa-wdio-author-generic-v2.md).

## Stage status

- Plan: `docs/plans/2026-08-26-qa-wdio-author-generic-v2.md`
- Just closed: **Stage 2 — Repository analysis, approved contract, and dynamic bindings** (PR [#779](https://github.com/xuyin_mstr/qa-skills/pull/779), squashed into `codex/qa-wdio-author-generic-v2` as `94866a8c1`)
- Next: **Stage 3 — Contract-driven authoring and completion**
  - Milestone: "After approval, the skill can refactor an existing spec or create a new spec in a run-owned worktree, and closes `author` only when every approved output and generic WDIO invariant is satisfied with no undeclared diff."
- Remaining after that: Stage 4 — Dynamic local, PR, and CI gates; Stage 5 — Complete trace, token/cost accounting, and dashboard truth; Stage 6 — Skill rewrite, regression evals, and BCIN-9122 proving handoff
- Integration branch: `codex/qa-wdio-author-generic-v2` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`)

## Branch + PR

- Integration: `codex/qa-wdio-author-generic-v2` at `94866a8c1`. This worktree is on the integration branch.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/778 — MERGED (squash) as `d072a855d`
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/779 — MERGED (squash) as `94866a8c1`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s2` deleted.
- No integration→main PR yet (open only after Stage 6).

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`
- Primary checkout (durable `output/`): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO dest (Documents, stays on `m2021`): `/Users/xuyin/Documents/Repository/web-dossier`
- Env aliases live in `skills/qa-wdio-author/config/environments.json`; repo/CI defaults in `config/defaults.json`
- Run dashboard: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
- Jenkins: `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci` in `skills/jenkins`)
- BCIN-9122 proving inputs (Stage 6; do not mint against Documents checkout in Stage 2/3 tests): SQL View spec `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`, `TC81200_1`, env `pq2sm`, user `tqmsuser`
- Analyze SNAPSHOT checkout: `skills/qa-wdio-author/scripts/test/analyze/fixtures/sql-view-checkout/`
- Known pre-author v1 run to supersede later: `20260826T014221Z-de286737`
- Layout: `docs/agents/skill-layout.md`. Parent orchestrates; spawn `implementer` for code. TDD. Do not edit `.agents/` or `.claude/` skill copies. Agent defs live in `.github/agents/` and are mirrored.

## Done (with evidence)

- [x] **Stage 1** — CLI, contract shell, dual pipeline. Merge `d072a855d` / PR #778. A1 19/156, A2 1/2, A3 1/3. E1 `docs/evidence/qa-wdio-author-generic-v2/s1/stage-legend.md`
- [x] **Stage 2 A1** — `npx vitest run skills/qa-wdio-author/scripts/test/analyze skills/qa-wdio-author/scripts/test/contract` → **9 files / 44 passed**, exit 0
- [x] **Stage 2 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/plan` → **7 files / 33 passed**, exit 0
- [x] **Stage 2 A3** — `npx vitest run skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/halt` → **13 files / 88 passed**, exit 0
- [x] **Stage 2 A4** — `npx vitest run lib/tests/agentDefinitions.test.mjs skills/qa-wdio-author/scripts/test/docs` → **5 files / 114 passed**, exit 0
- [x] **Stage 2 E1** — operator confirmed SQL View spec/config, `TC81200_1`, pq2sm, `tqmsuser`, bindings none. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s2/bcin-9122-automation-plan.md`
- [x] **Stage 2 E2** — operator confirmed declared-role skeleton only. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s2/dynamic-halt-bind.md`
- [x] Pre-push core suites after timeout-literal fix → **156 files / 2726 passed**
- Merge SHA: `94866a8c1`

## Remaining (ordered)

- [ ] Stage 3 — contract-driven authoring and completion (`codex/qa-wdio-author-generic-v2-s3`)
- [ ] Stage 4 — dynamic local, PR, and CI gates
- [ ] Stage 5 — trace, token/cost accounting, dashboard truth
- [ ] Stage 6 — skill rewrite, evals, BCIN-9122 proving handoff; then `/ship` integration → `main` (do not merge that PR from stage-done)

## Deviations

- Pipeline is now `analyze → plan → bind → author`. Analyze may print `SPAWN_MANIFEST` and exit 0 for `qa-wdio-planner`; plan halt is exit 5; `--approve-plan` attests canonical contract digest, not markdown.
- `driveAuthor` ensures the worktree and checks required WDIO files, then closes or spawns. It does **not** call tracer `writeScriptFiles`. Stage 3 must replace that writer and restore a contract-driven `confirmAuthor`.
- Empty `binding_requirements` → bind `not_applicable`, no `bind_map.json`.
- Leftover tracer modules still on disk for later stages: `authoringTargets.mjs`, `tracerTcs.mjs`, `planCopy.mjs`, `bindRoleUsedBy.mjs`.
- `references/halt.md` ci-job row still mentions `ItemInfo_Description` (Stage 4).
- Tracer-era author/local-run/pr/ci and old Stage 2 CLI/input tests fail on this SHA (20 failures). They still pass on Stage 1 (`51a1ab89d`). Stage 3–4 must rewrite those helpers for analyze-first flow. Do not treat them as Stage 3 A-rows; Stage 3 A-rows are new `refactorExisting` / `createNew` / `completionGate` files.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not mint analyze/author tests against Documents `web-dossier`. Use `scripts/test/analyze/fixtures/sql-view-checkout/` (excluded from Vitest as WDIO stubs).
- `vitest.config.js` excludes `skills/qa-wdio-author/scripts/test/analyze/fixtures/**`.
- `runDriver` threads `requestText` from `run.operator_request.text` and `checkoutRoot` from `WEB_DOSSIER_ROOT` / `QA_WDIO_WORKTREE`.
- Human plan is `work/automation_plan.md` (written once). Tracer `writeScriptFiles` still looks at run-dir root `automation_plan.md` — that path is why Stage 2 dropped `confirmAuthor` instead of restoring it.
- Spawn-timeout gate (`lib/tests/spawn-timeout-budget.test.mjs`) requires `TEST_TIMEOUT` as a numeric-literal expression (`SPAWN_TIMEOUT * 2 * 3 + 5000`), not `MAX_ATTEMPTS`.
- Full `npm test` hangs if Vitest collects Playwright `skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs` (pre-existing). Pre-push scope is `lib/tests/`, `lib/run-trace/tests/`, `test-support/tests/`, `tools/run-dashboard/tests/` only.
- qa-browser-test batch serial-fallback and CDT stageTrust range tests fail on integration too; not this workstream.
- Durable campaign output is the primary Documents checkout, not this worktree's `output/`.
- Edit `skills/` and agent sources under `.github/agents/`. Vitest excludes `.agents/skills` and `.claude/skills`.
- Parent stays orchestrator; spawn an implementer for each bounded slice. Do not commit secrets.

## Next command to run

```
git checkout -b codex/qa-wdio-author-generic-v2-s3
```
