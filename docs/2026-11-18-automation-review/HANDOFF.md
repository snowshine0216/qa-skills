# Handoff: automation-review V1 (Phases 0–5 merged; Phase 6 F0–F5 merged; F1e–F1i + Checkpoint F fixes built; live checks open)

Written 2026-11-19 for a clean session; last updated 2026-11-19 late, after #1233 merged. Read this, then `tasks/todo.md` (done-notes per task) and
`git status` before touching code. The plan approval (owner, 2026-11-18) still covers every remaining
task in `tasks/plan.md`; checkpoints need a short report to the owner before the next phase.

## Active work

- **State 2026-11-21 late (supersedes the entries below):** #1240 (F3–F5) and #1241 (`/automation-review` linked into
  `.claude/skills` + `.agents/skills`, human-invoked only) merged. Branch `areview-f1-followups` carries F1e–F1i, the
  hand-login password-field check, and every Checkpoint F review / audit fix (todo F1 "Follow-ups done 2026-11-21",
  Checkpoint F "Progress 2026-11-21"); sandbox re-proven live. **Open:** F2c (start the Grok bot), F4 / F5 live (owner
  approvals), a live hand run with the new resolution, `web.customapp` rotation, review backlog (maintainability).
- **State 2026-11-21 (supersedes the entries below):** PR #1237 (F0–F2) merged 2026-11-20. Branch `areview-actions-f3-f5`
  carries **F3, F4, F5** (`SPEC-actions.md` approved with owner answers Q1–Q5): per-finding `actions.ticket` / `actions.fix`
  in `review-summary.json` and the report's Action column; `approve --for fix`; session C files approved FAIL PRODUCT
  defects (`handoff.jira` = BCIN / Defect / `ai-discovered` / Low, links + one comment on an existing ticket); session D
  turns an approved SCRIPT finding into a **draft** PR via qa-wdio-fix-jobs `--mode approved-draft` (ADR 0055), at most 3 per
  fire, both profiles. After a security audit and code review: agents only write, `scheduled.sh` runs every acting verb
  with arguments derived in code; the local headless run runs under macOS `sandbox-exec` with an egress proxy (live proof:
  TC82384 green in the sandbox; credential / network probes denied, `output/sandbox-trial/`). Checks: automation-review +
  qa-wdio-fix-jobs + jira-cli + lib + harness-scorecard 762 / 10020, scheduled 90, self-test ok. **Open:** F2c (start the
  Grok bot); F4 live (owner approves TC78888 `--for jira`, next fire files or links); F5 live (owner approves TC90192_04
  `--for fix`, next fire opens a draft PR); F1e–F1i; Checkpoint F (Phases 4–6 review, docs, telemetry); `web.customapp`
  password rotation.
- **State 2026-11-20 evening (supersedes the entries below):** on `areview-followups-f1-f5` (not pushed): **F0, F1 (a–c + the
  setup-account fix) and F2 (a, b, bot instructions) merged**; full recorded checks green (automation-review + lib 250 / 3221,
  harness-scorecard 203 / 2557, scheduled 53, hand-login 15, hand-setup 23, both self-tests). **Live check done** (todo F1
  "Live check 2026-11-20"): 5 of the 6 pilot custom-app cases ended PASS / FAIL with evidence; follow-ups F1e–F1i and a
  security finding (password in a hand agent transcript; owner rotates `web.customapp` again) recorded under F1. **Open:**
  F2c live (start the Grok bot from `scheduled/grok-bot.md`; confirm long background commands, durable expiry, self-renewal);
  owner answers Q1–Q4 in `SPEC-actions.md` and approves it → F3 → F4 → F5; F1e–F1i; Checkpoint F. Live scratch data root:
  `<worktree>/output/areview-live` (gitignored).
