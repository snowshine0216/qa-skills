# Todo: defect-verify

Spec: [defect-verify spec](../docs/2026-11-21-defect-verify-output-rename/SPEC.md) · Plan: `tasks/plan.md`. Every code task is TDD: RED test, then GREEN, then refactor, then commit.
Record the proof (commands + results) under each task when it's done.

## Phase 0
- [x] **T0 Baseline scorecard verify evidence**
  - Proof: tasks/evidence/t0-verify-baseline.json (commit c84a91ab7 code, BCVE-11686 + BCIN-10864 runs/shots/receipts).
  - Acceptance: JSON from today's code, `listVerifyRuns({outputDir: MAIN/output, key})` for BCVE-11686 and BCIN-10864, saved to `tasks/evidence/t0-verify-baseline.json`
  - Verify: the file lists the runs, screenshots and receipts
  - Files: `tasks/evidence/t0-verify-baseline.json`

## Phase 1: Foundation
- [x] **T1 Rename skill** (S/M)
  - Proof: 53e9e3a25; `npx vitest run skills/defect-verify lib/tests/noWorktreeLocalOutputRoot.test.mjs` 31/31.
  - Acceptance: `git mv skills/ready-defects skills/defect-verify`; `lib/rtt`→`lib/verify`, `test/rtt`→`test/verify`, `rtt.mjs`→`verify.mjs`; frontmatter name/command and usage text; `.claude/skills/defect-verify` symlink (old one removed; `.agents/skills` link only if one existed); the guard's test fixture path updated
  - Verify: `npx vitest run skills/defect-verify lib/tests/noWorktreeLocalOutputRoot.test.mjs`; `bash skills/defect-verify/scripts/run.sh --help`
  - Files: `skills/defect-verify/**`, `.claude/skills/*`, `lib/tests/noWorktreeLocalOutputRoot.test.mjs`
- [x] **T2 `start` / `end`** (M)
  - Proof: 4ab16fe0f (subagent); RED 12 failing / 3 unloadable files; GREEN 86/86; subprocess test from a real .claude/worktrees checkout lands in the primary checkout. Live: start BCVE-0 from this worktree → RUN_DIR under /Users/xuyin/Documents/Repository/qa-skills/output/defect-verify/.
  - Acceptance: pure `runFolderName({key, now, runtime})` → `<KEY>/<yyyymmddThhmmZ>-<runtime>`; `start <KEY>` creates `<MAIN>/output/defect-verify/<KEY>/<run>/`, writes the start stamp (`--skill defect-verify`) and prints `RUN_DIR=`; `end <RUN_DIR>` writes the end stamp; an invalid key exits 1; a failed stamp is reported, not fatal
  - Verify: unit tests for naming; subprocess tests with `QA_SKILLS_MAIN_ROOT=<tmp>`, plus one without the override, run from a worktree path, asserting the main root
  - Files: `scripts/lib/verify/runDir.mjs`, `scripts/lib/verify/cli.mjs`, `scripts/verify.mjs`, `scripts/run.sh`, tests
- [x] **T3 Scorecard folder** (M)
  - Proof: 3bd93a1cf; RED 17 failing; GREEN harness-scorecard 209 files / 2616 tests. Old "rtt-verify" stamps are renamed to defect-verify on read (RENAMED_SKILLS) so cost/settle see one skill.
  - Acceptance: `STAMP_SKILLS` gets `defect-verify` in place of `rtt-verify`; `FOLDER_SKILLS['defect-verify'] = ['defect-verify','rtt-verify']`; `STAMPS_ONLY`, `settle/usage.mjs` RTT_SKILL, `costSkills` runSkill, `evidenceFile` ROOTS and regex, `verifyEvidence` ROOT, and the folder text in the UI/comments all say `defect-verify`; function id/label `rtt-verify` unchanged
  - Verify: `npx vitest run skills/harness-scorecard` green with updated fixtures, plus a new fixture where a `"skill":"rtt-verify"` stamp under `defect-verify/` is read, not quarantined
  - Files: `readers/usage/stamps.mjs`, `collector/settle/usage.mjs`, `metrics/costSkills.mjs`, `ui/evidenceFile.mjs`, `ui/verifyEvidence.mjs` (+ comment/UI text and their tests; split into T3a readers / T3b UI if it grows past 5 source files)

## Checkpoint A
- [ ] Focused suites green · [ ] `start` resolves the main root from the worktree

## Phase 2: Trace and cost
- [x] **T4 Step recording** (S/M)
  - Proof: 4ab16fe0f; step open/close → trace.jsonl via appendTrace + buildStageRecord; unwritable dir warns, exit 0.
  - Acceptance: `step <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note]` appends a stage record to `trace.jsonl`; names are limited to the SPEC's step list; `apply` records its own `apply` step when `--run-dir` is given; a write failure prints a warning and exits 0
  - Verify: unit tests (record shape, name validation); subprocess test that writes 2 steps to a temp RUN_DIR; an unwritable dir still exits 0
  - Files: `scripts/lib/verify/steps.mjs`, `cli.mjs`, tests
