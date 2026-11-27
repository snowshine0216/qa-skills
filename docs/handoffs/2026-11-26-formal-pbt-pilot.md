# Handoff: formal PBT pilot (Bombadil lane) — continue from a separate worktree (2026-11-26)

> Superseded on 2026-11-27 by [2026-11-27-qa-test-explore.md](2026-11-27-qa-test-explore.md) (ADR 0061: the lane became
> the explicitly invoked skill qa-test-explore).

Follows [2026-11-25-formal-integration.md](2026-11-25-formal-integration.md) (full history of the TLA+ tools, the
Formal tab and rounds 1–4). Direction: [ADR 0059](../adr/0059-formal-integration-direction.md),
[ADR 0060](../adr/0060-property-exploration-lane-unparked.md) (lane un-parked, outside qa-test-run). Results:
[backtest-results.md](../plans/2026-11-25-formal-integration/backtest-results.md). Plan status:
[todo.md](../plans/2026-11-25-formal-integration/todo.md).

## Active work

- **Goal and scope:** make the Bombadil property lane prove its value: turn run detections into replay-confirmed
  findings under the evidence rule, then run the T3.7 rotation that ADR 0060's revisit (four weeks) is judged on.
- **Merged to main:** PR #1276 (formal integration), #1277 (`--reduce`, evidence rule), #1279 (anchors,
  `--from-load`). This handoff and the worktree support: PR from `docs/formal-pbt-pilot-handoff`.
- **Pilot worktree (owner, 2026-11-26: pilots run outside the main workspace, which stays on `main`):**
  `/Users/xuyin/Documents/Repository/qa-skills-formal-pilot` on branch `feat/formal-pbt-pilot`. Outputs still land in the primary checkout's
  `output/formal-backtest/` (qa-skills main-root rule); `.env` stays in the primary checkout.
- **Live environment (owner-approved, tec-l-1183620 only):** lane `formal-backtest-1` (secret names
  `QA_FORMAL_BACKTEST_USER` / `QA_FORMAL_BACKTEST_PASS` / `QA_FORMAL_BACKTEST_URL`), report-mode app
  `APP_FORMAL_BACKTEST_ReportMode` = `6B59ABCDB05047AB8692F7C756A46ADA`, fixtures F1–F6, F8 in the lane's profile
  ([fixtures/built.json](../plans/2026-11-25-formal-integration/fixtures/built.json)), F7 = blank-report URL.

## Evidence and decisions

| Defect (Will Not Fix, known) | Detected in a run | Evidence label | Source |
|---|---|---|---|
| BCIN-10869 analytical-engine refusal, panels gone after OK | yes (F1, F2; INV_PANELS_STAY live since round 2) | CONFIRMED (window), 3/3 | T3.6 C3 (window size 3 chosen then); round-4 auto-reduced attempt 1/3 |
| BCIN-10870 Undo enabled after removing a derived metric | yes (F5) | **CONFIRMED (auto-reduced)**, 2/3 | round 4: rule anchor, ddmin 19 → 1 step |
| BCIN-10868 refused removal, then Close asks nothing | yes (F2, INV_ASK) | **CONFIRMED (auto-reduced)**, 2/3 | round 5: inert-Close pre-pass, from-load window 82 → 6 steps; control does not isolate a trigger (budget stop) |
| BCIN-10888 failed update, OK, x, Close asks nothing | yes (F4 r4 run: shape 5 times) | not confirmed | from-load 44-step window 0/3 |
| BCIN-10935 click dropped during a held update | yes (F4, CLICK_DROPPED) | not confirmed | from-load 208-step window, 0/2 valid |
| BCIN-10867, 10911 | no | – | – |
| BCIN-10886 | lead (needs Save As, blocked) | – | – |

- **Evidence rule (owner):** a confirmation may rest on a shortened replay only if the shortening is mechanical
  (rule anchors + `--reduce` ddmin over the recorded run); labels CONFIRMED (window) / (auto-reduced) /
  (hand window). Round-2 hand-reduced confirmations are superseded.
- **Accepted decisions:** ADR 0060; the spec presses the error dialog's OK inside the boundary; in-page network seams
  (`failTemplateUpdate`, `slowTemplateUpdate`); Close path = direct `/edit` start + exact Library home (Back only).