- **State 2026-11-20 (supersedes the 2026-11-19 state below):** branch `areview-followups-f1-f5` from `origin/main`
  (`cf270b7df`, after #1234). Owner intent: the Grok bot fires on schedule → `scheduled.sh` starts `claude` sessions → review
  + hand repro → per-finding **needs ticket / needs fix** indicators → approved defects filed, script fixes as draft PRs →
  ticket key / PR tied back to the finding (scorecard later). Owner decisions 2026-11-20: Jira **approve, then file**;
  unattended fix = **locator / step fixes only, draft PR** (assertion, timeout, retry, skip stay proposals); "hand repro
  always succeeds" = PASS / FAIL with evidence under `hand/<slug>/`, INCONCLUSIVE only for an unusable environment.
  The work is **Phase 6** in `tasks/todo.md`, in order **F0 (clearance console bug) → F1 ∥ F2 → F3 → F4 → F5 → Checkpoint F**.
  Specs: **F1 drafted** (SPEC-hand-check "F1"), **F2 drafted** (SPEC-scheduler "F2" + ADR 0054 "Amendment"), both waiting for
  the owner check-in; `SPEC-actions.md` (F3–F5) still to write. Old open items: (1) password rotation → Checkpoint F;
  (2) F1 and (3) F2 → specs drafted; (4) fix-dispatch question → answered (F5); (5) clearance consoles → F0.
- **State 2026-11-19 late (after the pilot; Phase 5 shipped as its own PR, see Branch / commit):** T23, T23b, T24 done; live
  pilot done (todo T24 notes). **The afternoon LaunchAgent was uninstalled 2026-11-19** (`run.sh schedule uninstall --profile
  afternoon`; plist and wrapper gone, `launchctl list` clean); nothing local fires on schedule now. **Open, in order:**
  (1) owner rotates the `web.customapp` test password (pilot security finding, fixed in code);
  (2) **F1 — unresolved open URL: the hand check must try to reproduce by following the script** (owner request below; todo
  "Follow-ups F1"); spec first;
  (3) **F2 — scheduling moves into the Grok bot; no local LaunchAgent** (owner request below; todo "Follow-ups F2"); spec first;
  (4) owner answers the fix-dispatch question (item 4 of the earlier requests);
  (5) clearance consoles of 5 green jobs failed to fetch in the pilot (`jenkins console … failed (exit 10)`), investigate;
  (6) Checkpoint F (code-reviewer on Phases 4–5, docs, telemetry).
- **Owner requests 2026-11-19 (after the pilot report):**
  1. **Unresolved openUrl → reproduce by following the script.** In the pilot all 6 custom-app hand checks stopped at
     `INCONCLUSIVE (unresolved openUrl)`: the agent may not build a URL or GUID or make REST calls, and the scripts open the app
     with `openCustomAppById(<id>)` where the id is either a config const (`config.libraryAsHomeiOS`, `libraryAsHomePalette`,
     PPT add-in) or returned by a REST helper the script runs first (`createCustomApp` / `customApp.getCustomAppBody`;
     TC76714, TC78888, TC90192_04). The owner wants the check to do what the script does instead of stopping. → todo F1.
  2. **Remove the LaunchAgent; fold scheduling into the Grok bot.** Uninstalled from this machine (done). The trigger for
     scheduled runs is to live in the Grok bot, not in launchd. → todo F2.
  3. **Merge and ship with a PR** — Phase 5 + pilot fixes + this handoff (see Branch / commit).
- **Owner requests 2026-11-19 (after T22b):**
  1. Ship this branch as a PR and merge it to main — **done: #1232**.
  2. **Schedule exposed in the scorecard, adjustable, default Mon / Wed / Fri, switchable off** — **done** (T23, T23b;
     SPEC-scheduler "Owner change 2026-11-19").
  3. **Pilot run shown to the owner after T23–T24** — **done 2026-11-19** (three rounds; results and fixes in todo T24).
  4. **Open question (asked 2026-11-19):** the owner expected automation-review to run investigation, hand reproduction
     *and automation fix*. V1 runs the first two; for SCRIPT calls it only writes Fix packets (`fix.mode: plan-only`)
     and dispatches no fix (CAPABILITY-MAP §4.7, §9). Adding fix dispatch (e.g. through `qa-wdio-fix-jobs`) is a scope
     decision waiting for the owner's answer; not planned yet.
- **Goal and accepted scope:** the `automation-review` skill that replaces the Grok Review Bot's WDIO
  review: Jenkins view → per-case extraction → layered classification (rules, then LLM judge where
  needed, then guardrails) → self-contained HTML page + summary JSON → gated bot handoffs → outcomes →
  scorecard → every-other-day schedule. Capability map: `CAPABILITY-MAP.md` (§9 deferred:
  knowledge integration, eval pipeline; §10 owner decisions).
- **Specs:** `SPEC-*.md` in this folder (contract, adapter, rule engine, judgment, render, run,
  handoff, outcomes, hand check, scorecard, scheduler). Judge policy: `reference/review-policy.md`.
  ADR `docs/adr/0054-scheduler-starts-headless-orchestrator-session.md` (Proposed).
- **Branch / commit:** worktree branch `worktree-goofy-shimmying-wigderson`, pushed. Phases 0–3 merged as #1231
  (squash, 2026-11-19 05:15Z); **Phase 4 + T22a–T22c merged as #1232** (merge commit `796e0e794`, 2026-11-19 08:46Z;
  https://github.com/xuyin_mstr/qa-skills/pull/1232). Main was merged into the branch first with `-X ours` (main = #1231's
  tree + #1194), verified to add only `skills/qa-wdio-author/references/api-specs.md`. **Phase 5 (T23, T23b, T24), the
  pilot fixes and the F1/F2 follow-ups merged as #1233** (merge commit, 2026-11-19; https://github.com/xuyin_mstr/qa-skills/pull/1233;
  full `npm test` green before merge). F1/F2 start from main on a new branch. Verification before merge: full `npm test` 1633 files / 17870 tests green; pre-push gate
  139 / 2275 green. (GitHub Actions is disabled by enterprise policy; `.githooks/pre-push` is the gate.)
