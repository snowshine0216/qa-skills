# Handoff: harness-scorecard, by-function view with the owner answers of 2026-11-17 (2026-11-17)

Start here in a new session. Read this file, then `METRICS-CATALOG.md` and
`SPEC-stage-2-receipts.md` (both in `docs/2026-11-14-claim-ledger/`), then run `git status`.
**The next work is an enhancement the owner will bring before Stage 3.** Spec it first
(`spec-driven-development`); see "Next" below.

## Active work

- **Goal (owner):** a reliable AI QA harness, measured. Not for employee review. The scorecard
  measures the Grok Review / Test / Fix Bots, qa-wdio-fix-jobs, qa-test-plan, qa-test-run,
  qa-wdio-author, RTT verify and defect filing from real outputs. Reads are read-only.
- **Shipped on `main`:**
  - #1201 (`3c8345c3c`): Stage 1 scorecard; retires qa-progress (ADR-0052).
  - #1202 (`7399bb274`): the possible-prod queue question and the `review.unchecked-prod` guardrail.
  - #1203 (`4b4c716d6`): Grok bot setup contract and the two owner-approved settle rules.
  - #1204 (`e625fd04b`): first CI run, author PR join, shared `lib/ai-qa/` reader.
  - #1205 (`899ac50f3`): handoff pointing at Stage 2.
  - #1206 (`3a9743727`): **Stage 2, model and cost receipts per run** (spec approved and cost
    answer-key amendment signed by the owner, both 2026-11-16).
- **Specs and decisions:** `docs/2026-11-14-claim-ledger/`.
  - `METRICS-CATALOG.md` is authoritative for every metric and owner rule (§3 Cost for Stage 2).
  - `SPEC-stage-2-receipts.md`, `answer-key.md` (signed 2026-11-14; cost amendment signed
    2026-11-16), `tasks/plan-stage-2.md`, `tasks/todo.md`, `grok-bot-changes.md`.
- **Skill:** `skills/harness-scorecard/`. Run `bash skills/harness-scorecard/scripts/run.sh <command>`.
  - Commands: `collect`, `serve [--port 8126]`, `status`, `read <source> --dry-run`, `corrections`,
    `schedule install|status|uninstall`.
  - The schedule collects at 09:00 and 15:00 local from the primary checkout (pulled to #1206 on
    2026-11-16).
- **Data:** everything goes to the primary checkout's `output/harness-scorecard/`.
  - `ledger.sqlite`: the ledger. `cache/usage/`: one usage reading per agent session.
  - `corrections.jsonl`: the owner's answers, append-only. Never edit or answer it for the owner.
  - `cache/github.json`: the GitHub cache. `logs/collect.log`: the schedule's log.
- **Worktree:** `.claude/worktrees/sprightly-jumping-barto`, branch `harness-scorecard-stage2-status`
  (this handoff). Start new work on a new branch from `main`.

## Stage 2 live status (collect at 2026-11-16 17:37 CST)

Stage 2 is merged and the schedule reads usage. No cost number shows yet, for the three reasons
below; none is a bug.

- **Stamps: working.** 4 qa-wdio-fix-jobs runs wrote a stamp, from 2 Claude Code sessions:

  | Session | Run folders | Class | Fix rows |
  |---|---|---|---|
  | `efd55abd` | `ReportEditor-20261116`, `ReportEditor-20261116-slice2` | shared-skill | 32 |
  | `ac1a9b34` | `Snapshots_Blade`, `ColorThemeDark_WDIO` | shared-skill | 2 |

  `Snapshot_E2E` and `WDIO_ReleaseWrokingSet_All` have no stamp: they ended at findings and a bug
  draft and never reached `validate` or `pr-body`, the two steps that stamp (as designed).
- **1. No USD reading yet.** Both sessions read `not-covered` / `NO_USAGE`. Claude Code writes its
  `cost-state` record only at session save points (exit, resume, `/rename`), not every turn, and
  both sessions were still open. The cache lets a later `reported` reading replace `not-covered`,
  so the first collect after a session exits picks up its USD.
- **2. Nothing settled yet.** All 34 matched fix rows are `open`: a fix settles after it stays
  green in the next 3 daily runs. So every `cost.*` and `tokens.*` metric for `fixdirect` is
  `NOTHING_TO_MEASURE` / `NO_ELIGIBLE_SESSIONS`, and the rows have no model yet.
- **3. No Grok receipt.** Neither `~/Work/qa-runs/20261116-afternoon` nor
  `20261116-reporteditor` (nor `review-html/` or their archives) has a `usage/` file, and nothing
  in them mentions `grok usage` or `GROK_SESSION_ID`. The owner pasted the block on 2026-11-16, so
  today's review may have run before it took effect. `cost.coverage:review` reads 0/98 (partial).
  **Check the next review day**; if `usage/` is still missing, the bots skipped the step: recheck
  each bot's setup against `grok-bot-changes.md` § Usage receipt.
