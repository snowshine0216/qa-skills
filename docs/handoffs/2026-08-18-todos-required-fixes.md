# Handoff — Required TODOS fixes

## Goal

Clear the slim required backlog in [`TODOS.md`](../../TODOS.md). Stage 2 (customer-defect-analysis
publish) is closed on integration. Next session starts Stage 3 (dynamic-template-v5 leftovers).

Plan: [`docs/superpowers/plans/2026-08-18-todos-required-fixes.md`](../superpowers/plans/2026-08-18-todos-required-fixes.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-todos-required-fixes.md`
- Just closed: **Stage 2 — Customer defect analysis publish** (PR #748, squashed into `cursor/1b5b2eee` as `21d7f043b`)
- Next: **Stage 3 — Dynamic-template-v5 leftovers**
  - Milestone: "`generator: simplified` is proven to enter the v5 arm; phases 4.5 / 5b / 7 consume a real v5-aliased draft; omitting `--generator` cannot one-shot-stamp a later key via a leftover `FQPO_GENERATOR_CLI`."
- Remaining after that: Stages 4–7 as listed in the plan / `TODOS.md`
- Integration branch: `cursor/1b5b2eee` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/i2m3`)

## Branch + PR

- Branch: `cursor/1b5b2eee`
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/748 — MERGED (squash)
- Integration SHA: `21d7f043b`

## Environment & ports

- Live page: http://127.0.0.1:4319/ and http://10.197.104.237:4319/ — `serve-live` on Documents checkout, hour `run-2026-08-18T17-30` at last restart.
- Production output: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` only. Never write this campaign under `~/.qa-skills` or a worktree `output/`.
- launchd: `com.qa-skills.customer-defect-triage.refresh`, `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`. Timer runs the Application Support *copy* of `refresh-and-serve.sh`, not this worktree's file.
- Stage 3 first command (baseline before red tests):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs
```

## Done (with evidence)

- [x] Slim `TODOS.md` + archive — commit `89b6e8c4e`
- [x] Restart `:4319` on Documents `7592a1e66` (v0.17.1.12) serving `run-2026-08-18T17-30`
- [x] Stage 1 — `6b7f78caa` on integration (no `*-s1` PR)
- [x] Stage 2 A1 — 3 files, 34 passed, vitest 4.1.10, exit 0 (2026-08-18 18:52)
- [x] Stage 2 A2 — `join(cwd, 'shot1.png')` dry-run does not contain `Unsafe filename`
- [x] Stage 2 A3 — failed-comment fixture contains `errorMessages` + permission sentence; mock requires `--fail-with-body`
- [x] Stage 2 merged — PR #748 squash `21d7f043b`

## Remaining (ordered)

- [ ] Stage 3 — v5 leftover stamp / consume / clear `FQPO_GENERATOR_CLI`
- [ ] Stage 4 — managed-clone node load, copied-run rebase, human-only lock-in, qa-summary `--post` idempotent
- [ ] Stage 5 — wiki compile resume / SPAWN_MANIFEST / Phase 7 cost / retry / skip stamp
- [ ] Stage 6 — triage scheduled-rollout gates (before unattended Stage 7)
- [ ] Stage 7 — QPO forward-only review
- [ ] Install the new `refresh-and-serve.sh` onto the launchd Application Support copy so Stage 1 items 2–3 fire on the timer

## Deviations

- Stage 2 used `--fail-with-body` because real curl `--fail -o` writes zero bytes on HTTP 400.
- Remaining-collision suffix is `bar-shot.png-2`, not `bar-shot-2.png`.
- No VERSION bump on the stage PR (Stage 1 also did not bump; PATCH would stack per stage).
- Full `npm test` on this worktree: vitest gate red with 6 failures that also fail on pre-Stage-2 integration (CDT stageTrust, missing `@axe-core/playwright`, missing `knowledge/_catalog.json`, missing QPO output tree). Isolation + bats + cleanup green. Pre-push core suites 2667 passed.

## Awaiting human confirmation

- E1 (Stage 1) LAN HTTP Assign & comment after hard-refresh on http://10.197.104.237:4319/ — uncaptured; no screenshot.
- Coverage map claim "LAN HTTP mint works on live :4319" has no artifact.
- Stage 2 eyeball: none by plan; confirmed at the Stage 2 gate.

## Gotchas & landmines

- Do not confuse this workstream with [`docs/handoffs/2026-08-18-customer-defect-triage.md`](2026-08-18-customer-defect-triage.md) (BCSA processedBy gate).
- launchd does not `git pull`. Wrapper changes do not reach `:00`/`:30` until Application Support is recopied.
- `writeMockCurl` must keep the `--fail` vs `--fail-with-body` split or A3 will pass against a mock and fail against Jira.
- Keep sealed Stage 4 five-project `EXACT_SOURCE_PROJECTS` and the sealed 12-name roster. Live overlay stays six projects including BCSA.
- `attach-and-comment.sh` is 189 lines (11 under the 200 cap).
- Parent stays orchestrator; spawn implementers for code. TDD. Modules ≤ 200 lines.
- Do not write CDT output outside `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

## Next command to run

```bash
git -C /Users/xuyin/.cursor/worktrees/qa-skills/i2m3 checkout -b cursor/1b5b2eee-s3
npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs
```