- **Tasks:** Phases 0–4 (T1–T22, T14a) done; `suspended` status done; Checkpoint E done 2026-11-19. **T22a (`1a6db5414`),
  T22c (`57a7df6d0`) and T22b (owner approved the design 2026-11-19, suspended stays suspended; built after `aad7c3c10`)
  done.** Next: Phase 5 **T23 (re-scoped: settings + weekday gate + CLI) → T23b (scorecard Schedule panel) → T24**
  (scheduled.sh, headless sessions, live forced pilot run shown to the owner), then Checkpoint F.
- **Worktrees:** only this one. No subagent holds a checkout.

## Evidence and decisions

- **Verification at handoff (2026-11-19, after Checkpoint E):** automation-review + lib 221 files / 2820 tests; harness-scorecard
  199 / 2487; both self-tests ok; answer key unchanged; Grok review.* / hand.* identical between `f3c32bff1` and HEAD on
  `~/Work/qa-runs` (todo Checkpoint E).
- **Live runs** (scratch data root, see Resume): reporteditor `2026-11-19` (122 cases; counts =
  Jenkins), afternoon `2026-11-18-15` (strict policy), `-16` (relaxed), `-17` (relaxed + stated
  intent, the answer-key run). Numbers per run: `tasks/todo.md` Checkpoint C.
- **Code review** (`code-reviewer`, Phases 0–2): no Critical; 3 Important + 6 suggestions fixed
  (commit `dbb3767d5`).
- **Owner decisions (2026-11-19):**
  - Relaxed screenshot policy: added UI with everything expected present → IMAGE (doubt in notes,
    POSSIBLE PROD as the alternative).
  - **Stated test intent beats "added = IMAGE":** an added element that contradicts what the spec,
    an assertion or the screenshot name says must (not) appear → POSSIBLE PROD.
  - Earlier: replace Grok now; headless orchestrator for scheduled runs; local hand-check executor in
    V1; `test-changed-only` clearance settles calls for both skills; ReportEditor STOP = plan only.
