# Handoff — Required TODOS fixes

## Goal

Clear the slim required backlog in [`TODOS.md`](../../TODOS.md). Stage 4 (small current-path
bugs) is closed on integration. Next session starts Stage 5 (wiki / post-campaign landmines).

Plan: [`docs/superpowers/plans/2026-08-18-todos-required-fixes.md`](../superpowers/plans/2026-08-18-todos-required-fixes.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-todos-required-fixes.md`
- Just closed: **Stage 4 — Small current-path bugs** (PR #752, squashed into `cursor/1b5b2eee` as `60d3211dd`)
- Next: **Stage 5 — Wiki / post-campaign landmines**
  - Milestone: "Resume with only `wiki_generation` compiles; invalid compile manifests are not rewritten as `SPAWN_MANIFEST`; Phase 7 cost gets an `end` on `runPhase.mjs` recovery; failed compile is retryable; compile-skip stamp survives a new run."
- Remaining after that: Stages 6–7 as listed in the plan / `TODOS.md`
- Integration branch: `cursor/1b5b2eee` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/i2m3`)

## Branch + PR

- Branch: `cursor/1b5b2eee`
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/752 — MERGED (squash)
- Integration SHA: `60d3211dd`

## Environment & ports

- Live page: http://127.0.0.1:4319/ and http://10.197.104.237:4319/ — `serve-live` on Documents checkout, hour `run-2026-08-18T17-30` at last restart.
- Production output: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` only. Never write this campaign under `~/.qa-skills` or a worktree `output/`.
- launchd: `com.qa-skills.customer-defect-triage.refresh`, `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`. Timer runs the Application Support *copy* of `refresh-and-serve.sh`, not this worktree's file.
- Stage 5 first command (baseline before red tests):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/final/phase7WikiResume.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiGenerationState.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiInjectionHook.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```

## Done (with evidence)

- [x] Slim `TODOS.md` + archive — commit `89b6e8c4e`
- [x] Restart `:4319` on Documents `7592a1e66` (v0.17.1.12) serving `run-2026-08-18T17-30`
- [x] Stage 1 — `6b7f78caa` on integration (no `*-s1` PR)
- [x] Stage 2 A1 — 3 files, 34 passed, vitest 4.1.10, exit 0 (2026-08-18 18:52)
- [x] Stage 2 A2 — `join(cwd, 'shot1.png')` dry-run does not contain `Unsafe filename`
- [x] Stage 2 A3 — failed-comment fixture contains `errorMessages` + permission sentence; mock requires `--fail-with-body`
- [x] Stage 2 merged — PR #748 squash `21d7f043b`
- [x] Stage 3 A1 — 4 files, 26 passed, vitest 4.1.10, exit 0 (2026-08-19 05:40). `runShSimplifiedArm` asserts `DISPATCHED:phase_v5_analyze`; leftover `FQPO_GENERATOR_CLI` omit refuses one-shot stamp
- [x] Stage 3 A2 — 3 files, 7 passed, exit 0. Fixtures are `validPlan('v5-aliased-test-sha')`, not Current QPO-shaped only
- [x] Stage 3 merged — PR #751 squash `84199680c`
- [x] Stage 4 A1 — 5 files, 67 passed, vitest 4.1.10, exit 0 (2026-08-19 06:13). Suites: `managedCheckout` + `mainRootManagedNode` + `rebaseRunScopedPaths` + `linkedSkillHumanInvocation` + `phase1.test.mjs`
- [x] Stage 4 A2 — `phase1.test.mjs -t PHASE1_ALREADY_DONE` — 1 passed | 6 skipped, exit 0
- [x] Stage 4 pre-push — 149 files, 2675 passed (after spawn-budget fix on `mainRootManagedNode.test.mjs`)
- [x] Stage 4 merged — PR #752 squash `60d3211dd`

## Remaining (ordered)

- [ ] Stage 5 — wiki compile resume / SPAWN_MANIFEST / Phase 7 cost / retry / skip stamp
- [ ] Stage 6 — triage scheduled-rollout gates (before unattended Stage 7)
- [ ] Stage 7 — QPO forward-only review
- [ ] Codex implicit invocation (Stage 4 leftover; not in the Stage 4 milestone)
- [ ] Install the new `refresh-and-serve.sh` onto the launchd Application Support copy so Stage 1 items 2–3 fire on the timer

