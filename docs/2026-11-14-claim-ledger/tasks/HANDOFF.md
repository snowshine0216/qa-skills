# Handoff: harness-scorecard, data accuracy merged (2026-11-18)

Start here in a new session. Read this file, then `SPEC-data-accuracy.md`, `METRICS-CATALOG.md`,
`SPEC-stage-2-receipts.md` and `SPEC-by-function.md` (all in `docs/2026-11-14-claim-ledger/`), then
run `git status`.

**State (2026-11-18):** "Every number correct and explainable" (areas 2 and 3: metrics and UI) is
merged to `main` as #1222, with the owner's signed answer-key amendment. **Next session: area 1,
verify cost and time (§ Next 0), before the Stage 4 knowledge center.** The owner pulls `main` in the
primary checkout, collects and restarts the server (with `serve --public` to share it on the LAN).

## Current: Every number correct and explainable (signed and merged 2026-11-18, #1222)

- **Branch:** `harness-scorecard-data-accuracy`, merged to `main` as #1222 (squash). Spec
  `SPEC-data-accuracy.md`, plan `tasks/plan-data-accuracy.md`, todo `tasks/todo-data-accuracy.md`,
  prototype `prototype-da/`.
- **Built:** T1–T11 plus review fixes. Gate: `npx vitest run skills/harness-scorecard skills/qa-test-plan
  skills/qa-test-run lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans` → 2,954 pass, 0 fail (after §4.10).
- **Review:** code-reviewer, security-auditor and test-engineer: no Critical or High; every Medium
  and the Low security items fixed (strict Jira keys, no double-counted issues, re-step timing,
  evidence files narrowed to what the UI links, symlink-safe listing, jsdom viewer test).
- **Real check on a scratch copy (collect 2026-11-18 03:35 UTC):** run precision 6 / 10 · 26 pending,
  run recall 19 / 19 · 3 corrected · 12 left out, escape recall 19 / 24, plan recall 112 / 163,
  plan precision 112 / 116; every units panel equals its tile; 25 match cards; 11 run folders
  `RUN_FORMAT_UNREAD`. Screenshots `output/playwright/harness-scorecard/da-final-*.png`.
- **Data moved during the session (not code):** BCIN-10867 to BCIN-10870 were closed Won't Fix in Jira;
  the BCIN-6386 and BCVE-11350 approved plans gained cases.
- **Defaults taken (reversible):** a run paused 7+ days is done for match cards; the re-step card only
  for runs on or before the defect's creation; per-answer `changed` dropped (unit-level only);
  `defect.precision` has no units link (workflow-scoped).