- [x] **T5 Pure cost rollup** (M)
  - Proof: ae3e467e3; RED module missing; GREEN 29/29. Dedupes repeated message.id/requestId lines; overlap → most recently opened step.
  - Acceptance: `rollupCost({steps, mainUsage, subagents, rates})` → per-step `{wallMs, gateWaitMs, tokens{input,output,cacheRead,cacheCreation}, byModel, usd|null}` + totals; overlapping windows go to `batch-dispatch`; a subagent goes to the run whose RUN_DIR it names; a missing log → `not measured` with a reason; an unknown model → tokens, `usd: null`
  - Verify: unit tests with fixture lines copied (numbers only) from a real log
  - Files: `scripts/lib/cost/rollup.mjs`, `scripts/lib/cost/usageLines.mjs`, tests
- [x] **T6 `report` / `end` writes the cost report** (M)
  - Proof: cherry-picked 3ad540b4f (conflicts in cli.mjs/verify.mjs resolved by hand); report verb + end closes open steps, stamps, writes cost_report.{json,md}.
  - Acceptance: finds the session log from the stamp's runtime and session id (`~/.claude/projects/*/<id>.jsonl` + `<id>/subagents/`); writes `cost_report.json` and `.md` (step, status, wall, gate wait, tokens, USD, totals, rate `as_of`); `end` closes any open step as `failed: not closed` and then reports; `report --json` prints it to stdout; no message text is written
  - Verify: integration test with a temp projects dir (`CLAUDE_PROJECTS_DIR` override); a live run in this session (Checkpoint B)
  - Files: `scripts/lib/cost/sessionLogs.mjs`, `scripts/lib/cost/renderReport.mjs`, `cli.mjs`, tests

## Checkpoint B
- [ ] Live `start BCVE-0` → `step read-ticket open/close` → `end` in this session: the report has tokens and USD; totals match a hand sum of the log over that window; the temp run folder is removed afterwards

## Phase 3: Bug fixes
- [x] **T7 B1 apply hang** (S): `runJira` uses `spawn` with `stdio: ['ignore','pipe','pipe']` and a timeout (`DEFECT_VERIFY_JIRA_TIMEOUT_MS`, default 60000); a timeout → exit 3
  - Proof: b3a9e05e8; RED: stub jira reading stdin hung until the 20 s spawn bound; GREEN 2 stub tests in 743 ms; timeout → exit 3.
  - Verify: RED subprocess test with a stub `jira` on PATH that reads stdin (it hangs today), GREEN after the change
- [x] **T8 B2 close transition** (S/M): pure `pickCloseTransition(transitions, override)`; I/O fetches `/rest/api/3/issue/<KEY>/transitions`; the plan shows the chosen name and id; none or several matches → exit 3 listing the candidates; `DEFECT_VERIFY_CLOSE_TRANSITION` override; `JIRA_RTT_CLOSE_TRANSITION` gone
  - Proof: b3a9e05e8; pickCloseTransition (BCVE payload → Resolve id 31); JIRA_RTT_CLOSE_TRANSITION removed; apply.json written with --run-dir.
  - Verify: unit tests with the BCVE transitions payload (Resolve→Done id 31); cli test where the plan names `Resolve`
- [x] **T9 B4 `to: []`** (S): `build-comment-payload` accepts an empty `to`, so the comment has no mention paragraph
  - Proof: f18b86ad9; RED 4/38 ("to must contain at least one mention"); GREEN jira-cli + lib/jira 118/118.
  - Verify: RED test in `skills/jira-cli/scripts/test/comment/cli.test.mjs`; existing jira-cli tests green
- [x] **T10 B5 version walk** (S/M): a candidate that errors (5xx) is skipped; when nothing is found, fall back to the previous version line, then `latest_official_build_number`
  - Superseded 2026-11-21: origin/main #1242 shipped its own rollover fix (walkSeeds by version line, MAX_UNREADABLE_IN_A_ROW) plus the B6 routes; on merging main the branch's T10 change was dropped and build-inclusion equals origin/main.
  - Proof: f701d206b; RED HTTP 500 aborted the walk (exit 3 UNKNOWN); GREEN build-inclusion 238/238. Confirmed live 2026-11-21: devops latest(m2021) = {latest_container_version 11.7.0100.0001, latest_official_build_number 11.6.1200.0146}.
  - Verify: RED test in `containerWalk.test.mjs` / `latest.test.mjs` reproducing `11.7.0100.0001` → 500
  - Files: `skills/build-inclusion/scripts/lib/{targets,buildTargets,containerWalk}.mjs` (whichever owns the walk), tests

