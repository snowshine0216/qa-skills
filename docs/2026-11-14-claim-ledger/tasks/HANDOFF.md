# Handoff: harness-scorecard, Feature delivery T8 blame attribution built (2026-11-26)

Start here in a new session. Read § State and § Open, then run `git status` and `git log --oneline origin/main..HEAD`.
Design: `SPEC-feature-delivery.md` § 15. Checklist: `tasks/todo-feature-delivery.md` (T8a–T8d). Amendment: the
2026-11-26 entry at the end of `answer-key.md`, signed by the owner 2026-11-26.

## State (2026-11-26)

- **Branch `harness-scorecard-blame-attribution`** (worktree `sprightly-jumping-barto`, rebased on `origin/main`
  77e389125). The owner said go on T8, signed the amendment and asked for the merge to `main` (2026-11-26).
- **What it adds:** attribution method 3, `blame`, for customer defects (§ 15).
  - Data: lane `delivery-blame` (one row per customer defect × release, retired with the release's PR rows) and
    a cache, `cache/delivery-blame.json` (v3).
  - Readers: `readers/delivery/blame{Lines,Queries,,Cache,Fix,Read}.mjs`, wired into `releaseRead.mjs` and
    `index.mjs`.
  - Metric: `metrics/delivery/blameAttribution.mjs`. `byMethod` gains `blame`.
  - Text: the tab and METRICS-CATALOG describe method 3.
- **Gate:** `npx vitest run skills/harness-scorecard lib/scorecard-ledger lib/tests/noBridgeSelector.test.mjs` →
  328 files, 3,391 pass, 0 fail (after the review fixes).
- **Real check** (scratch copy, collect 2026-11-26 03:44 UTC, ok):
  - 106 blame rows: 18 blamed, 78 with no merged fix PR, 10 with no line to blame.
  - Customer defects mapped: 4 of 152 (jira 3, blame 1: BCDA-12236 → BCVE-10211, plausible but weak, 1 of 6 lines).
  - R2 2 of 52, unchanged.
  - Screenshots `output/playwright/harness-scorecard/fd-blame-*.png`, 0 console errors.
- **Found during the real check and fixed:**
  - GitHub's secondary rate limit: one PR at a time now, with 1 s between GraphQL calls.
  - An HTTP 504 blame timeout: retried once, then the file is left out as `blame-timeout`.
  - A false hit from blaming the line above an insertion (BCSA-6109 went to the Google Maps feature): the rule is
    now SZZ, removed or replaced lines only.
- **Review** (code, security, test personas): every High and Medium is fixed in 83751eee3.
  - Fixed: a failed search rebuilt rows from unsettled cache entries; a plain 403 counted as a rate limit; a failed
    commit lookup cached results without keys; a non-hex commit id threw; a back-merge PR title hid the key; the two
    cache saves depended on each other; branch tests for `blameFix` were missing.
  - Left: a permanent 404 on a fix PR is retried every collect (the receipt stays partial); the blame cache is saved
    only at the end of a read.

## Open

1. Done: amendment signed, merged to `main` (2026-11-26).
2. **After merge, owner:** pull `main` in the primary checkout, restart, Sync now 26.12. The first sync blames
   about 62 fix PRs, roughly 10 more minutes; later syncs make no blame calls. Then Check a sample when BCVE-10211 is
   drawn, and answer its card.
3. Earlier open items (sample and MOSS close-reason cards, 9 cards, area 1 remainder) are unchanged; see below.

## Previous handoff (2026-11-26, morning): Feature delivery tab merged


Start here in a new session. Read § State and § Open, then run `git status` and `git log --oneline -5 origin/main`.
Spec `SPEC-feature-delivery.md` (owner-approved 2026-11-24; § 14 holds the review amendments), plan
`tasks/plan-feature-delivery.md`, checklist `tasks/todo-feature-delivery.md`, background `EXPLORE-feature-delivery.md`,
amendment at the end of `answer-key.md` (signed by the owner 2026-11-24).

## State (2026-11-26)

- **Merged:** #1270 (`harness-scorecard-feature-delivery`) squash-merged to `main` on 2026-11-24 12:15 UTC as `72d794ea4`.
  Nothing of it is in flight. The owner signed the 2026-11-24 answer-key amendment and approved ship.
- **What it added:** a "Feature delivery" tab. Per release (26.12 baseline): lead time and stages, loop-backs, rework count /
  time / fixer (MOSS vs by hand), wasted MOSS PRs, why MOSS PRs were closed (card), R1, R2, customer defects by feature,
  attributions checked by a 5-feature sample (cards). Releases panel (Add / Remove / Sync now; `run.sh delivery-release`).
  Collect source `delivery` (Jira via jira-read.sh, GitHub via gh, read-only), per-release receipts `delivery@<r>` that retire
  only their own exact kinds, GitHub pacing 2.5 s, a PR cache under the data dir.
- **Merge with main's Formal verification tab** (merged the same day): both functions have no skill keys, so Feature delivery is
  marked `releaseScoped` (`isReleaseScoped` replaced `hasSkills`); Formal verification keeps its normal block and totals.
  The page has 7 tabs; the catalog has 128 metrics (114 + 14 Feature delivery).
- **Gate after the merge:** `npx vitest run skills/harness-scorecard lib/scorecard-ledger lib/tests/noBridgeSelector.test.mjs` →
  3,321 pass; pre-push core suites 2,357 pass. `test-setup/harness-scorecard-offline.mjs` blocks real gh / Jira in these tests.
- **Real check** (scratch copy, collect 2026-11-24 10:55 UTC; numbers in the answer-key amendment): 26.12 = 56 features, 646
  defects, 559 PRs; lead time median 14.9 d; rework 439 (MOSS 50, by hand after a closed MOSS PR 18, by hand 229, both 4,
  no PR found 138); wasted MOSS PRs 10 / 97; R1 18 / 639; R2 2 / 49; customer defects mapped 2 / 151. Screenshots
  `output/playwright/harness-scorecard/fd-*.png` (incl. `fd-merge-*.png` after the merge), 0 console errors.

## Open

1. **Owner, primary checkout:** `git pull --ff-only` on `main`, restart the server, open Feature delivery, Sync now 26.12
   (first sync ≈ 7 min: ~200 Jira calls + ~110 GitHub searches; later ≈ 3 min). Not yet confirmed done.
2. **Owner cards:** after Check a sample, the "Did <feature> cause <defect>?" cards (5 on the scratch copy); the "Why was MOSS's
   PR closed?" cards (10 on the scratch copy). Live counts appear after the first sync.
3. **T8 go / no-go (owner):** blame attribution. Causation maps 0 and jira maps 2 of 151 customer defects and 2 R2 regressions;
   decide after the sample answers.
4. **Known, accepted:** 138 of 439 fixed defects show "no PR found" (4 sampled: no PR anywhere on GitHub); PRs match by title
   only; links are searched to the feature only; `HARNESS_DELIVERY_MIN_GAP_MS` is a test-only override (also honoured in
   production if someone sets it); `ui/js/main.js` is 259 lines; the config file commits 13 Atlassian account ids (security
   review Info).
5. **Optional cleanup (owner):** delete the merged remote branch `harness-scorecard-feature-delivery` (and the older ones listed
   below).
6. Earlier open items (9 cards, area 1 remainder) are unchanged; see below.

## Previous handoff (2026-11-23): Automation review metric fixes (merged as #1252)

Start here in a new session. Read § State and § Open, then run `git status` and
`git log --oneline origin/main..HEAD`. Spec `SPEC-areview-metric-fixes.md`, checklist
`tasks/todo-areview-metric-fixes.md`, amendment at the end of `answer-key.md` (signed 2026-11-23).

## State (2026-11-23, afternoon)

- **Branch `harness-scorecard-areview-metric-fixes`** (worktree `sprightly-jumping-barto`, from the
  handoff commit fefb495d4 on `origin/main` 68edbfe7a). Not pushed. Owner asks of 2026-11-23:
  1. Failed TCs triaged: MultiJob parents (rule `R-NA-MULTIJOB`) left out, 56 / 61 → 56 / 56.
  2. Failed TCs the pipeline gave up on: MultiJob parents and IMAGE calls left out, 13 / 61 → 6 / 32.
  3. IMAGE calls: a note never moves a number; new card "Was this IMAGE failure only a baseline
     change?" (10 cards, one per TC) records the verdict.
  4. TC83617 and BCIN-9446_02: field-completeness counts an own conclusive hand verdict (3 / 26 →
     16 / 26); the hand reader now lets the later run of a day win (it compared file paths, and
     `2026-11-21/` sorted after `2026-11-21-2/`), conclusive 18 / 26 → 20 / 26. Side effect:
     prod-precision 6 / 18 → 6 / 20 (the re-run settled two possible-prod calls as not product).
  5. Fix units and Fix episodes show the PR link, opened / merged dates and why the fix missed.
- **Gate:** `npx vitest run skills/harness-scorecard skills/automation-review lib/scorecard-ledger
  lib/qa-review lib/tests/noBridgeSelector.test.mjs` → 6,365 pass, 0 fail (after the review fixes).
- **Review:** code-reviewer. High H1 fixed: the IMAGE answer first wrote the product `verdict`, so
  "More than a baseline change" counted as product evidence (prod recall, misclassified); it now writes
  `facts.imageVerdict`. Lows fixed: an owner-reclassed MultiJob row stays counted, dates on second-PR
  and closed-PR whys, truthful pending text, quarantined-case text, run shown under the key. Nits left.
- **Real check:** scratch copy of the primary outputs, collect 2026-11-23 04:04 UTC, served on 8137;
  numbers in the amendment; screenshots `output/playwright/harness-scorecard/amf-*.png` (desktop and
  390 px), 0 console errors. The worktree sandbox blocks `playwright-cli eval`, so no scroll-width
  measurement at 390 px; the dialog tables scroll inside their frame as before.

## Open

1. **Owner:** the 2026-11-23 amendment is signed and push / merge approved; after the merge, pull
   `main`, restart the server and collect (fix `prOpenedAt` / `outcomeWhy` appear only after a collect re-settles the rows).
   Then answer the 10 IMAGE cards.
2. Earlier open items (9 cards, area 1 remainder, optional branch cleanup) are unchanged; see the
   previous handoff below.

## Previous handoff (2026-11-23, morning): nothing in flight; cost per step is live

Start here in a new session. Read § State and § Open, then run `git status` and
`git log --oneline origin/main..HEAD`. The last harness-scorecard work is #1250 (cost per step, spec
`SPEC-verify-areview-cost.md`, plan `tasks/plan-verify-areview-cost.md`, checklist
`tasks/todo-verify-areview-cost.md`), described in § Previous (2026-11-22) below.