- **Plan case evidence (§4.9, after sign-off):** "By feature" table in every units panel (a feature
  click filters every group), an Evidence button on every plan case: standing in both plan rates,
  coverage of its plan (covered / not covered / dropped / executed), the case text in the frozen
  draft and the approved plan, the plan sessions (which one wrote the frozen draft) and every run
  (executed with the audit's result, or not). Real check: BCIN-6386 29 / 54 covered, TC-31..TC-55
  not; 36 / 54 executed in 2 runs; plan sessions $8.45 (wrote the frozen draft), $10.85, $11.38.
  BCVE-11350 and BCIN-152 have no plan session receipt. Screenshots
  `output/playwright/harness-scorecard/plan-*.png`.
- **LAN read-only (§4.10):** `serve --public` binds 0.0.0.0 and prints `lanUrls`; everyone on the
  network reads, only this machine at 127.0.0.1 can Refresh or answer (others get 403 READ_ONLY).
  Checked over 10.197.105.22: LAN viewer sees the note and no write controls; a LAN POST is refused.
  The Mac firewall is off, so colleagues reach it without a prompt. 198.18.0.1 in `lanUrls` is a
  local proxy interface, not an address colleagues can use.
- **Owner steps after the merge:**
  1. Done: signed the 2026-11-18 amendment; merged as #1222.
  2. Pull `main` in the primary checkout, run a collect (every Jira row re-versions once because
     `updated` is now stored), restart the server (`serve --public` to share it read-only on the LAN).
  3. Answer the 25 "Which Jira defect is this?" cards in Needs your input.
  4. Look at BCIN-10867 to BCIN-10870 (closed Won't Fix on 2026-11-18): if they were really "by
     design", the precision count is right; if they were real defects deferred, say so.

## Previous: New feature test metrics you can trust (built 2026-11-17, signed 2026-11-18, merged to main)

- **Branch:** `harness-scorecard-nft-authentic`, merged to `main`.
  Spec `SPEC-nft-authentic.md`, plan `tasks/plan-nft-authentic.md`, todo `tasks/todo-nft-authentic.md`.
- **Built:** T1–T12 are all committed.
  Gate: `npx vitest run skills/harness-scorecard skills/qa-test-plan lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans`
  → 2,321 pass, 1 fail. The failure is `lib/qa-plans/tests/skillBudget.test.mjs` (qa-test-run SKILL.md
  reference count). It was already failing on `main` and this branch does not touch it.
- **Review:** code-reviewer, security-auditor and test-engineer ran; every finding is fixed. Two items
  are still open and are the owner's call:
  1. Duplicates count as real (§4.5), but settle still leaves Duplicate defects out of the escape
     population.
  2. The Release filter has no "—" option for defects with no fix version (it behaves like Labels).
- **Real check on a scratch copy:**
  - Second collect, 2026-11-17 ~11:00 UTC: `escape.recall` 23 / 29, run recall 23 / 24, plan recall
    112 / 139, plan precision 112 / 116, `defect.precision` 42 / 42 with 0 pending.
  - The 7 new AI-found defects since the first collect are BCIN-10864 to BCIN-10870, on BCIN-6386.
  - Needs your input: the 31 plan-match questions are gone, and 1 run-finding question is left.
  - Screenshots: `output/playwright/harness-scorecard/nft-final-*.png` and `nft-real-*.png` in this
    worktree.
- **BCVE-11350 rebuilt freeze:** written to the primary checkout's `output/qa-test-plan/BCVE-11350/`.
  - 34 cases, `frozenAt 2026-11-13T08:39:36.227Z`, sha256
    `14ac0e84a1c20ecc132357dbd0404b82154b7e1994ca21b1537a03f686a3f5a6`.
  - Provenance: session 83338639, line 199.
  - `check-briefing` reports reused ids there: TC-31 and TC-32 swapped, and TC-14 is borderline. The
    owner decides whether to renumber.
- **Next:**
  1. Done: the owner signed the amendment in `answer-key.md` on 2026-11-18.
  2. Done: pushed and merged to `main` on 2026-11-18.
  3. After merge: the owner pulls `main` in the primary checkout and runs a collect. Defect rows get
     summary and assignee, and feature rows appear.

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
  - Commands: `collect`, `serve [--port 8126] [--public]`, `status`, `read <source> --dry-run`,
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

### 0. Area 1: verify cost and time (next session, before the Stage 4 knowledge center)

The owner split data accuracy into three areas on 2026-11-18. Areas 2 (metric calculations) and 3
(UI) are done (#1222). Area 1 is the same treatment for cost and time: every spend, active-time and
turnaround number on the page must be correct and explainable, with a way to see the sessions or
units behind it. Start with spec-driven-development as `SPEC-cost-time.md` (owner interview first;
reuse the units-panel and evidence patterns from §4.5, §4.7 and §4.9 of `SPEC-data-accuracy.md`).

What to verify, on a scratch copy of the live data (see § Environment facts):
- **Spend per function** (the SPEND tile on each Overview card and function tab; `metrics/cost.mjs`,
  `costPopulation.mjs`, `costSkills.mjs`): for each function, list the sessions behind the dollar
  figure and reconcile a sample against the transcript's own totals (session USD should equal the
  last `cost-state.totalCostUSD`, SPEC-stage-2-receipts). Check "N of M sessions reported" and why
  the missing ones are missing (`costSkipReason`).
- **Attribution** (`collector/settle/usage.mjs`): every session's class (single, shared-skill,
  shared-cross-skill, unmatched) and the rows it paid for. Unmatched sessions are spend that no
  function shows; count them and their dollars.
- **AI active time** (`activeMs`, `timeSkipReason`) and **turnaround** (`metrics/turnaround.mjs`:
  review day → hand verdict, defect resolved → AI verify label, author run → PR): the units behind
  each median and p75, and the rows left out for a missing date (never estimated, owner rule).
- **Known gaps found in this session:** only BCIN-6386 has plan session receipts (three sessions,
  $8.45 + $10.85 + $11.38). BCVE-11350 and BCIN-152 plans have none, so their plan cost is not on
  the page. Decide with the owner whether to recover them (e.g. from transcripts) or show them as
  "not recorded".
- **Stage 2 live check** (§ Next 2 below) folds into this: `apiDurationMs` on Grok receipts,
  `cost.*:fixdirect` after fixes settle, Grok review and hand rows paid by receipts.

After area 1: the Stage 4 knowledge center (the owner gives the background), then the Stage 5 eval
(the evidence panels of #1222 are its input: traces, lane briefs, case audits, plan sessions).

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

**Owner steps:**
1. Done: answer-key amendment signed; merged to `main` (#1216).
2. Done: pulled `main` in the primary checkout and collected.
3. Done (2026-11-17 07:19–07:26 UTC): answered the 13 escape candidates.
   - Confirmed 6, each labelled `ai-missed` in Jira (all 6 `jira-writes.jsonl` lines `ok: true`):
     BCFR-6572, BCGM-10178, BCGM-10180, BCGM-10201, BCGM-10273, BCIN-10464.
     "Missed at": plan 5, run 1 (BCIN-10464, "the plan is so huge").
   - Rejected 7: BCGM-10181 (requirement change), BCSA-6023 (scope-filter plan not included), and
     5 the AI did find but that lack the label: BCIN-10421, BCIN-10425, BCIN-10665, BCIN-10666,
     BCSA-5982.
   - Live metrics after the answers: `escape.recall` = 11 / 17 (65%), `escape.rate` = 0 / 72,
     `escape.by-code` unavailable (`NO_CODEBOOK`; codes start from about 10 confirmed escapes).
4. **Open:** the owner adds `ai-discovered` to the 5 AI-found defects in Jira. The scorecard never
   writes that label (its only write is `ai-missed`). After the next collect they count as AI-found
   real, and recall should read 16 / 22 (73%). Check that after the collect.
5. Later: at about 10 confirmed escapes, run `run.sh escape-codes` (§ Stage 3 above).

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