- **Collects:** 15:01 was the first collect with usage. It wrote 148 rows: 98 new review TCs,
  34 fix rows, 7 rows marked `modelSource: declared`, 2 session rows and 7 others from new data.
  17:37 (run by hand) wrote 11: the 2 later stamps turned both sessions shared-skill.

**Task 9 (live check), still open:**
1. After `efd55abd` and `ac1a9b34` exit: collect, then check each session row's USD equals the
   last `cost-state.totalCostUSD` in its log under `~/.claude/projects/`.
2. After the fixes settle (3 daily runs): `run.sh status` should show `cost.coverage:fixdirect`
   and `cost.per-success:fixdirect` with values; record them here.
3. After the next Grok review day: the review / hand rows should be paid by receipts.

**Things the live data showed (candidates for later, not decided):**
- A session that fixes several folders is `shared-skill`: its cost counts for the skill, but no
  single row gets a cost. Today both sessions are like this.
- A session's total includes all its work, before and after the stamp.
- A long session shows no cost until it exits, resumes or is renamed.

**Open questions (spec §8, data needed):**
- Does a Codex root rollout's total include its child threads?
- Is `cachedReadTokens` in grok 1.0.62's session totals? If not, Grok tokens stay unknown while
  cost still works.
- If a newer Grok receipt is deleted from qa-runs, an older one replaces the cached reading
  (low risk: archives are kept).

## Next

1. **Scorecard by function: built on branch `harness-scorecard-by-function`, not pushed.**
   Spec `SPEC-by-function.md` and plan `tasks/plan-by-function.md`, both approved by the owner
   2026-11-16. Tasks 2-8 are done and committed (tests: 1,346 pass in `skills/harness-scorecard`):
   - Defect → TC link from the ticket text (only ids kept); bots' `Evidence:` lines and the
     `receipts/evidence.json` reader; Claude/Grok active time on usage readings; `handAt`,
     author `mergedAt`.
   - 93 catalog ids (was 61): `verify.fallback`, the `verify` skill key, `time.active-*`,
     `cost.total:<fn>`, `time.active-total:<fn>`, five `turnaround.*`; `feature` and `pipeline`
     dimensions.
   - API: `/api/functions`, `/api/pipelines`, `/api/verified`, `/api/untagged`, `/api/features`.
   - Page: Overview (function cards, then every existing section unchanged) and three function
     tabs. Browser evidence: `output/playwright/harness-scorecard/live-*.png` (worktree).
   - Checkpoint A (real collect into a temp root, 2026-11-16): 8 AI defects pipeline-filed via
     the ticket's TC, 21 unlinked, no ticket text stored; 63/63 hand verdicts carry `handAt`;
     session ac1a9b34 reported $38.46 and 4.1 h active time. Checkpoint B: `status` lists all
     93 ids with a state.
   - Checkpoint C done (code-reviewer, security-auditor, test-engineer): no Critical/High
     security finding; fixes in `e09eec6fa` and `f945fbfd7`.
   - **Owner answers of 2026-11-17 (spec §8), built:** Jira Regression field (`regression`,
     `workflowBasis`; Yes → pipeline, Found by new feature testing → qa-test-run); headline
     counts on cards and tab tops (`/api/functions` → `counts`); `/api/ai-defects` (regression and
     new-feature lists, split by Regression); Jira links on every defect key; one qa-test-run run
     row per run (never a metric or cost unit); RTT verify cost from `rtt-verify` runs (Jira Bot and
     QA-Test Bot evidence lines in `bots/`). By-function answer-key amendment signed; the
     By model function filter and the drill's fix success / spend columns are deferred.
   - Real collect into the scratch root (2026-11-17): Regression split Yes 12 · new feature 17 ·
     No 1 · not set 0; counts 38 pipeline runs (79 jobs, 995 failed TCs), 12 regression defects,
     63 hand repros, 28 automation PRs, 36 verified pass, 0 block, 6 features with an approved
     plan, 3 tested, 17 new-feature defects; to-do down to 5 (Yes, no TC named). CGWI-9036 is
     pipeline-filed by its TC but Regression = No, so defect.count shows 13 vs 12 regression.
     Browser evidence: `output/playwright/harness-scorecard/counts-*.png` (worktree).
   - Both answer-key amendments signed by the owner (2026-11-17). Shipped as a PR, squash-merged
     to `main` at the owner's request; the owner pulls the primary checkout and starts the server.
   - **Next:** 2026-11-18, check `apiDurationMs` on the first live Grok usage receipt (the owner
     paused the schedule on 2026-11-17 while fix PRs land; none existed that day).
