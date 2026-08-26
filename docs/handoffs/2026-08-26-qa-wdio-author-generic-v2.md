# Handoff — qa-wdio-author generic-v2

## Goal

Generalize `qa-wdio-author` from the BCED-5250 tracer into a contract-driven WDIO author: repository analysis, approved automation contract, optional dynamic binds, then author → local → PR → CI, with honest dashboard traces. Plan: [docs/plans/2026-08-26-qa-wdio-author-generic-v2.md](../plans/2026-08-26-qa-wdio-author-generic-v2.md).

## Stage status

- Plan: `docs/plans/2026-08-26-qa-wdio-author-generic-v2.md`
- Just closed: **Stage 1 — Versioned contract, CLI, and pipeline skeleton** (PR [#778](https://github.com/xuyin_mstr/qa-skills/pull/778), squashed into `codex/qa-wdio-author-generic-v2` as `d072a855d`)
- Next: **Stage 2 — Repository analysis, approved contract, and dynamic bindings**
  - Milestone: "Given a QA plan plus a request naming either `TC81200_1`, an exact spec path, or prose, the skill produces a validated generic automation contract and digest-bound human plan; bind requirements are derived from that contract and are skipped cleanly when the target reuses existing constants."
- Remaining after that: Stage 3 — Contract-driven authoring and completion; Stage 4 — Dynamic local, PR, and CI gates; Stage 5 — Complete trace, token/cost accounting, and dashboard truth; Stage 6 — Skill rewrite, regression evals, and BCIN-9122 proving handoff
- Integration branch: `codex/qa-wdio-author-generic-v2` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`)

## Branch + PR

- Integration: `codex/qa-wdio-author-generic-v2` at `d072a855d`. Pushed. This worktree is on the integration branch.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/778 — MERGED (squash) as `d072a855d`. Stage sub-branch `codex/qa-wdio-author-generic-v2-s1` deleted.
- No integration→main PR yet (open only after Stage 6).

## Environment & ports

- qa-skills worktree: `/Users/xuyin/.cursor/worktrees/qa-skills/yfzq`
- Primary checkout (durable `output/`): `/Users/xuyin/Documents/Repository/qa-skills`
- WDIO dest (Documents, stays on `m2021`): `/Users/xuyin/Documents/Repository/web-dossier`
- Env aliases live in `skills/qa-wdio-author/config/environments.json`; repo/CI defaults in `config/defaults.json`
- Run dashboard: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
- Jenkins: `http://tec-l-1081462.labs.microstrategy.com:8080/` (`web_dossier_ci` in `skills/jenkins`)
- BCIN-9122 proving inputs (Stage 6; do not mint against Documents checkout in Stage 2 tests): SQL View spec `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`, `TC81200_1`, env `pq2sm`, user `tqmsuser`
- Known pre-author v1 run to supersede later: `20260826T014221Z-de286737`
- Layout: `docs/agents/skill-layout.md`. Parent orchestrates; spawn `implementer` for code. TDD. Do not edit `.agents/` or `.claude/` skill copies.

## Done (with evidence)

- [x] **Stage 1 A1** — `npx vitest run skills/qa-wdio-author/scripts/test/cli skills/qa-wdio-author/scripts/test/contract skills/qa-wdio-author/scripts/test/pipeline tools/run-dashboard/tests/skillRegistry.test.mjs` → **19 files / 156 passed**, exit 0
- [x] **Stage 1 A2** — `npx vitest run skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` → **1 file / 2 passed**, exit 0
- [x] **Stage 1 A3** — `npx vitest run tools/run-dashboard/tests/qaWdioAuthorProfiles.test.mjs` → **1 file / 3 passed**, exit 0
- [x] **Stage 1 E1** — operator confirmed eleven generic stages, no feature/spec/TC/host/user/branch literal. Artifact: `docs/evidence/qa-wdio-author-generic-v2/s1/stage-legend.md`
- [x] Bind/inputs `/password/i` regression after `role_env` rename — `stage2Bind.test.mjs` + `stage2Inputs.test.mjs` → **2 files / 12 passed**
- Merge SHA: `d072a855d`

## Remaining (ordered)

- [ ] Stage 2 — analysis, approved contract, dynamic binds (`codex/qa-wdio-author-generic-v2-s2`)
- [ ] Stage 3 — contract-driven authoring and completion
- [ ] Stage 4 — dynamic local, PR, and CI gates
- [ ] Stage 5 — trace, token/cost accounting, dashboard truth
- [ ] Stage 6 — skill rewrite, evals, BCIN-9122 proving handoff; then `/ship` integration → `main` (do not merge that PR from stage-done)

## Deviations

- `runDriver` still drives bind then plan. Stage 1 reserved the v2 stage list and `pipelineForRun`; Stage 2 owns analyze → plan → bind order.
- CLI flag remains `--password-env`; persisted task key is `role_env` (env-var names only) so existing `/password/i` credential scans do not false-positive on the key name.
- `TRACE_PIPELINE` / `STAGE_ORDER` stay legacy-v1 exports. New mints set `workflow.profile: generic-v2` and allocate eleven `task.stages` including `analyze`.
- `envMap.mjs` is a JSON-backed shim so later-stage `ENV_URLS` imports keep working until those stages load config themselves.

## Awaiting human confirmation

- none

## Gotchas & landmines

- `parseArgs(argv, config)` now requires loaded author config. Tests must pass `loadAuthorConfig()` (or a fixture).
- New `task.json` includes `analyze` as pending even while the driver still runs bind before plan. Dashboard `pipelineForRun` is the truthful reserved set; do not treat driver order as the v2 contract until Stage 2.
- Hard-code policy Stage 1 scan set is cli/contract/pipeline/legend only. Later-stage tracer literals remain until Stages 2–6 clear them.
- Durable campaign output is the primary Documents checkout, not this worktree's `output/`.
- Edit `skills/` and `tools/` only. Vitest excludes `.agents/skills` and `.claude/skills`.
- Parent stays orchestrator; spawn an implementer for each bounded slice. Do not commit secrets.

## Next command to run

```
git checkout -b codex/qa-wdio-author-generic-v2-s2
```