## Checkpoint C
- [ ] `npm test` green

## Phase 4: Docs and guard
- [x] **T11 Docs guard** (S): `lib/tests/verifyDocsOutputRoot.test.mjs` scans the defect-verify SKILL.md, strategy-test `workflows/issue-confirmation.md`, `interaction-skills/screenshots.md`, the receipt topic and `bots/*.md` for `~/Work/qa-runs`, `output/rtt-verify`, `output/ready-defects`
  - Proof: 5f1690d7e; RED 4/5 against old docs; GREEN 5/5 after T12–T13.
  - Verify: RED today, GREEN after T12–T13
- [x] **T12 strategy-test + bots** (M): `rtt-verify-receipt.md` → `defect-verify-receipt.md` (uses `run.sh start/step/end`); `screenshots.md` paths; `issue-confirmation.md` writes to the caller's RUN_DIR, or `output/strategy-test/<KEY>/<run>/` when run on its own; `SKILL.md` link; `bots/jira-bot.md` and `bots/qa-test-bot.md` drop the rtt-verify lines; `lib/run-receipt/tests/skillDocs.test.mjs` updated
  - Proof: 5f1690d7e; lib/run-receipt + guard 76/76.
  - Verify: `npx vitest run lib/run-receipt lib/tests/verifyDocsOutputRoot.test.mjs`
- [x] **T13 defect-verify SKILL.md + README + CHANGELOG** (M): run folder layout, `start/step/end/report` at each step, cost totals in the verdict-gate message, B7 removed, batch mode (one subagent per defect, one approval covering all case lists, separate approval per verdict), env var table, telemetry name; README rows; a CHANGELOG entry
  - Proof: 5f1690d7e; grep criterion: remaining ~/Work/qa-runs hits are only automation-review publish dir and harness-scorecard Grok readers (intended).
  - Verify: guard green; `git grep -nE "ready-defects|output/rtt-verify|~/Work/qa-runs"` outside history paths matches only the intended readers

## Checkpoint D
- [ ] `npm test` green · [ ] grep criterion holds

## Phase 5: Migration and end-to-end
- [x] **T14 `migrate`** (M)
  - Proof: eab77187d + wiring commit; RED module missing; GREEN 28/28; run.sh migrate dry-run test.
  - Acceptance: the planner covers the SPEC table (today's 7 qa-runs folders + worktree jira-bot receipts → `<KEY>/<ts>-claude/`, `tc-*.png` → `screenshots/`; MAIN `rtt-verify/<KEY>/<run>` → `defect-verify/<KEY>/<run>`); the executor copies, checks sha256, removes the source, and removes empty `rtt-verify` roots; identical destination → skip; a differing one → conflict, nothing changed; manifest written; dry-run default
  - Verify: temp-dir integration tests (dry-run writes nothing; apply then apply again = all skipped; a conflict leaves both sides byte-identical)
- [x] **T15 Real migration** (ask first): dry-run output saved to `tasks/evidence/t15-dry-run.txt` and shown to the owner → `--apply` (timing per Q-A) → second run all skipped → `listVerifyRuns` with the new code equals the T0 baseline apart from the folder prefix
  - Proof (2026-11-21T08:33Z): --apply moved 22 items / 564 files / 25,969,667 bytes, manifest <MAIN>/output/defect-verify/_migrated/20261121T0833Z.json (tasks/evidence/t15-apply.txt); second --apply: "Nothing to migrate."; listVerifyRuns for BCVE-11686 + BCIN-10864 equals the T0 baseline apart from the folder prefix (tasks/evidence/t15-verify-after.json); MAIN and worktree output/rtt-verify gone; the 7 BCVE qa-runs folders gone, the 8 older key folders untouched. Re-run `migrate --apply` once after the merge.
- [x] **T16 End to end**: `run.sh list`; `run.sh apply <real KEY> --verdict pass` → exit 4, the plan names the transition from Jira; `npm test` full; review + simplify pass
  - Proof: run.sh list → real queue (BCVE-11808); apply BCVE-11757 --verdict pass → exit 4, "close: jira issue move BCVE-11757 Resolve (transition 31: Resolve -> Done)", nothing written; full vitest 19135 passed / 6 failed (all fix-confirmation installed tests: INSTALLED_SOURCE_ESCAPE because this worktree's node_modules symlinks to the main checkout; branch has 0 lines in skills/fix-confirmation); bats + cleanup-strays passed; reviewer: no blockers, 6 findings fixed (75ccc5f2c..3e007532e).

## Checkpoint: Complete
- [ ] SPEC success criteria 1–7 with evidence · [ ] review findings resolved
