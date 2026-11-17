# Handoff: harness-scorecard, Stage 3 built (2026-11-17)

Start here in a new session. Read this file, then `SPEC-stage-3.md`, `METRICS-CATALOG.md` and
`SPEC-by-function.md` (all in `docs/2026-11-14-claim-ledger/`), then run `git status`.

**State (2026-11-17):** Stage 3 (escape recall for New feature test) is merged to `main` (PR from
branch `harness-scorecard-stage3`); the owner signed the answer-key amendment. Next for the owner:
pull `main` in the primary checkout, run a collect, and answer the escape candidates (§ Next 1).
The Stage 2 live check still waits until 2026-11-18 or later (§ Next 2).

## Active work

- **Goal (owner):** a reliable AI QA harness, measured. Not for employee review. The scorecard
  measures these from their real outputs:
  - the Grok Review, Test and Fix Bots;
  - qa-wdio-fix-jobs, qa-test-plan, qa-test-run and qa-wdio-author;
  - RTT verify and defect filing.

  All reads are read-only.
- **Shipped on `main`:**
  - #1201 (`3c8345c3c`): Stage 1 scorecard.
  - #1202 to #1205: the review queue, the guardrail and the Grok bot contract.
  - #1206 (`3a9743727`): Stage 2, model and cost receipts per run.
  - #1210 (`db1301138`): **the scorecard organised by function**, merged 2026-11-17. It covers:
    - Overview cards plus Automation review, RTT verify and New feature test tabs.
    - The headline counts on cards and tabs.
    - Defects placed by the Jira Regression field.
    - The AI-defect lists, with Jira links.
    - Cost, active time and turnaround per function.
    - RTT verify cost from `rtt-verify` evidence.
  - #1211: **the real verify labels**, merged 2026-11-17. It covers:
    - `ai-verify-blocked` = block (`ai-verify-block` kept as an alias) and `ai-verify-failed` = fail.
    - The AI-label search and the changelog label dates read both labels.
    - The "Defects verified: failed" count, the "Still reproduces" outcome and chips for each result.
- **Specs and decisions:** `docs/2026-11-14-claim-ledger/`.
  - `METRICS-CATALOG.md` is authoritative for every metric and owner rule.
  - `SPEC-by-function.md` (approved 2026-11-16; owner answers of 2026-11-17 in §8).
  - `SPEC-verify-labels.md` (owner decisions of 2026-11-17).
  - `SPEC-stage-2-receipts.md`, `grok-bot-changes.md`.
  - `answer-key.md`: every amendment is signed, the last three on 2026-11-17.
- **Skill:** `skills/harness-scorecard/`. Run `bash skills/harness-scorecard/scripts/run.sh <command>`.
  - Commands: `collect`, `serve [--port 8126]`, `status`, `read <source> --dry-run`,
    `corrections`, `schedule install|status|uninstall`.
- **Data:** everything goes to the primary checkout's `output/harness-scorecard/`.
  - `ledger.sqlite` is the ledger.
  - `cache/usage/` holds one usage reading per agent session.
  - `corrections.jsonl` holds the owner's answers. Never edit or answer it for the owner.
- **Owner state on 2026-11-17:**
  - The owner paused the collect schedule while some fix PRs land.
  - The owner pulls the primary checkout and starts the server themselves.
  - The live ledger has not been collected with the #1210 or #1211 code yet. The Regression split,
    the run rows, the regression lists and the 5 blocked verifies appear after the next collect
    (the owner pulls `main` in the primary checkout first).

## Next

### 1. Stage 3: escape recall (merged 2026-11-17; answer-key amendment signed)

**Decided in the interview (owner, 2026-11-17), see `SPEC-stage-3.md`:**
- One recall for the New feature test function: `escape.recall` = AI-found real ÷ (AI-found real +
  confirmed escapes) on features `qa-test-run` tested. `plan.coverage` unchanged. Defect-filing
  recall dropped (`defect.recall` removed). No hand-written golden sets.
- Escape candidate: a Defect linked/parented to such a feature, Regression = Found by new feature
  testing, no `ai-discovered`/`ai-filed`/`ai-missed`; or a customer escape (`ai-escaped` or
  Affected Customers) with any Regression. `ai-assisted` plays no part.