## Deviations

- Stage 2 used `--fail-with-body` because real curl `--fail -o` writes zero bytes on HTTP 400.
- Remaining-collision suffix is `bar-shot.png-2`, not `bar-shot-2.png`.
- No VERSION bump on the stage PR (Stages 1–4 did not bump; PATCH would stack per stage).
- Stage 3 5b consume proof is a v5 cue in the simplified 5b prompt (`Coverage Lens Dispositions`), not the full draft body; the agent is still told to `Read` the 4.5 path. Phase 7 keeps both the production H1 and the v5 title line (`Feature QA Plan (KEY)` is not an H1, so it is not stripped).
- Full `npm test` on this worktree: vitest gate red with 6 failures that also fail on pre-Stage-2 integration (CDT stageTrust, missing `@axe-core/playwright`, missing `knowledge/_catalog.json`, missing QPO output tree). Isolation + bats + cleanup green. Pre-push core suites 2675 passed.
- Stage 4 plan listed `cli/resolveMainRoot.mjs`; the fix is `lib/run-trace/mainRoot.sh` calling `load_node_runtime` before that CLI. The CLI itself is unchanged.
- Stage 4 Codex implicit invocation stayed open — out of the plan milestone.
- `mainRootManagedNode.test.mjs` first landing failed `#374` unbounded-exec and spawn-budget gates; bounded with `SMALL_BINARY_TIMEOUT_MS` and raised vitest budgets (second commit, folded into the squash).

## Awaiting human confirmation

- E1 (Stage 1) LAN HTTP Assign & comment after hard-refresh on http://10.197.104.237:4319/ — uncaptured; no screenshot.
- Coverage map claim "LAN HTTP mint works on live :4319" has no artifact.
- Stage 2 eyeball: none by plan; confirmed at the Stage 2 gate.
- Stage 3 eyeball: none by plan; confirmed at the Stage 3 gate.
- Stage 4 eyeball: none by plan; confirmed at the Stage 4 gate.

## Gotchas & landmines

- Do not confuse this workstream with [`docs/handoffs/2026-08-18-customer-defect-triage.md`](2026-08-18-customer-defect-triage.md) (BCSA processedBy gate).
- launchd does not `git pull`. Wrapper changes do not reach `:00`/`:30` until Application Support is recopied.
- `writeMockCurl` must keep the `--fail` vs `--fail-with-body` split or A3 will pass against a mock and fail against Jira.
- Keep sealed Stage 4 five-project `EXACT_SOURCE_PROJECTS` and the sealed 12-name roster. Live overlay stays six projects including BCSA.
- `attach-and-comment.sh` is 189 lines (11 under the 200 cap).
- Parent stays orchestrator; spawn implementers for code. TDD. Modules ≤ 200 lines.
- Do not write CDT output outside `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- `run.sh` unsets `FQPO_GENERATOR_CLI` at process start; do **not** unset `FQPO_GENERATOR` (inherited env is a supported default). First-entry + leftover env comprehensive still stamps via env (intended). The bug was CLI one-shot on a later unstamped key.
- Post-2.5 stamp read is `printTaskGeneratorStamp.mjs` (`readGeneratorStamp`). A failed read fails the run; unknown/missing stamp is still comprehensive (do not infer simplified). Phase 4c `drafting_mode` still uses `node -e` + `2>/dev/null || true`.
- Managed-clone `qa_skills_emit_repo_root` loads node only on `/.grok|/.codex|/.claude/worktrees/` prefixes. This Cursor worktree is not managed; usage-error exec budgets stay on the git-common-dir path.
- New subprocess tests under `lib/run-trace/tests/` must declare `timeout:` on every `spawnSync` and size the vitest budget as `spawns × MAX_ATTEMPTS × timeout + 5000` (`test-support/spawnResilient.mjs`).
- Copied-run rebase discovers a minted `/runs/<id>/` only when the caller’s `runId` is **not** minted; a minted `runId` still match-or-identities so other-run paths stay unchanged.

## Next command to run

```bash
git -C /Users/xuyin/.cursor/worktrees/qa-skills/i2m3 checkout -b cursor/1b5b2eee-s5
npx vitest run skills/qa-plan-orchestrator/scripts/test/final/phase7WikiResume.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiGenerationState.test.mjs skills/qa-plan-orchestrator/scripts/test/final/wikiInjectionHook.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```
