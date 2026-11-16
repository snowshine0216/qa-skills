# Handoff: harness-scorecard, Stage 2 built on its branch, owner steps next (2026-11-16)

Start here in a new session. Read this file, then `METRICS-CATALOG.md` and `tasks/plan-milestone-2.md`
(both in `docs/2026-11-14-claim-ledger/`), then run `git status`. **Stage 2 is the next work: jump to
"Next: Stage 2" below.** Steps 1-5 under "Resume" are done and kept as the record.

## Active work

- **Goal (owner):** a reliable AI QA harness, measured. Not for employee review. The scorecard
  measures the Grok Review / Test / Fix Bots, qa-wdio-fix-jobs, qa-test-plan, qa-test-run,
  qa-wdio-author, RTT verify and defect filing from real outputs. Reads are read-only.
- **Shipped on `main`:**
  - #1201 (`3c8345c3c`): Stage 1 scorecard; retires qa-progress (ADR-0052).
  - #1202 (`7399bb274`): the possible-prod queue question and the `review.unchecked-prod` guardrail.
  - #1203 (`4b4c716d6`): Grok bot setup contract (step 3) and the two owner-approved settle rules (step 4).
  - #1204 (`e625fd04b`): first CI run, author PR join, shared `lib/ai-qa/` reader (step 5).
- **Specs and decisions:** `docs/2026-11-14-claim-ledger/`.
  - `METRICS-CATALOG.md` is authoritative for every metric and owner rule.
  - Also: `SPEC-*.md`, `answer-key.md` (signed 2026-11-14), `tasks/plan.md` (Milestone 1),
    `tasks/plan-milestone-2.md` (Milestone 2 plus both 2026-11-15 follow-ups).
- **Skill:** `skills/harness-scorecard/`. Run `bash skills/harness-scorecard/scripts/run.sh <command>`.
  - Commands: `collect`, `serve [--port 8126]`, `status`, `read <source> --dry-run`, `corrections`,
    `schedule install|status|uninstall`.
- **Data:** everything goes to the primary checkout's `output/harness-scorecard/`.
  - `ledger.sqlite`: the ledger.
  - `corrections.jsonl`: your answers, append-only. Never edit or answer it for the owner.
  - `cache/github.json`: the GitHub cache.
  - `logs/collect.log`: the schedule's log.
- **Old worktree:** `.claude/worktrees/sprightly-jumping-barto`. All its branches are merged; safe to
  remove. Start Stage 2 on a new branch from `main`.

## Evidence and decisions

- **Tests:**
  - `npx vitest run skills/harness-scorecard`: 818 pass.
  - Full suite at the #1201 merge: 13,612 pass, 1 fail. The failure is the existing
    `lib/qa-plans/tests/skillBudget.test.mjs` (qa-test-run doc budget), unrelated to this work.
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

- **Browser evidence:** `output/playwright/harness-scorecard/m3-*.png` and `m4-*.png`.
  - Desktop and mobile, zh-CN locale.
  - 0 console errors, 0 Chinese characters, no sideways scroll.
- **Owner decisions (all recorded in the catalog):**
  - Review metrics score the first call; a later hand revision of a review page counts as a false call.
  - A possible-prod call is settled, in this order, by:
    1. your answer;
    2. a hand verdict;
    3. a page revision;
    4. later product evidence (a Fix Bot bounce, or a real defect within 30 days);
    5. a script fix that stayed green (a false prod call).
  - A fix with no PR and no activity for 14 days is abandoned (a failure).
  - A repeat fix of the same TC within 14 days means the earlier fix failed.
  - Discovery coverage:
    - It counts defects on features where you are QA Owner, created on or after 2026-10-01.
    - A defect with no AI label is human-filed.
    - Duplicates are left out.
    - Never ask "did AI find this?".
  - Waits, timeouts, retries, skips and edits outside `tests/` need per-change approval. The
    qa-wdio-fix-jobs SKILL.md and plan template say so too.
  - Daily runs use the branch fixes land on, so the false-fix rates are real.
  - The page is English-only.
- **Known gaps (the data, not bugs):** these keep some metrics marked "partial".
  - 3 hand FAIL lines have no product/script class.
  - 2 folderlevelsharing summaries name TCs only as `_3.._7`.
  - 1 handoff line uses shortened ids (`6468_03`).
  - 2 Grok job-count mismatches and 1 conflicting duplicate TC.
  - 1 broken qa-wdio-fix-jobs JSON file.

## Next: Stage 2 (model and cost receipts per run)

**2026-11-16: the owner answered the 4 questions below**:
1. All four skill groups.
2. The Grok bots write a `grok usage` receipt into their reports.
3. Reported cost only.
4. Reuse each skill's success metric.