- **Checks on main (d9539d7b4):** vitest `skills/qa-test-plan skills/harness-scorecard lib/tests` 4,887 pass;
  `tests/formal_integration_pbt_run.sh` 29 (30 on this branch); `pbt/check.sh` ok. Full `npm test`: 1 failure also on
  main (`qa-wdio-author` hardcodePolicy); 8 more (findingsSync, knowledge-dashboard) only in the primary checkout
  because they read its local gitignored state (they pass from a clean worktree).
- **Live totals so far:** about 8 h 45 min over rounds 1–4; no Save, inventory unchanged in every batch, 0 password hits.
- **Known gaps:** 73–88% of run actions are Wait (the editor is busy); single-session ddmin candidates can mislead
  (10869); windows start with inert steps (a Close that did nothing in the run leaves the editor in a replay); the
  F8 trace check rejects at the first paused removal (Q5 model gap or lead); Bombadil ends a run on a 30 s Reload
  timeout; after the 2026-11-26 host outage the lane's predefined My Reports is a new empty folder (inventory uses
  search).

## Resume

### Start a pilot session in the worktree

```bash
cd /Users/xuyin/Documents/Repository/qa-skills-formal-pilot
git fetch origin && git status          # branch feat/formal-pbt-pilot; rebase on origin/main when main moves
export ENV_FILE=/Users/xuyin/Documents/Repository/qa-skills/.env            # replay-window.mjs and cdp-login.mjs need it; run.sh and infra/* default to it
export NODE_OPTIONS=--use-system-ca     # lab CA from the system store (never NODE_TLS_REJECT_UNAUTHORIZED=0)
node docs/plans/2026-11-25-formal-integration/infra/create-app.mjs        # app still there? (reuses it by name)
node docs/plans/2026-11-25-formal-integration/infra/lane-fixture.mjs inventory > /tmp/inv-before.txt
```

### Per run or replay batch (safety, every time)

1. One live session at a time on the lane; never Save / Save As; only the lane, the app and the fixtures.
2. After it: `node .../infra/close-lane-sessions.mjs` (0 left), `lane-fixture.mjs inventory` identical to before,
   `pkill -f -- "--user-data-dir=<profile-root>"` (mkdir the profile root before a run).
3. Password scan over what the batch wrote (read both passwords from `.env` inside a script, never print) = 0 hits.

### Commands

```bash
# A 10-minute report-mode run (see pbt/README.md for FOCUS, MODE=grid, CLOSE_DONT_SAVE)
USER_VAR=QA_FORMAL_BACKTEST_USER PASS_VAR=QA_FORMAL_BACKTEST_PASS APP=6B59ABCDB05047AB8692F7C756A46ADA \
  bash docs/plans/2026-11-25-formal-integration/pbt/run.sh /Users/xuyin/Documents/Repository/qa-skills/output/formal-backtest/<name> <profile-root> <reportId> 10m
bombadil trace --json <out>/run.bin > <out>/trace.json
# Gate a violation class mechanically (no --onset / hand --window on a reported label)
USER_VAR=QA_FORMAL_BACKTEST_USER PASS_VAR=QA_FORMAL_BACKTEST_PASS node docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs \
  <out>/trace.json <PROPERTY> --start <run start url> --out /Users/xuyin/Documents/Repository/qa-skills/output/formal-backtest/replay/<name> --reduce [--from-load] [--then-ok] [--allow-home]
```

### Remaining work, in order (owner to pick)

1. ~~**Inert-step pre-pass**~~ done in round 5 (`inertSteps.mjs`, Close rule only; see backtest-results round 5). Was: (`reduceUnits.mjs`): drop steps the run shows had no effect (a Close that stayed on the
   page, a click on a non-target). Purpose: make the 10868/10888 from-load windows replayable, i.e. find out whether
   their failures are replay tooling or real flakiness.
2. **Replicated ddmin candidates** (e.g. 2 sessions per candidate, accept on 2/2 or on 1 + a later gate). Purpose:
   stop flaky sessions from steering the reduction (10869); costs about 2× sessions.
3. **BCIN-10869 label:** keep CONFIRMED (window) or require an auto-reduced re-proof (needs 2).
4. **T3.7 nightly rotation** over fixtures and neighbouring surfaces (consumption, prompts, dashboard editor) with
   generic + model properties; record findings/week, replay rate and cost on the scorecard. Purpose: the only test of
   ADR 0060's real question (does the lane find *new* defects?); judged after four weeks.

Exact next action: open the worktree, run the session-start block, then item 1 (offline TDD, then one live
`--reduce --from-load` on BCIN-10868).
