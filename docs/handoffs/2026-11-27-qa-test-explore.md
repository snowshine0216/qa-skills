# Handoff: qa-test-explore — X7, then ship and merge, then X9 (2026-11-27)

> **Update 2026-11-27 (later):** X7 done; PR #1286 merged (`e2c97f9b`) after code, security and test reviews,
> with fixes F1–F12 in it. X9 attempt 1 **stopped at the canary**: INV_RFR_RESETS_UNDO was never read twice
> (`undoChecked 0`). Lane safety was clean and no explore run happened. See
> [results.md](../plans/2026-11-27-qa-test-explore/results.md). Resume at todo.md X9a and X9b (offline), then X9c,
> on branch `feat/qa-test-explore-x9` (from main). Run the live scripts with the default node (v25,
> `node --use-system-ca`), not nvm's 22.13 (`NODE_OPTIONS=--use-system-ca` is refused there, and the TypeScript
> views need ≥ 22.18). Create the canary's profile root first (`mkdir -p <out>/profiles`).

Follows [2026-11-26-formal-pbt-pilot.md](2026-11-26-formal-pbt-pilot.md). Decision: [ADR 0061](../adr/0061-qa-test-explore-skill.md)
(accepted). Spec: [SPEC.md](../plans/2026-11-27-qa-test-explore/SPEC.md) (approved). Plan and proof per slice:
[plan.md](../plans/2026-11-27-qa-test-explore/plan.md), [todo.md](../plans/2026-11-27-qa-test-explore/todo.md). Live probe:
[probe-2026-11-27.md](../plans/2026-11-27-qa-test-explore/probe-2026-11-27.md).

## Active work

- **Goal:** the explicitly invoked skill `qa-test-explore` (Bombadil exploration after the main testing, report editor
  only in V1, Save on run copies, self-improving), measured on four new-feature pilots (ADR 0061).
- **Owner's order (2026-11-27):** **X7 first; then ship a PR and merge it to main; then X9.** The owner asked for the PR
  and the merge explicitly in chat, and for X9 after the merge.