The spec is `docs/2026-11-14-claim-ledger/SPEC-stage-2-receipts.md`, which the owner
**approved 2026-11-16**. The plan is `tasks/plan-stage-2.md`, and progress is in `tasks/todo.md`.

**State (2026-11-16): tasks 1-8 are built and reviewed** on branch
`harness-scorecard-stage2-receipts`. The owner asked to push and merge it on 2026-11-16, and
signed the cost answer-key amendment the same day.
- **Tests:** `npx vitest run skills/harness-scorecard lib/run-receipt skills/qa-wdio-fix-jobs
  skills/qa-wdio-author skills/qa-test-plan skills/qa-test-run lib/qa-plans` gives 2,948 passed
  and 1 failed. The failure is the existing `skillBudget` qa-test-run reference count (4 vs 3),
  the same as on `main`. Both `tests/*-session-stamp.sh` pass.
- **Review:** the code-reviewer, security-auditor and test-engineer found nothing critical. All
  important and medium findings are fixed in `e8a3baf66` and `02edf4e34`.
- **Real-data check:** a temp root links the real skill outputs and stamps one copied fix-jobs
  folder with session 5fa581b9.
  - The session row read $23.03 reported, class single, covering 5 rows.
  - Those fix rows got the model `claude-opus-5-5` from usage.
  - Collecting again wrote 0 rows. The live ledger was never written.
- **Browser evidence:** `output/playwright/harness-scorecard/s2-*.png` (desktop, mobile, dark,
  by model, and real data) shows 0 console errors, no sideways scroll and English only.

**Next, in order (owner steps first):**
1. **Owner: push, PR and merge** the branch. Then run `git pull --ff-only` in the primary
   checkout from your own terminal. The schedule runs from there, so it needs the stamps and the
   usage source.
2. ~~Owner: sign the answer-key amendment~~ **Signed 2026-11-16** (`answer-key.md` § Amendments).
3. **Owner: paste the Grok "Usage receipt" block** from `grok-bot-changes.md` into each bot's
   setup. Then run one review day and work through its "After pasting" list.
4. **Task 9, the live check.** After the first real stamped run of each local skill, collect and
   then run `status`. Check that the run's USD equals Claude Code's own session total, and record
   the numbers here.

**Open questions (spec §8, data needed):**
- Does a Codex root rollout's total include its child threads?
- Is `cachedReadTokens` in grok 1.0.62's session totals? If not, Grok tokens stay unknown while
  cost still works.
- If a newer Grok receipt is deleted from qa-runs, an older one replaces the cached reading.
  This is low risk, because archives are kept.

The history below is kept for the record.

- **Ask (original, 2026-11-14):** model and cost receipts per run, so the scorecard can show cost
  per success and compare models (catalog §"Later": "Cost per success, model comparison").
- **What exists:**
  - `stage-2-notes-grok-usage.md`: how to read `grok usage <session-id>` (tokens, turns, cost),
    verified against 34 live sessions on 2026-10-20. The recorder-specific parts are history only.
  - `stage-1-metrics.md` §D.4: model info is sparse. It is in some qa-wdio-fix-jobs events
    (`attempt-start*.json`, `model-routing-receipt.json`) and as `code_engine` in some Grok summaries.
  - Rows already carry a `model` field (often null); author rows read `model` from their receipts
    (`readers/skills/author.mjs`). Stage 1 shows model coverage only.
- **Open questions for the owner (ask before speccing):**
  1. Which runs need receipts first: Grok bots, qa-wdio-fix-jobs, qa-test-run, qa-wdio-author?
  2. The Grok bots run in a remote workspace (`/workspace/reports`). Can `grok usage` be read for
     their sessions from this Mac, or must the bots write a receipt into their reports?
  3. Cost source: reported cost only (never price tokens ourselves, per the notes), or also an
     estimate where none is reported?
  4. What "per success" means per skill (an accepted fix, an approved plan, a merged authoring PR).
- **Exact next action:** run `spec-driven-development` for Stage 2: answer the questions above with
  the owner, then write `docs/2026-11-14-claim-ledger/SPEC-stage-2-receipts.md` for approval.
  Before any code, `git pull --ff-only` in the primary checkout (the schedule runs from there).

## Resume (Stage 1 follow-ups, all done)

**Remaining work, in dependency order:**

1. **Install the schedule from the primary checkout** (it still points at the old worktree).
   - In the primary checkout: `git pull --ff-only`.
   - Then: `bash skills/harness-scorecard/scripts/run.sh schedule install`
   - Then check: `bash skills/harness-scorecard/scripts/run.sh schedule status`