- **Known gaps / findings:**
  - Claude Code caches agent definitions per session: judges in a session that started before a
    judge-text change follow the old text. Workaround used: one task line pointing at
    `.claude/agents/automation-review-judge.agent.md` ("follow it where it differs"). A clean
    session does not need it. Scheduled runs (T24) start fresh sessions.
  - A judge once wrote its output under a misspelled name; T24 should detect stray output names.
  - Afternoon open URLs resolve 0/31 (custom apps / dossiers opened through helpers with no URL
    template, e.g. `openCustomAppById`); candidate follow-up: resolve custom-app ids from consts.
  - Judge prose sometimes contains `<placeholder>` tokens; the repair round fixes them.
  - Cost: afternoon ≈ 0.8–0.9 M subagent tokens per full judged run (19 requests); reporteditor
    ≈ 3–4 M (64+ requests).
  - Answer key signed (`answer-key.md`, run `-17`): ours 28/31 correct vs Grok 23/30; 3 candidate
    judge-policy refinements listed there await the owner.
    - Synthesis repair round: fixed (T14a, 2026-11-19).

## Resume

- **Exact next action (2026-11-20; supersedes every older "Exact next action"):** owner check-in on the F1 and F2 drafts →
  build F0, then F1 and F2 test-first (separate files; can go to two implementers in separate checkouts) → write
  `SPEC-actions.md` meanwhile → F3 → F4 → F5 → Checkpoint F. Re-run the recorded checks listed below first.