2. **Task 9** above, as the data arrives (no code expected).
3. **Stage 3:** golden datasets for true recall (`defect.recall` is "later-stage"). Later: the
   central knowledge base and the LLM-eval principles.

## Evidence

- **Tests (at #1206):** `npx vitest run skills/harness-scorecard lib/run-receipt
  skills/qa-wdio-fix-jobs skills/qa-wdio-author` plus the pre-push core suites: 4,555 pass.
  The wider run adds only the existing `lib/qa-plans/tests/skillBudget.test.mjs` failure
  (qa-test-run reference count, 4 vs 3), the same as on `main`.
- **Browser:** `output/playwright/harness-scorecard/s2-*.png` (Stage 2: desktop, mobile, dark,
  by model, real data) and `m3-*`, `m4-*`, `m5-*` (Stage 1). 0 console errors, English only, no
  sideways scroll.
- **Real numbers (2026-11-15, after the owner answered the first 49 questions):**

| Metric | Value |
|---|---|
| Review Bot precision | 8/44, 113 pending |
| Review Bot recall (observed) | 8/12 |
| Test Bot conclusive | 49/63 |
| Pipeline fallback | 24/897 |
| Defect precision | 23/23 |
| Discovery coverage | 13/47 |
| Fix Bot success | 7/38 |
| Fix Bot precision | 7/20 |
| qa-wdio-fix-jobs (direct) success | 19/61 |
| qa-test-plan approved | 8/8 |
| Verify coverage | 26/36 |
| Escapes | 0/63 |
| Guardrail `review.unchecked-prod` | 113/157 (72%) |

  After the owner's 104 answers (2026-11-16): `review.prod-precision` 64/149 (8 pending),
  `review.unchecked-prod` 8.

## Owner decisions (all recorded in the catalog)

- Review metrics score the first call; a later hand revision of a review page counts as a false call.
- A possible-prod call settles, in order, by: the owner's answer → the call's own hand verdict →
  a conclusive hand verdict on the same TC within 7 days → a known product issue → page revision
  → later product evidence (a Fix Bot bounce, or a real defect within 30 days) → a script fix that
  stayed green (a false prod call).
- A fix with no PR and no activity for 14 days is abandoned (a failure). A repeat fix of the same
  TC within 14 days means the earlier fix failed.
- Discovery coverage counts defects on features where the owner is QA Owner, created on or after
  2026-10-01; no AI label = human-filed; duplicates left out; never ask "did AI find this?".
- Waits, timeouts, retries, skips and edits outside `tests/` need per-change approval.
- Daily runs use the branch fixes land on, so the false-fix rates are real.
- The page is English-only.
- **Stage 2:** receipts for all four skill groups; the Grok bots write a `grok usage` receipt;
  reported cost only (never price or estimate tokens); "per success" reuses each skill's success
  metric; receipts count from `RECEIPTS_SINCE` = 2026-11-16.

**Known data gaps (not bugs; they keep some metrics "partial"):** 3 hand FAIL lines with no
product/script class; 2 folderlevelsharing summaries naming TCs only as `_3.._7`; 1 handoff line
with shortened ids (`6468_03`); 2 Grok job-count mismatches and 1 conflicting duplicate TC;
1 broken qa-wdio-fix-jobs JSON file.

## Environment facts

- Node 25 via nvm. `gh` is at `/opt/homebrew/bin/gh`. Run vitest from the repo root.
- Push over HTTPS: `git push https://github.com/xuyin_mstr/qa-skills.git HEAD:refs/heads/<branch>`.
  SSH port 22 is blocked. The pre-push hook runs about 2,250 tests (about 60 s), including a gate
  that every test child process has a timeout from `test-support/childTimeouts.mjs`.
- A worktree session can't run git in the primary checkout; the owner runs
  `git pull --ff-only` there from their own terminal.
- Jira access is GET-only through `skills/harness-scorecard/scripts/jira-read.sh`; credentials come
  from the jira-cli `.env`. Never print them. GitHub access uses read-only `gh` commands.
- Never change the Mac system proxy. Never use bare `git stash`. Subagent prompts must forbid
  `git stash` and spawning more agents.
- The schedule runs a wrapper at
  `~/Library/Application Support/qa-skills/harness-scorecard/collect.sh`. macOS privacy settings
  block launchd from running scripts under `~/Documents`.
- The forbidden-machinery gate (`lib/tests/noBridgeSelector.test.mjs`) fails on the old selector
  name even in comments; write "orchestrator dispatch".