2. **Owner: answer the possible-prod questions.**
   - There are 76 at http://127.0.0.1:8126/#h-queue; start the server with `run.sh serve`.
   - The 10-15 group (40 TCs) has a bulk answer.
   - Do not answer on the owner's behalf.
3. **Grok bot changes** (outside this repo; they stop the backlog coming back):
   - **2026-11-16:** paste-ready setup text is in `grok-bot-changes.md` (next to this folder),
     pinned by `botContract.test.mjs`. Waiting on the owner to paste it into each bot's
     setup and run one review day; then check its "After pasting" list.
   - Test Bot: hand-check every possible-prod call within 2 days. If it can't, write an explicit
     BLOCKED or INCONCLUSIVE verdict with a reason.
   - Review Bot: classify known product issues as "known", not "possible prod". If a TC was
     hand-checked in the last few days, say so on the page.
   - Fix Bot: don't start a script fix on a possible-prod TC until it has a hand verdict.
   - Report formats: a hand FAIL always states product or script; Fix summaries use full TC ids.
4. **Optional rules: DONE 2026-11-16** (owner approved both; catalog `review.prod-precision`).
   - Settle order is now: your answer → the call's own hand verdict → a conclusive hand verdict
     on the same TC within 7 days (nearest, later on a tie) → a known product issue on the call
     (`SKIPPED_KNOWN`, or the page revised to KNOWN: correct) → page revision → later evidence
     → script fix.
   - A real check nearby outranks a KNOWN skip: TC96178_06 was skipped as known on 10-27 but
     hand PASS (script/oracle) on 10-28, so its call stays false.
   - Real data (2026-11-16, after the owner's 104 answers): precision 64/148 (9 pending) →
     64/149 (8 pending); `review.unchecked-prod` 9 → 8. Only BCIN-7840_10 (11-12) moved.
   - Answer key amended: `review.prod-precision` 5/6 → 7/8 (BCIN-9416_12/_13, known), see
     `answer-key.md` § Amendments.
   - Evidence: `output/playwright/harness-scorecard/m5-revision-note-{desktop,mobile}.png`.
5. **Open issues from Milestone 2: DONE 2026-11-16** (branch `harness-scorecard-open-issues`).
   - `author.first-ci-green` **fixed**: it reads the oldest commit that has any checks (CI runs on
     each push's head), via read-only REST GETs, cached by first commit. Commits stay out of
     `gh pr list` (GraphQL node limit). Live: 45 PRs, head 38 green / 7 red vs first run
     30 / 12 / 3 pending. Author PRs: #25357 first run green (checks start at commit 27 of 27),
     #25557 first run red (head green). First collect costs about 260 gh calls once.
   - Keys only mentioned in `~/Work/qa-runs` **closed, not built**: Jira returns 404 for an
     archived issue, so a never-listed key would show as archived without its labels, and the
     scorecard couldn't tell if it was AI-filed. The one such key today (BCIN-10483) is live
     and unlabelled, so it counts as human-filed under your rule.
   - `product_code_touched` **kept**: "any path outside `tests/`" matches your approval rule.
     The review queue now says "edit outside tests/ (product_code_touched)"; the catalog says so.
     Not browser-checked: the live queue is empty, and only the server-side text changed.
   - ai-qa parser **moved** to `lib/ai-qa/` (with `SAFETY_FLAGS`); the scorecard dropped its copy
     of the flags and an unused duplicate fence finder.
   - Author PR numbers: 5 of 7 runs never opened a PR (correct). **Fixed** a real bug: a run's own
     PR never joined (settle looked up `repo#` + `repo#n`), so every row used the key fallback.
6. **Later stages** (from the original ask, not started):
   - Stage 2: model and cost receipts per run.
   - Stage 3: golden datasets for true recall (`defect.recall` is "later-stage").
   - The central knowledge base and the LLM-eval principles.

**Environment facts:**

- Node 25 via nvm. `gh` is at `/opt/homebrew/bin/gh`.
- Push over HTTPS: `git push https://github.com/xuyin_mstr/qa-skills.git HEAD:refs/heads/<branch>`.
  - SSH port 22 is blocked.
  - The pre-push hook runs about 2,250 tests (about 60 s), so give the push a long timeout.
- Jira access is GET-only through `skills/harness-scorecard/scripts/jira-read.sh`; credentials come
  from the jira-cli `.env`. Never print them.
- GitHub access uses read-only `gh` commands.
- Never change the Mac system proxy.
- Never use bare `git stash`.
- Subagent prompts must forbid `git stash` and spawning more agents.
- The schedule runs a wrapper at
  `~/Library/Application Support/qa-skills/harness-scorecard/collect.sh`. macOS privacy settings
  block launchd from running scripts under `~/Documents`.

**Exact next action:** see "Next, in order" under "Next: Stage 2" above.