- **Worktree:** `/Users/xuyin/Documents/Repository/qa-skills-formal-pilot`, branch `feat/formal-pbt-pilot`, head
  `0a9007061` before this handoff (19 commits ahead of `origin/main`, rebased on it after #1281). Nothing pushed.
  Outputs go to the primary checkout `/Users/xuyin/Documents/Repository/qa-skills/output/`; `.env` is there too.
- **Done:** X1–X6 and X8 (see todo.md for each slice's proof). Remaining: **X7**, ship, **X9**.

## Evidence and decisions

- **Checks at `0a9007061`:** vitest `skills/qa-test-explore skills/qa-test-plan skills/harness-scorecard lib/tests` 534
  files pass; `bash tests/formal_integration_pbt_run.sh` 30/30; `bash tests/qa_test_explore_variant.sh` 15/15;
  `bash tests/qa_test_explore_dry.sh` 12/12; `bash skills/qa-test-explore/profiles/report-editor/spec/check.sh` tsc + 5
  Bombadil load checks; a real `explore.mjs run ... --dry-run` against tec-l-1183620 (no login, no credential printed).
  Nothing of X4–X6 has run live yet.
- **Owner decisions:** Save on by default (fenced); one report-mode app per environment may be created; the exploration
  account `QA_EXPLORE_TEC_L_1183620_LIBRARY_USER` / `_PASS` keeps its bypass privileges on purpose (ADR 0061 decision
  7, `skills/qa-test-explore/config/environments.json`); its password is empty on purpose.
- **The exploration account is shared** (user `bxu`: 290 objects in its My Reports, 58 connections seen at once).
  Never close all its connections; close only those created inside our own login windows (`lib/connections.mjs`).
  The change check is the run folder + the originals + the objects the run opened (trace URLs), not a My Reports diff.
- **Persistent object created:** `My Reports/QA_EXPLORE_RUNS` in that account (empty; each run adds and deletes its
  own subfolder). The tec-l-1183620 report-mode app is the existing `APP_FORMAL_BACKTEST_ReportMode`
  (`6B59ABCDB05047AB8692F7C756A46ADA`).
- **Known gaps:** classes whose replay needs a Save, and the two save checks (INV_SAVED_CLEAN, INV_SAVE_ROUNDTRIP), come
  back INCONCLUSIVE (no replay step for `xplSaveAs`, no replay oracle for them). The improver proposals are not used
  by anything automatically (owner approves each). `tec-l-1183620.json` known noise list is empty (see todo.md X2).

## Resume

### Session start

```bash
cd /Users/xuyin/Documents/Repository/qa-skills-formal-pilot
git fetch origin && git status -sb && git log --oneline -3      # expect feat/formal-pbt-pilot, clean
git log --oneline HEAD..origin/main | wc -l                     # main moved? rebase first: git rebase origin/main
export ENV_FILE=/Users/xuyin/Documents/Repository/qa-skills/.env
export NODE_OPTIONS=--use-system-ca                              # never NODE_TLS_REJECT_UNAUTHORIZED=0
```

### 1. X7 — metrics record and scorecard (offline, TDD, a commit per sub-slice)

Contract on main since #1281: `lib/task-metrics/schema.mjs` (`qa-task-metrics/v1`, optional `steps` with groups
`agent | lane | subagent | tla | pbt | gate | machine | unrecorded`), written with `lib/task-metrics/writeIo.mjs` to
`<runDir>/metrics/<slug>.json`. Model to copy: `skills/qa-test-run/scripts/lib/metrics/{record,writeIo,lanes}.mjs` and
`skills/qa-test-run/scripts/metrics.mjs` (cost from the run's own session stamps, clipped to their windows; one
unmeasured session makes the cost `unavailable`, never $0).

- **X7a record:** `skills/qa-test-explore/scripts/lib/metrics/record.mjs` (pure) + `writeIo.mjs` + `explore.mjs metrics
  <exploreDir> [--dry-run]`. Task type `explore_run`, skill `qa-test-explore`, `task_id` = runId, `agent_verdict` =
  the summary's status, `evidence` = `summary.json` (+ `receipts/`). Steps: `agent` (the coordinator session's cost),
  `pbt` (group `pbt`, `machine_seconds` = live seconds from `summary.json` `liveMinutes`), and a `subagent` step
  when the improver ran. `context`: `jira_key`, classes, unknown classes, candidates (CONFIRMED), Bombadil-only
  findings (triage `real` + `--new`), deferred, live minutes, status, profile version.
  SKILL.md: stamp the session (`node lib/run-receipt/stamp.mjs --skill qa-test-explore --run-dir <exploreDir>
  --phase start|end`) and run `explore.mjs metrics` after the run and after triage. Register the builder in
  `lib/tests/taskMetricsAdoption.test.mjs` (and RECORDS_EFFORT if it records owner effort). Bump SKILL.md `version`.
- **X7b scorecard:** `skills/harness-scorecard/scripts/lib/collector/families.mjs` (add `qa-test-explore`);
  `lib/ui/featureRoundTotals.mjs` (`SKILL_COLUMNS` + `exploreUsd` in `TOTAL_KEYS`, so Cost by feature → round
  shows explore cost beside plan and run); outcome metrics in `lib/metrics/catalog.mjs` (for example
  `explore.candidates`, `explore.bombadil-only`, `explore.replay-rate` = CONFIRMED ÷ gated, `explore.live-minutes`)
  and `skills/harness-scorecard/METRICS-CATALOG.md` in the same change; the UI column/colour on the New feature test
  tab. Do not double-count with qa-test-plan's `pbt` stage (that is plan-time PBT; explore is its own skill).