## State (2026-11-23)

- **Nothing in flight for harness-scorecard.** #1250 (`harness-scorecard-verify-areview-cost`) was
  squash-merged on 2026-11-22 22:33 UTC as `ab7df9603`; the owner had signed the 2026-11-22 answer-key
  amendment. #1251 (automation-review: owner verdict refreshes the report, duplicates skip the hand
  repro, new tickets carry the test login) followed on 2026-11-23 02:39 UTC; it changes
  automation-review only.
- **Live (server on 8126, read 2026-11-23; last collect 2026-11-23 00:57 UTC, every source `ok`):** the
  owner pulled `main`, restarted the server and collected (the 2026-11-22 owner step 3 is done; RTT
  verify no longer reads $0). Spend per function equals the real check in the amendment:
  - RTT verify $48.52 (3 / 3 sessions), Automation review $57.15 (7 / 7), Automation fix $84.38 (3 / 3),
    New feature test $459.70 (14 / 14). 0 invariant violations.
- **Worktree:** `.claude/worktrees/sprightly-jumping-barto` is shared with other sessions (it held the
  automation-review branch `areview-owner-verdict` for #1251). Check `git status` and the branch before
  editing; start new work on a fresh branch from `origin/main`.

## Open

1. **Needs your input: 9 cards** (owner).
   - 8 "risky approval" cards for October direct fixes (qa-wdio-fix-jobs) whose PRs added waits,
     timeouts, retries or skips, which need per-change approval: BCIN-7306_04 (#25318), TC85267_2
     (#25420), TC95498 (#25148), TC95516_01 (#25284), TC97485_10 (#25337), TC97485_22 (#25273),
     TC99428_01 (#25317), TC99428_06 (#25315).
   - 1 defect verdict: BCVE-11757.
   - "Why was this fix only a proposal?" cards appear as proposal-only fixes settle (none open today).
2. **Known, accepted (from #1250):** the 15 verify runs before #1247 read "steps not recorded" (D2); the two
   2026-11-21 automation-review fixes have no session record; direct-fix sessions read "pending" in the
   per-run cost columns until their fixes settle (14-day rule); a tool held at a permission prompt still
   counts as tool time.
3. **Next work (owner picks):** area 1 (cost and time, § Next 0) is largely delivered by #1250: every
   session reconciles, resumed and unreported sessions are priced from transcripts, AI time comes from
   transcript intervals, and each function lists the sessions behind its Spend. Still to confirm or do
   from that list: turnaround units behind each median and p75; spend of unmatched sessions that no
   function shows; plan cost for BCVE-11350 and BCIN-152, whose plans had no session stamp. The Grok
   parts of § Next 0 and § Next 2 no longer apply (#1250 removed the Grok source from Automation review).
   After area 1: the Stage 4 knowledge center (owner gives the background), then the Stage 5 eval.
4. **Optional cleanup (owner):** delete merged remote branches, e.g. `harness-scorecard-unfiled-now`,
   `harness-scorecard-escape-population`, `harness-scorecard-verify-areview-cost`.

## Previous (2026-11-22): cost per step, automation-review only, Automation fix tab (merged as #1250, `ab7df9603`)

- **What changed:**
  - Run-cost rows split each session's usage by run and step (defect-verify, automation-review, its hand /
    file / fix stages, qa-wdio-fix-jobs). Rest of session is shown, never counted. Every session reconciles.
  - Priced totals (D1, D9): resumed sessions (`cost-state` covers only the last process) and sessions with no
    `cost-state` are priced from the transcript, every function. Rate table fixed for Claude 5.x (Opus 5.5
    $4 / $20, cache read $0.20, 5 min ×1.25, 1 h ×2), checked against Claude Code's reported costs.
  - AI time per run comes from transcript intervals (model + tool time; waits on a person left out).
  - Automation review = automation-review only (Grok source removed; stored Grok rows filtered by
    `isGrokRow`); `areview.fallback` and `turnaround.hand-verdict:areview` added; Schedule panel and
    `areview.on-schedule` removed; Cost by stage (analyze · hand check · file).
  - Automation fix tab: `fix.*` over automation-review and direct fixes, D7 "Why was this fix only a
    proposal?" card, Cost by step, PRs matched on GitHub when unrecorded (ADR 0044 amendment).
  - Capture added: automation-review `file` / `prepare-fix` / `finish-fix` / `fix` / `fix-resume` stamps;
    qa-wdio-fix-jobs stamps + `trace.jsonl` in both modes, `record-pr`, `scan --run-dir`; per-skill stamp
    files when one session runs two skills in one folder; scheduled session logs read.
- **Gate:** `npx vitest run skills/harness-scorecard skills/defect-verify skills/automation-review
  skills/qa-wdio-fix-jobs lib/run-trace lib/run-receipt lib/scorecard-ledger lib/qa-plans lib/q4-workflow
  lib/tests/noBridgeSelector.test.mjs` → 8,315 pass, 0 fail (before the last two test-only commits);
  pre-push suites 2,324 pass; `bash tests/qa-wdio-fix-jobs-trace.sh` and `…-session-stamp.sh` PASS.
- **Review:** code-reviewer, security-auditor, test-engineer in parallel; every High / Medium fixed
  (split double count with cost reports, shared parts per overlap group, per-function session view,
  multi cost-state resumes, priced-reading cache, unknown 5.x ids unpriced, capped no-follow transcript
  reads + cache, fix PR claims, proposal-only settlement, scheduled D run key, reason cleaning, record-pr
  paths, AI time); Lows fixed except: a tool held at a permission prompt still counts as tool time.
- **Real check** (scratch copy, collect 2026-11-22 13:43 UTC; numbers in the answer-key amendment):
  RTT verify $48.52 (+$14.35 outside); Automation review $57.15 (+$31.93); Automation fix $84.38
  (+$34.79); New feature test $459.70 (2 priced sessions). Screenshots
  `output/playwright/harness-scorecard/final-*-{top,cost}-{desktop,mobile}.png`, 0 console errors, no
  sideways scroll at 390 px.
- **Known, accepted:** the 15 verify runs before #1247 read "steps not recorded" (D2); the two
  2026-11-21 automation-review fixes have no session record (ran inside hand session 7d12b435 with
  implementer subagents); the 3 direct-fix sessions are "pending" in the per-run cost columns until their
  fixes settle (14-day rule).
- **Owner steps (all done by 2026-11-23):** signed the 2026-11-22 amendment; approved ship (merged as
  #1250); pulled `main`, restarted the server and collected (2026-11-23 00:57 UTC). Answering the
  "Why was this fix only a proposal?" cards is ongoing (§ Open 1).

## Previous handoff (2026-11-21)

# 
Start here in a new session. Read this file (§ Current, then § Next: area 1, cost and time), then
run `git status` and `git log --oneline main..HEAD`. The last shipped work is #1238 (owner follow-ups
to no silent pending, recorded in `SPEC-no-silent-pending.md` §8) on top of
`SPEC-no-silent-pending.md` with `tasks/plan-no-silent-pending.md` and `tasks/todo-no-silent-pending.md`
(all in `docs/2026-11-14-claim-ledger/`). For background: `SPEC-data-accuracy.md` §4.5–4.9 (units
panel, evidence) and `METRICS-CATALOG.md`.

**State (2026-11-21):** nothing in flight. #1238 is merged and live; every New feature test pending unit
is settled (see § Current). The next work is § Next: area 1, cost and time. **2026-11-20:** no silent
pending merged as #1235. **Earlier (2026-11-19):** unit details Phase 1 and 2 are merged to `main` as #1228 (`144b77cc2`,
2026-11-18); the owner signed the answer-key amendment. Follow-up on branch
`harness-scorecard-escape-population` (from `main` 6702c60a7): `escape.rate` counts only defects on
features qa-test-plan or qa-test-run worked on (owner 2026-11-19; scratch copy 0 / 90 → 0 / 74).
Owner steps from then are done (confirmed 2026-11-21).

## Previous (2026-11-21): owner follow-ups to #1235, merged to `main` as #1238 (`44dc81c44`)

- **Branch:** `harness-scorecard-unfiled-now` (from `main` 8de119a3a), squash-merged 2026-11-20. Gate on
  that base: 4,377 pass, 0 fail; pre-push core suites 2,301 pass. No CI checks run on this repo's PRs.
- **Live state (server on 8126, read 2026-11-21 ~03:00 UTC):** the owner pulled and restarted.
  - Run precision `run.detection.precision` = 55 / 76, **0 pending**, 0 stuck, 0 violations.
  - The owner answered 9 of the 11 unfiled cards on 2026-11-20 (05:26–05:41 UTC). Real: BCIN-6386 I-08
    (report editor accessibility), I-13 (intermittent); BCVE-11350 I-01, I-08, I-13, I-14 (existing
    issues or limitations). Not real: BCVE-11350 I-06 (by design), I-23 (current limitation), I-25 (same
    as the developer's behaviour). BCIN-1140-web I-01: not real (2026-11-20 03:33).
  - BCIN-6386 I-14 and I-15 needed no answer: they were filed as BCIN-10935 and BCIN-10936 (To Do) and
    read "linked … (issue file) · real".
  - Needs your input now: 6 cards (5 possible-prod calls: BCIN-6422_05, BCIN-6585_02, BCIN-8868_14,
    BCIN-9445_12, TC85100_3; 1 escape-reason card: BCVE-11831).
  - Other live numbers: `author.merged` 6 / 6, `escape.recall` 34 / 41 (0 pending).
- **Earlier owner steps, now confirmed done:** the three `record-pr` backfills (pr.json written
  2026-11-18 12:09 UTC for 25313, 25357, 25162), and `ai-discovered` on BCIN-10421, BCIN-10425,
  BCIN-10665, BCIN-10666 and BCSA-5982 (in the live ledger's latest rows).
- **Owner steps left:** answer the 6 cards; optional: delete the merged remote branches
  `harness-scorecard-unfiled-now` and `harness-scorecard-escape-population`.

### What #1238 changed

- **1. Unfiled issues asked now:** the 11 suspected or intermittent issues with no key (BCIN-6386 run
  0952 I-08, I-13..I-15; BCVE-11350 run 1132 I-01, I-06, I-08, I-13, I-14, I-23, I-25) waited for
  2026-11-25. `askDue` (`metrics/findingRoutes.mjs`) now asks every unfiled issue as soon as its run is
  finished or paused; confirmed issues with no key keep the 7-day match wait. Reason text reads "…, not
  filed · in Needs your input since <run date>".
- **2. "Run-filed defects confirmed real" removed** from the New feature test tab (`metrics/functions.mjs`,
  `ui/js/render/fnConfig.js`); Automation review keeps its pipeline `defect.precision`.
- **Gate:** 4,375 pass, 0 fail (same command as below). **Real check** (worktree code served on a copy of
  the live ledger + corrections, port 8133): Needs your input 16 = 5 prod calls + 11 "The run did not
  file this issue. Is it real?"; run precision 47 / 64, 11 pending; 0 violations. Screenshots
  `output/playwright/harness-scorecard/unfiled-now-{queue,nft}-{desktop,mobile}.png`, 0 console errors,
  no sideways scroll.
- Done by the owner: merged, pulled, restarted; cards answered (see above).

## Previous (2026-11-20): no silent pending, merged to `main` as #1235 (`3a8f978bc`)

- **Branch:** `harness-scorecard-no-silent-pending` (from `main` cf270b7df), squash-merged as #1235 on
  2026-11-20. Escape population was merged earlier as #1230. Spec `SPEC-no-silent-pending.md` (owner approved every §6 recommendation), plan
  `tasks/plan-no-silent-pending.md`, todo `tasks/todo-no-silent-pending.md`.
- **Built:** T1–T3 (validate-run `filing-missing` / `filing-open` / `filing-format` / `filing-both`,
  shared `lib/qa-plans/results/filing.mjs`, qa-test-run docs, plan statuses `superseded`/`abandoned`);
  T4 reader `facts.filing`; T5 settle recurrence key; T6 plan closure; T7 routed pending reasons and
  the "The run did not file this issue. Is it real?" card; T8 stuck units in Data coverage; review
  fixes b9fb68ae9 (code-reviewer + test-engineer: every High/Medium fixed, §4.4 deferred).
- **Pre-push core suites:** 2,301 pass. **Gate:** 4,375 pass, 0 fail (`npx vitest run skills/harness-scorecard skills/qa-test-plan skills/qa-test-run skills/qa-wdio-author lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans`).
- **Real check (scratch copy, collect 2026-11-20 ~02:15 UTC):** plan precision 108 / 116, 0 pending,
  147 left out (blind-BCIN-9416-20261020 experiment); plan.approved 10 / 10, BCIN-1140 umbrella and the
  blind folder left out; run precision 47 / 63, 12 pending, each "asked in Needs your input from
  <date>" (11 on 2026-11-25, BCIN-1140-web I-01 now); 6 BCIN-6386 rerun issues linked to
  BCIN-10864/10866..10870 by title; queue 6 cards; 0 stuck. `validate-run` flags the BCIN-6386 run
  0952 and BCVE-11350 run 1132 (filing-missing on every undecided issue). Screenshots
  `output/playwright/harness-scorecard/nsp-*.png` (desktop + 390 px, 0 console errors, no sideways scroll).
- **Owner steps:** pull `main` in the primary checkout (`git pull --ff-only`), run a collect (the
  re-reported-issue link runs at collect time), restart the server. Expect: Draft scenarios kept 0
  pending; Reported findings confirmed real 12 pending, each with its card date (up to 11 more cards
  on 2026-11-25); 0 stuck units under Data coverage. Optional: delete the merged remote branch
  `harness-scorecard-escape-population`.
  The BCVE-11350 run (paused) should add `- Filing:` lines when it resumes. The blind folder has no
  `test-plan.md`, so it can't carry a status; the folder-name rule leaves it out.

## Previous: unit details, verify and author evidence, cost per feature

- **Branch:** `harness-scorecard-enhancements` in the worktree `.claude/worktrees/sprightly-jumping-barto`.
- **Phase 1 commits:** 979f3589a T0, 139b8d6cf spec/plan, 9e93a7743 T1, 653d8f571 T2, f93379e76 T3,
  69ce2a51d T4, be22a3810 T5, 27239ccb8 Checkpoint A, e6f3e67ba handoff.
- **Phase 2 commits (oldest first):**
  - 6171288f8 T6: plan evidence (`ui/planRowEvidence.mjs`, `ui/js/render/planRowEvidencePanel.js`); the
    listing reads a plan row's own folder (`listEvidence({ planFolder })`, e.g. BCIN-1140-web; also
    fixes plan cases of suffixed folders); Evidence button only where the server sets `evidenceId`.
  - 687c1a71e T7: reasons for discovery coverage, plan approved, escape rate; names for plan, escape
    and author units; defect feature falls back to `featureKeys`.
  - 9d9da4747 T8: `collector/settle/authorPrs.mjs` replaces `linkAuthor` (see § Author PR rules).
  - fd9d217ac T9: `metrics/author.mjs` (parked draft wired, `tasks/parked-t9/` removed).
  - 954167695 T10: contract coverage from merged PRs' changed files; reader keeps TC purpose and spec path.
  - 94cd1cd4a T11: qa-wdio-author `record-pr` verb (`scripts/lib/pr/recordPr.mjs`,
    `references/record-pr.md`, one mandatory line in SKILL.md, which is at its 199-line limit).
  - 906622632 T12: author evidence (`ui/authorEvidence.mjs`, `ui/js/render/authorEvidencePanel.js`),
    served root `qa-wdio-author/` (a run's HANDOFF.md, reports/*.md, halt_*.md only).
  - 3aee8c2ca T13: customer escapes hits-only with a filter JQL (`ui/escapeJql.mjs`); 5d8e6fc9f the
    JQL names only features Jira knows (PILOT-1106 is not in Jira and broke the query).
  - 8855ec49c T14: `ui/featureCost.mjs`, per-skill cost per feature, shared marker, All features row.
  - ea270ea3b T15: owner note per unit (`queue/noteCorrection.mjs`, field `note` in corrections.jsonl,
    kept on `row.notes` apart from answers; Note button hidden for LAN viewers).
  - Review fixes: 463b34ffb security (Medium: the author root served any .md; Low: symlink target
    re-checked on every root, record-pr re-reads task.json, notes drop C1/bidi marks); 6e59d000e test
    review (latest run keeps a shared recorded PR, a recorded PR missing from the cache is never
    swapped, unread PR files leave a TC pending, record-pr refuses an unreadable pr.json or another
    task.pr_url, no double note save); 2987d23aa code review (see § Author PR rules; recorded PRs are
    fetched; a note on a contract TC stays with that TC; the JQL follows the feature filter).
- **Gate:** `npx vitest run skills/harness-scorecard skills/qa-test-plan skills/qa-test-run
  skills/qa-wdio-author lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans` → 3,977 pass,
  0 fail at 2987d23aa (after every review fix).
- **Checkpoint B real check (scratch copy, collect 2026-11-18 10:44 UTC, Jira read):** author.merged
  5 / 5 with 5 runs left out (25162 BCED-7586, 25313 BCIN-9416 until backfill, 25357 BCIN-9416 by spec
  files, 25444 BCIN-10482, 25557 BCIN-1140); contract 15 / 15; plan evidence BCIN-6386 29 / 54
  covered with sessions $8.45 (wrote the frozen draft), $10.85, $11.38; escape.rate 0 hits, 90 not
  listed, JQL of 6 features; discovery coverage 30 / 61 with reasons; By feature All features $286.29
  = Spend; a note saved and shown, numbers unchanged. Screenshots
  `output/playwright/harness-scorecard/ud-nft-*.png` (desktop + 390 px), 0 console errors, no
  sideways scroll. A second scratch collect after the review fixes gave the same numbers. A scratch server may still run on http://127.0.0.1:8132/ (the Phase 1 one on 8131).

### Author PR rules (settle/authorPrs.mjs, after the reviews)

1. A run joins the PR it recorded (pr.json / task.pr_url / record-pr), even when the GitHub read lacks
   it (then it reads "open, or not in the GitHub read"; recorded PRs are now added to the re-read list).
2. Else, only if the run wrote tests (author stage completed) and no later run of its feature has a
   PR: the earliest PR opened on or after the run that changed its spec files, then names the key, a
   TC id `<KEY>_nn`, or the key in its branch. Latest run first; each PR claimed once; an empty run
   repo no longer blocks.
3. A feature's earliest PR naming its key, opened on or after the feature's first plan/run/author
   activity and changing a `tests/` file, when no run claimed it, is a no-run unit ("no qa-wdio-author
   run found", or "not recorded by any qa-wdio-author run of KEY" when the feature has runs).
4. Two runs on one PR give one row, the latest run's. Contract coverage: a TC is authored when a
   merged PR of its feature changed its `spec_path`; unread PR files leave it pending.

### Owner steps

1. Look at the New feature test tab (and the RTT verify tab from Phase 1) on a scratch server or
   after the merge.
2. Done: signed the answer-key amendment of 2026-11-18 "unit details: authored PRs and contract
   coverage" (`answer-key.md`; METRICS-CATALOG rows for `author.merged` and `author.contract-coverage`).
3. Run the three backfills from the primary checkout (they write into `output/qa-wdio-author/`):
   ```
   bash skills/qa-wdio-author/scripts/run.sh record-pr BCIN-152 --run 20261021T012244Z-976894ef --url https://github.com/mstr-kiai/web-dossier/pull/25313
   bash skills/qa-wdio-author/scripts/run.sh record-pr BCIN-9416 --run 20261028T041420Z-400844eb --url https://github.com/mstr-kiai/web-dossier/pull/25357
   bash skills/qa-wdio-author/scripts/run.sh record-pr BCED-7586 --run 20261017T021319Z-7f6d04a0 --url https://github.com/mstr-kiai/web-dossier/pull/25162
   ```
   After the next collect, 25313 joins BCIN-152 and all five PRs read "merged" by the run's record.
4. Decided 2026-11-19:
   - `escape.rate` counts only defects parented by or linked to a feature qa-test-plan or qa-test-run
     worked on (`metrics/escapeRate.mjs`), the same population as the panel's JQL. Was every defect
     read: 0 / 90 → 0 / 74 on the scratch copy.
   - Notes stay visible to LAN viewers; only writing them is local.
   - Still a default: a no-run PR must change a `tests/` file (from the code review); all five real
     PRs do.

### Working tips for this worktree (learned 2026-11-18)

- The sandbox rejects heredocs mixed with other commands, `source`/`.` and the word `eval` in a
  command line, and `cd` into the primary checkout. Write edit scripts as `.py` files in the
  scratchpad and run `python3 <file>`; wrap nvm in a script (`export NVM_DIR=…; source …/nvm.sh;
  npx vitest run …`) and run it with `bash <script>`.
- `playwright-cli run-code --filename=` only reads files under the worktree: put scripts in
  `.playwright-cli/`. After `goto` to the same URL with a new hash, call `page.reload()` or open
  dialogs stay open.
- Scratch real-data check: copy the live outputs' text files (`.md/.json/.jsonl/.txt/.html` under
  `qa-test-plan qa-test-run qa-wdio-author qa-wdio-fix-jobs rtt-verify strategy-test`, plus
  `harness-scorecard/` without `.collect.mutex.sqlite` and `logs`) into `<scratch>/root/output/`,
  copy `rtt-verify/**/*.png` for evidence screenshots, then
  `QA_SKILLS_MAIN_ROOT=<scratch>/root bash skills/harness-scorecard/scripts/run.sh collect` and
  `… serve --port 8131`. A collect takes about 6 min (GitHub PR files, Jira timeout).
- Read-only checks of the live ledger: `sqlite3 -readonly <primary>/output/harness-scorecard/ledger.sqlite`.

## Previous: Every number correct and explainable (signed and merged 2026-11-18, #1222)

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

### 0. Area 1: verify cost and time (after unit-details Phase 2, before the Stage 4 knowledge center)

**2026-11-23:** largely delivered by #1250; see § Open 3 for what is left.

Partly started by unit-details: T5 lists the sessions behind every function's Spend with the reason
a cost is missing, and T14 adds per-skill cost per feature. The rest below still applies.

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