- `ai-missed` = confirmed escape: the owner labels it when filing, or confirms a candidate in Needs
  your input and the scorecard adds the label. **This is the scorecard's only Jira write**
  (`scripts/jira-label.sh add-ai-missed <KEY>`), after the answer is saved, only on the primary data
  root (a preview root logs `PREVIEW_ROOT`), logged to `output/harness-scorecard/jira-writes.jsonl`.
- Each escape gets "missed at" (plan, run, misclassified, filing, out of reach) + free-text reason in
  `corrections.jsonl`. From about 10 confirmed escapes: `run.sh escape-codes` → spawn manifest →
  agent proposes axial codes → owner signs `escape-codebook.md` → `escape.by-code` and code cards.

**Built (commits on the branch, tasks 1–8 of `tasks/plan-stage-3.md`; checklist `tasks/todo-stage-3.md`).**

**Owner next steps:**
1. Done: answer-key amendment signed; merged to `main`.
2. Pull `main` in the primary checkout and run a collect.
3. Answer the escape candidates in Needs your input (13 on the scratch collect of 2026-11-17:
   11 on BCIN-9416 created 10-22 … 10-27, BCIN-10665 and BCIN-10666 on BCIN-10482). Each confirm
   labels the Jira defect `ai-missed`. Check the first `jira-writes.jsonl` line: if it says `AUTH`,
   the Jira token lacks edit permission; the answer still counts and the card offers Retry.

**Known, accepted (security review 2026-11-17, Low):** the preview guard trusts a git checkout used
as both the working directory and the data root; `HARNESS_JIRA_REST_LIB` can swap the REST library
for anyone who controls the server's environment (shared with `jira-read.sh`); `jira-cli`'s curl
passes the token on the command line (pre-existing, visible in `ps`).

### 2. Stage 2 live check: on 2026-11-18 or later (owner: hold until then)