- **Verify:** `npx vitest run skills/qa-test-explore skills/harness-scorecard lib/task-metrics lib/tests`; Playwright
  desktop and mobile, light and dark, of the changed scorecard view, saved under the primary checkout's
  `output/playwright/` (CLAUDE.md frontend rule). Tick X7 in todo.md with the proof.

### 2. Ship — PR and merge (owner asked for both)

1. `git fetch origin && git rebase origin/main`; rerun every check listed under Evidence plus the X7 ones; full
   `npm test` (known failures unrelated to this branch: see the 2026-11-26 handoff "Checks on main").
2. Review before merge (CLAUDE.md step 5): the `code-reviewer`, `security-auditor` and `test-engineer` personas in
   parallel over `origin/main...HEAD`; fix real findings test-first.
3. `git push -u origin feat/formal-pbt-pilot`; `gh pr create` (title e.g. "qa-test-explore: Bombadil exploration skill
   after qa-test-run (ADR 0061), round 5 replay fixes"). The body links ADR 0061, the spec, todo.md, this handoff,
   and lists the checks. No attribution lines.
4. Wait for checks, then `gh pr merge <n> --merge` (main uses merge commits, e.g. #1281). Afterwards update the
   primary checkout only if the owner asks.

### 3. X9 — the first supervised live run with Save on (after the merge)

One live session at a time; stop at the first unexpected result.

1. **Baseline:** account gate (`node bin/strategy-test-account-gate --account QA_EXPLORE_TEC_L_1183620_LIBRARY --url
   <lib> --allow-bypass QA_EXPLORE_TEC_L_1183620_LIBRARY --reason "ADR 0061 decision 7: ..."`, run from the primary
   checkout's folder so it finds `.env`); `QA_EXPLORE_RUNS` empty; note the originals' `dateModified`/`version`;
   count the account's connections (others' sessions are expected).
2. **Canary (check of the checks)** on the formal lane, which is dedicated: `MODE=grid`
   `docs/plans/2026-11-25-formal-integration/pbt/run.sh` on F4 (`2077EB09EB4C62C849138E958B2DCC89`, 3–5 min, see the pbt
   README), `bombadil trace --json`, then `node skills/qa-test-explore/scripts/explore.mjs canary-check <trace.json>`
   must PASS. Formal-lane safety afterwards (close-lane-sessions, inventory identical, pkill, password scan).
3. **Dry run, then the run:** `node skills/qa-test-explore/scripts/explore.mjs run --env tec-l-1183620 --report
   2077EB09EB4C62C849138E958B2DCC89 --key PILOT-X9 --runs 1 --minutes 10 --dry-run`, then the same without
   `--dry-run`. Watch `run-1/run.log`.
4. **Verify the postflight independently:** `summary.json` valid with `status`; `QA_EXPLORE_RUNS` empty again;
   originals unchanged; no connection of the account created in our login windows left; no Chrome on the run's profile
   root; password scan (the account's password is empty, so it scans the admin password and records that). Check
   whether a Save and a fenced Save As happened (run.log / trace: `xplSaveAs`), and whether the Save As readings
   (Save in row, checkboxes) and `#waitBox` behaved as the probe said.
5. **Live facts to confirm or fix test-first:** REST response shapes (`rest/objects.mjs`), browser logout with the
   login token (status 204?), connection windows vs server clock, the gate wiring, INV_SAVE_ROUNDTRIP's Report Objects
   read after a Reload.
6. **Record:** a results section (new `docs/plans/2026-11-27-qa-test-explore/results.md`), tick X9 in todo.md, then
   `explore.mjs triage` / `improve` on the run if it found classes. Then the four new-feature pilots (owner names the
   features; each `--from-run` its qa-test-run folder).

### Never

File Jira issues or notify anyone; set triage for the owner; edit or save an original; close connections outside our
login windows on the shared account; put credentials on argv or in logs; label CONFIRMED without `--reduce`; push or
merge anything other than this PR without the owner.
