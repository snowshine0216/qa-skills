# Handoff — Required TODOS fixes

## Goal

Land the slim required backlog from [`TODOS.md`](../../tasks/TODOS.md) onto `main`. Plan stages
1–7 are closed. Host-ops reinstall after #757 is done. Leftovers that need a design
decision stay in `TODOS.md`.

Plan: [`docs/superpowers/plans/2026-08-18-todos-required-fixes.md`](../superpowers/plans/2026-08-18-todos-required-fixes.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-todos-required-fixes.md`
- Just closed: **Stage 7 — QPO forward-only review** (PR #756, squashed into `cursor/1b5b2eee` as `8d3439093`)
- Next: **none** — plan Stages 1–7 are complete. Leftovers below are not a plan stage.
- Remaining after that: Codex implicit invocation; excluded-project fixture accounting; local approval provenance; KeepAlive `/myself` pre-listen crash-loop
- Integration branch: `cursor/1b5b2eee` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/i2m3`)

## Branch + PR

- Branch: `chore/check-off-launchd-reinstall` (follow-up from `main` after #757)
- Integration→main PR: https://github.com/xuyin_mstr/qa-skills/pull/757 — MERGED as `16d9f39bb`
- Merged `origin/main` (v0.17.1.14 KeepAlive #754) into integration as `414b92615`
- VERSION: `0.17.1.15`

## Environment & ports

- Live page: http://127.0.0.1:4319/ and http://10.197.104.237:4319/ — `serve-live` on Documents checkout. That URL is CDT, not the QPO error dashboard.
- Production output: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` only. Never write this campaign under `~/.qa-skills` or a worktree `output/`.
- launchd: `com.qa-skills.customer-defect-triage.refresh` and KeepAlive `com.qa-skills.customer-defect-triage`. `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`. Timer runs the Application Support *copy* of `refresh-and-serve.sh`, not this worktree's file.
- Documents checkout is on `main` at `16d9f39bb` (v0.17.1.15). Uncommitted CDA WIP was stashed as `cda-gated-workflow WIP before required-fixes pull`. Restore with `git -C /Users/xuyin/Documents/Repository/qa-skills stash pop` only after switching back to `fix/cda-gated-workflow`.

## Done (with evidence)

- [x] Slim `TODOS.md` + archive — commit `89b6e8c4e`
- [x] Restart `:4319` on Documents `7592a1e66` (v0.17.1.12) serving `run-2026-08-18T17-30`
- [x] Stage 1 — `6b7f78caa` on integration (no `*-s1` PR)
- [x] Stage 2 merged — PR #748 squash `21d7f043b`
- [x] Stage 3 merged — PR #751 squash `84199680c`
- [x] Stage 4 merged — PR #752 squash `60d3211dd`
- [x] Stage 5 merged — PR #753 squash `a3521dce0`
- [x] Stage 6 merged — PR #755 squash `fb078b1fd`
- [x] Stage 7 A1 — 6 files, 167 passed, vitest 4.1.10, exit 0 (2026-08-19 11:17)
- [x] Stage 7 pre-push — 150 files, 2681 passed
- [x] Stage 7 merged — PR #756 squash `8d3439093`
- [x] Merged `origin/main` into integration — `414b92615`. Wrapper auto-merge kept Stage 1 loud-fail (no `nodeRuntime.sh`) plus KeepAlive `last-projection.path` / kickstart. Deploy tests: 2 files, 11 passed, vitest 4.1.10, exit 0 (2026-08-19 11:43)
- [x] Integration→main PR #757 merged as `16d9f39bb` (v0.17.1.15)
- [x] Pre-push on push to `cursor/1b5b2eee`: 150 files, 2683 passed
- [x] Documents `main` pulled to `16d9f39bb`; `install-refresh.sh` exit 0; KeepAlive pid 87526; http://127.0.0.1:4319/ → 200 (2026-08-19 11:56)

## Remaining (ordered)

- [ ] Codex implicit invocation (Stage 4 leftover; not in the Stage 4 milestone) — needs a Codex-side check, not a Claude flag
- [ ] Excluded-project fixture accounting; local approval provenance (in `TODOS.md` Stage 6 list, not in the plan Stage 6 milestone)
- [ ] `serve-live.mjs` still calls Jira `/myself` before listen (KeepAlive leftover from #754)

## Deviations

- Stage 2 used `--fail-with-body` because real curl `--fail -o` writes zero bytes on HTTP 400.
- Remaining-collision suffix is `bar-shot.png-2`, not `bar-shot-2.png`.
- No VERSION bump on stage PRs (Stages 1–7 did not bump; PATCH stacked once at integration→main as `0.17.1.15`).
- Stage 3 5b consume proof is a v5 cue in the simplified 5b prompt (`Coverage Lens Dispositions`), not the full draft body; the agent is still told to `Read` the 4.5 path. Phase 7 keeps both the production H1 and the v5 title line (`Feature QA Plan (KEY)` is not an H1, so it is not stripped).
- Full `npm test` on this worktree: vitest gate red with 6 failures that also fail on pre-Stage-2 integration (CDT stageTrust, missing `@axe-core/playwright`, missing `knowledge/_catalog.json`, missing QPO output tree). Isolation + bats + cleanup green. Pre-push core suites 2681 passed.
- Stage 4 plan listed `cli/resolveMainRoot.mjs`; the fix is `lib/run-trace/mainRoot.sh` calling `load_node_runtime` before that CLI. The CLI itself is unchanged.
- Stage 4 Codex implicit invocation stayed open — out of the plan milestone. Untracked `.codex/config.toml` (`approval_policy = "never"`) is local Codex config, not a skill deny; do not commit it or `output.tar.gz`.
- `mainRootManagedNode.test.mjs` first landing failed `#374` unbounded-exec and spawn-budget gates; bounded with `SMALL_BINARY_TIMEOUT_MS` and raised vitest budgets (second commit, folded into the squash).
- Stage 5 QPO still does not pass `knowledgeDir` into inject; it defaults to repo `knowledge/`, which is durable. Skip stamps live under `knowledgeDir/raw/<source>/<runKey>`, while collect/digest stay on the caller’s per-run staging `rawDir`.
- Stage 6 Retry-After honors integer seconds only (HTTP-date skipped). Missing header sleeps `JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS` (1000); delays cap at `JIRA_HYDRATE_MAX_RETRY_AFTER_MS` (60000). Hydrate concurrency is 4; 429 retries max 3.
- Stage 6 new tests live in the existing A1 flat files, not mirrored `scripts/test/jiraSource/` / `sourceRebuild/` (A1 command names those files).
- Stage 6 review added stale `.rebuild.lock` reclaim (empty leftover or dead pid) and creates a missing nested `outputDir` before the exclusive lock.
- Stage 7 `decorateArtifactOpenPaths` still injects `confineExistingFile` for listing `open_path`; GET `/api/artifact` and served-byte sha256 use `readConfinedArtifact` (no-follow fd). Listing is not the byte-read seam.
- Stage 7 disposition headings are copied from post-validate: `## Verdict After Refactor` and `## Final Disposition`.
- Stage 7 `recordStep` still never throws; a typed migration error means no attempt-1 row is written. `resolveTraceAttempt` itself rethrows `LegacyBackedgeMigrationError`.
- Leftover parking: Codex deny, excluded-project A3 accounting, approval identity, and KeepAlive `/myself` are design questions, not merge blockers. Host-ops reinstall ran after #757 (`install-refresh.sh` exit 0).

## Awaiting human confirmation

- E1 (Stage 1) LAN HTTP Assign & comment after hard-refresh on http://10.197.104.237:4319/ — uncaptured; no screenshot.
- Coverage map claim "LAN HTTP mint works on live :4319" has no artifact.
- Stage 2 eyeball: none by plan; confirmed at the Stage 2 gate.
- Stage 3 eyeball: none by plan; confirmed at the Stage 3 gate.
- Stage 4 eyeball: none by plan; confirmed at the Stage 4 gate.
- E1 (Stage 5) error dashboard for a recovered wiki key — uncaptured. Record: `docs/superpowers/plans/evidence/todos-required-fixes/s5/E1-uncaptured.md`. No QPO dashboard process, `:4319` is CDT and was not listening, no `BCIN-9122` run under Documents output, no `cursor-ide-browser` MCP. User confirmed close including this gap.
- Coverage gap: plan claim "Phase 7 cost lifecycle closes" is A1 **and** E1. A1 green (`runPhase.costRecovery.test.mjs`); E1 uncaptured.
- Stage 6 eyeball: none by plan; confirmed at the Stage 6 gate.
- Stage 7 eyeball: none by plan; confirmed at the Stage 7 gate.
- none new

## Gotchas & landmines

- Do not confuse this workstream with [`docs/handoffs/2026-08-18-customer-defect-triage.md`](2026-08-18-customer-defect-triage.md) (BCSA processedBy gate).
- launchd does not `git pull`. Wrapper changes do not reach `:00`/`:30` until Application Support is recopied via `install-refresh.sh`.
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
- `run.sh` `run_phase` opens cost then calls `runPhase.mjs`; on `SPAWN_MANIFEST` it exits **without** cost close. Recovery via `node …/runPhase.mjs phase7 KEY runDir` used to skip cost `end`; `closeOpenPhaseCost` now appends `kind: end` / `lifecycle: close` after successful dispatch, and **must not** run on `OrchestratorSpawnSignal` (spawn pause stays open).
- Invalid wiki compile manifests (bad JSON, missing file, empty requests) must fail the wiki step; they are not rewritten as `SPAWN_MANIFEST`. Resume with only `wiki_generation` still compiles after `wiki_pending_*` is gone. `compiled` is sticky unless `FQPO_FORCE_WIKI_COMPILE=true` / `patch.force === true`; `failed`/`skipped` are retryable.
- Compile-skip stamp must stay under durable `knowledgeDir/raw`, not per-run `.staging/wiki`.
- Disk identifier names can disagree with Cursor overlays — trust `sed`/`rg` on disk.
- CDT hydrate: `JIRA_HYDRATE_CONCURRENCY = 4`; 429 retry max 3 via `withHydrateRetry`. Search is not retried. `asOf` equal timestamps are allowed; strictly later `fields.updated` fails closed. Ingest prunes only `/^[A-Z][A-Z0-9]+-\d+\.json$/` under `runtime/source`. Rebuild lock is `outputDir/.rebuild.lock` with a `pid` file; live pid blocks, empty/dead pid is reclaimed. Result temp is `.result.${nonce}.tmp`. Generation-read `EACCES`/`EPERM`/`EIO`/`EMFILE`/`ENOSPC` must throw, not `replayMismatchCount: 1`.
- Dashboard artifact bytes: `readConfinedArtifact` realpaths the run root, `O_RDONLY|O_NOFOLLOW` the leaf, then verifies the fd (`/dev/fd/${fd}` and/or `/proc/self/fd/${fd}`, else parent+basename ino match) stays under `root+sep`. Symlink-to-outside is 403 `OUTSIDE_RUN_DIR`, not 404.
- Do not stage `.codex/config.toml` or `output.tar.gz`.
- Documents primary checkout may sit on `fix/cda-gated-workflow` even when SHA equals `main`. After #757 it was switched to `main`; CDA WIP is stash `cda-gated-workflow WIP before required-fixes pull`.

## Next command to run

Workstream closed on `main` at `16d9f39bb`. Leftovers in `TODOS.md` are design questions; do not start them from this handoff.

```
# restore CDA WIP only after leaving main:
git -C /Users/xuyin/Documents/Repository/qa-skills checkout fix/cda-gated-workflow
git -C /Users/xuyin/Documents/Repository/qa-skills stash pop
```