Stage 2 (#1206) code is shipped; this only confirms it on real data. It needs the collect schedule
resumed (the owner paused it) and a few daily runs. Check:
- `apiDurationMs` on the first live Grok usage receipt, at
  `~/Work/qa-runs/<day>-<family>/usage/<bot>-<session>.json`. The reader takes it as active time
  (`TIME_NOT_REPORTED` if missing). None existed on 2026-11-17.
- Session USD equals the last `cost-state.totalCostUSD` once a session exits.
- `cost.*:fixdirect` gets values after fixes settle (3 daily runs).
- Grok review and hand rows are paid by receipts.

**Deferred by the owner (2026-11-17):**
- the By model view's function filter;
- the pipeline drill's "fix success" and "spend" columns.

## Evidence

- **#1210 tests:**
  - `npx vitest run skills/harness-scorecard lib/qa-plans/tests/bots
    lib/tests/noBridgeSelector.test.mjs lib/tests/unbounded-exec.test.mjs lib/run-receipt`:
    1,426 pass.
  - Pre-push core suites: 2,250 pass.
- **Real collect with the #1210 code (scratch data root, 2026-11-17):**
  - Regression split: Yes 12 · new feature 17 · No 1 · not set 0.
  - Automation review: 38 pipeline runs (79 jobs, 995 failed TCs), 12 regression defects, 63 hand
    repros, 28 automation PRs (Grok 14, qa-wdio-fix-jobs 17, 3 PRs had both).
  - RTT verify: 36 verified pass, 0 block. The 0 was the label bug fixed in #1211.
  - New feature test: 6 features with an approved plan, 3 tested, 17 new-feature defects.
  - No-TC to-do: 5.
  - CGWI-9036 is filed through its TC but has Regression = No. That is why pipeline-filed shows
    13 against 12 regression defects.
- **Browser:** `output/playwright/harness-scorecard/counts-*.png`, in the worktree
  `.claude/worktrees/sprightly-jumping-barto`. 0 console errors, no sideways scroll at 390 px,
  English only.

- **#1211 tests:** the same command, 1,442 pass; pre-push core suites green.
- **Real collect with the #1211 code (scratch data root, 2026-11-17):** verify rows pass 36,
  block 5 (BCFR-6784, BCIN-10645, BCIN-10815, BCIN-10816, BCIN-10817; dates from the changelog),
  fail 0. `verify.fallback` = 5 / 41 (12%). Browser:
  `output/playwright/harness-scorecard/verify-labels-{desktop,mobile}.png` in the same worktree.

## Owner decisions (all recorded in the catalog)

**Review and fixes:**
- Review metrics score the first call. A later hand revision of a review page counts as a false
  call.
- A possible-prod call settles by the first of these, in order:
  1. the owner's answer;
  2. the call's own hand verdict;
  3. a conclusive hand verdict on the same TC within 7 days;
  4. a known product issue;
  5. a page revision;
  6. later product evidence (a Fix Bot bounce, or a real defect within 30 days);
  7. a script fix that stayed green (a false prod call).
- A fix with no PR and no activity for 14 days is abandoned, which counts as a failure. A repeat
  fix of the same TC within 14 days means the earlier fix failed.
- Waits, timeouts, retries, skips and edits outside `tests/` need per-change approval.

**Defects:**
- Discovery coverage counts defects on the owner's features, created on or after 2026-10-01.
- Defect → TC uses the TC named in the ticket; only the ids are stored.
- Defect → function uses the Jira Regression field: Yes is Automation review, and Found by new
  feature testing is New feature test.
- Legacy `TC12345_nn` ids get no feature key.

**Cost and time:**
- Cost is reported only, never priced or estimated.
- Receipts count from 2026-11-16.
- Cost is per function for sessions shared within a function.
- Both kinds of time are shown (AI active time and turnaround). A missing date is never estimated.

**Verify labels (SPEC-verify-labels):**
- `ai-verify-failed` is a verdict: the defect still reproduces because it is not fixed, the
  environment is not up to date, or the PR is not merged. It counts in `verify.decided`, not in
  `verify.fallback`, and it is not genuineness evidence either way.
- `ai-verify-blocked` is the fallback; `ai-verify-block` is read as an alias.
- With several verify labels, the one added last wins; without dates, fail > block > pass.

**Bots:**
- RTT verify is done by the Jira Bot (strategy-test) and the QA-Test Bot. Each writes
  `output/rtt-verify/<KEY>/<run>/receipts/evidence.json`.

**Page:**
- The page is English-only.

**Known data gaps** (not bugs; they keep some metrics "partial"):
- 3 hand FAIL lines with no product or script class.
- 2 folderlevelsharing summaries that name TCs only as `_3.._7`.
- 1 handoff line with shortened ids.
- 2 Grok job-count mismatches and 1 conflicting duplicate TC.
- 1 broken qa-wdio-fix-jobs JSON file.

## Environment facts

- Node 25 via nvm. `gh` is at `/opt/homebrew/bin/gh`. Run vitest from the repo root.
- **Git and push:**
  - Push over HTTPS: `git push https://github.com/xuyin_mstr/qa-skills.git
    HEAD:refs/heads/<branch>`. SSH port 22 is blocked.
  - The pre-push hook runs about 2,250 tests (about 60 s).
  - `main` uses squash merges.
  - A worktree session can't run git in the primary checkout; the owner runs
    `git pull --ff-only` there.
  - Never use bare `git stash`. Subagent prompts must forbid `git stash` and spawning more agents.
- **Jira:**
  - Access is GET-only through `skills/harness-scorecard/scripts/jira-read.sh` (`fields`,
    `search`, `issue`, `changelog`). Credentials come from the jira-cli `.env`; never print them.
  - Regression is `customfield_10040`: Yes = 10020, Found by new feature testing = 10384,
    No = 10021.
- **Gates and sandbox:**
  - The forbidden-machinery gate (`lib/tests/noBridgeSelector.test.mjs`) fails on the old selector
    name even in comments; write "orchestrator dispatch".
  - Test child processes need timeouts from `test-support/childTimeouts.mjs`.
  - The bot contract test lets each skill bot name only its own backticked `qa-*` skill.
  - The worktree sandbox rejects heredoc or complex shell commands containing some words. Write
    edit scripts as `.py` files in the scratchpad and run `python3 <file>`.
- **Real-data checks without touching the live ledger:**
  - Run `QA_SKILLS_MAIN_ROOT=<scratch>/root bash skills/harness-scorecard/scripts/run.sh collect`
    after copying the skill outputs' `.md`/`.json` files into `<scratch>/root/output/`.
  - Then `serve` on a spare port with the same variable.
  - Answers given on such a preview are lost.
- **Machine:** never change the Mac system proxy. The schedule runs a wrapper at
  `~/Library/Application Support/qa-skills/harness-scorecard/collect.sh`.