- **Exact next action (2026-11-19 late, historical; supersedes the older "Exact next action" and "Remaining work" bullets below):**
  1. Read this file and `tasks/todo.md` ("Follow-ups (owner, 2026-11-19 after the pilot)", Checkpoint F, T24 pilot notes).
  2. Start from `origin/main` (everything through #1233 is there) on a new branch. This worktree's branch is fully merged.
  3. Re-run the recorded checks:
     - `npx vitest run skills/automation-review lib/qa-review lib/tests lib/scorecard-ledger` → about 239 files / 3076 tests
     - `npx vitest run skills/harness-scorecard` → about 203 / 2555
     - `bash tests/automation_review_scheduled.sh` → 41 passed
     - `bash tests/automation_review_hand_login.sh` → 15 passed
     - both `run.sh --self-test` ok
  4. Then take the open items in the order of "Active work": F1 spec (SPEC-handcheck) → owner check-in → build test-first;
     F2 spec (SPEC-scheduler, ADR 0054 superseded in part) → owner check-in; Checkpoint F.
  5. Do not reinstall any LaunchAgent (F2). Dev runs use a scratch data root.
- **Remaining work (historical, all done through T24):** T19 areview reader + Grok skip + origin families (also move the three
  harness-scorecard helpers that automation-review imports — `dataPaths`, `rowId`, `readCorrections` — into `lib/`)
  → T20 clearance settlement + catalog → T21 new metrics → T22 UI rows + evidence allowlist (exclude `cases/`,
  `hand/secrets/`, `handoff/qa-test/*.md`) → Checkpoint E → T23–T24 scheduler (verify Claude CLI flags first) →
  Checkpoint F.
- **Owner answers to the Checkpoint D report (2026-11-19):**
  - Expect lines are recorded only, never permission stops; unresolved open URLs / object GUIDs are dispatched with a
    warning (the agent follows the spec's own route; account still BLOCKED); the three judge-policy refinements are
    applied; responsive summary-table CSS override approved and applied; the possible product bug is in
    `product-observations.md`.
  - **DONE 2026-11-19 (`f5baeebc6`) — a third open-call status `suspended`** (owner took the recommended option on all four
    questions; see SPEC-outcomes "Suspended calls", SPEC-scorecard-areview §2, todo Checkpoint D). Original note: today a
    `test-changed-only` clearance on an IMAGE or ENV open call closes it while settling nothing. Owner direction: such
    calls move **open → suspended** (neither open nor settled). To work out with the owner, folded into handoff: what
    `suspended` means for clearance (no further events?), for history/R-CARRY, for the qa-test/fix gates and the
    hand-check selection (excluded from "open POSSIBLE PROD calls"?), what moves a call out of `suspended` (a later
    failure with the same signature → open again? an owner answer → settled?), how the contract's Outcome/attribution
    enum records it, and how the scorecard (T19–T20) reads it. Then spec it (SPEC-outcomes), test-first, before T19.
- **Environment facts (names only, never values):**
  - Node: `export PATH=~/.nvm/versions/node/v25.8.2/bin:$PATH`.
  - Jenkins is reachable only through the lab proxy: `NODE_USE_ENV_PROXY=1 HTTP_PROXY=…` (the
    `jenkins` skill reads it); credentials `JENKINS_WEB_DOSSIER_CI_*` live in the primary
    checkout's `.env`. A scratch `QA_SKILLS_MAIN_ROOT` also moves the `.env` lookup, so export
    those variables (without printing them) for live dev runs.
  - Spec sources: `~/Documents/Repository/web-dossier`, branch `m2021`, read with `git show` only.
  - Live dev runs use a scratch data root (`QA_SKILLS_MAIN_ROOT=<scratch>/data-root`,
    `AUTOMATION_REVIEW_PUBLISH_DIR=<scratch>/publish`), never the real data root. The previous
    session's scratch folder may be gone; a new `run` re-gathers.
  - Git in this worktree: plain single commands from the worktree root (compound git commands are
    refused by the worktree guard); never bare `git stash`.
- **State after T22a–T22c (2026-11-19):** automation-review + lib 222 / 2852; harness-scorecard 199 / 2498; both
  self-tests ok. Playwright evidence `output/playwright/harness-scorecard/t22c-*.png`. Scratch data root of that session:
  `<this session's scratchpad>/data-root` (copy of the previous one, collected grok + areview + usage).
- **Exact next action (historical, before T22a; superseded by the one at the top of Resume):** read this file and `tasks/todo.md` (T19–T22, Checkpoint E done-notes); `git status`; run
  `npx vitest run skills/automation-review lib/qa-review lib/tests lib/scorecard-ledger` → 221 files / 2820,
  `npx vitest run skills/harness-scorecard` → 199 / 2487, both `run.sh --self-test` ok; do T22a–T22c (owner answers to
  Checkpoint E, below) test-first, with Playwright evidence for the UI cell; then start T23 (SPEC-scheduler; T24 must write schedule-log lines through `lib/qa-review/scheduleLog.mjs`
  `validateScheduleLine`, shape in SPEC-scheduler "Clarified in T21").
- **Owner answers to the Checkpoint E report (2026-11-19)** — work items T22a–T22c in `tasks/todo.md`, all on this branch,
  test-first, **before T23**:
  1. A hand `FAIL SCRIPT` on an IMAGE call is a **miss**. IMAGE keeps its own metric with its own verdict reading: `areview.image-precision`
     reads the raw hand verdict instead of the shared normalizer that folds FAIL SCRIPT into hand-pass (PASS = hit; FAIL SCRIPT and
     FAIL PRODUCT = miss). Grok `hand.*` and the shared normalizer stay unchanged. → T22a.
  2. The new ledger lane `clearance` is **confirmed** (no work).
  3. **Build the "baseline updated and green" source** for `areview.image-precision` in this branch. Not designed yet: first find
     where the evidence lives (Spectre baseline accept/update for the case's screenshot, and/or a test-repo baseline commit,
     followed by a green run of the TC), then spec it (SPEC-scorecard-areview §4, and SPEC-outcomes if it becomes an Outcome event:
     one fact, one writer), then build it. If the evidence needs network access or credentials that aren't there, stop and ask.
     → T22b.
  4. Cost per success staying unavailable until review and hand run in separate sessions (T24 does that) is **accepted** (no work).
  5. **Add `areviewhand.product-recall-observed`** to the catalog (catalog.mjs + METRICS-CATALOG.md, same definition as
     `hand.product-recall-observed` over local hand rows), and fill the hand-check row's recall cell in the UI. → T22c.
- **Live scratch data (this session, may be cleared):** `/private/tmp/claude-975594374/-Users-xuyin-Documents-Repository-qa-skills--claude-worktrees-goofy-shimmying-wigderson/18bbabd7-d99a-4dba-bf51-84f1f0f05cf1/scratchpad/data-root`
  (afternoon `-17` handed-off; reporteditor `2026-11-19` re-rendered with the live hand check).
