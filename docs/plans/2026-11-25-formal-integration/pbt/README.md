# T3.2 Bombadil spec: reachable feature controls

This folder holds the R6 pilot spec ([r6-pbt/spec.ts](../../2026-11-24-formal-coverage-scorecard/r6-pbt/spec.ts),
left as it was), changed so Bombadil can reach the BCIN-6386 controls. It also adds the model rules and the product
oracles as properties.

**Moved (qa-test-explore X4, 2026-11-27):** the spec modules (`*.ts`), `variant.sh` and `check.sh` now live in
[`skills/qa-test-explore/profiles/report-editor/spec/`](../../../../skills/qa-test-explore/profiles/report-editor/spec/).
The runner, the login helper and the replay tools stay here: `run.sh` sources `variant.sh` from there and copies the
spec from there; `replay-seam.mjs` imports `seamRules.ts` from there. The file names below refer to that folder.

## Live runs (dedicated lane, tec-l-1183620, fixture F4, grid able-to-fail, 90 s)

Outputs are in `output/formal-backtest/` in the main checkout.

| Run | Result | What changed after it |
|---|---|---|
| `able-to-fail-grid-F4-20261125T082401Z` (coordinator) | **Not met.** busy was true in 1,442 of 2,161 states, all real loads: "Loading Data..." after the removals (11 s), and Edit Drill Map → Browse stuck on "Loading..." for 35 s until "An unknown error" (both INV_ERR onsets). The tracker reset whenever REPORT OBJECTS was unreadable (4 resets), and the error's Reload came 8 s after the last removals | Edit Drill Map blocked in every mode; `escapeStuck` (Escape or Cancel after 20 s busy); no reset on an unreadable Report Objects list; able-to-fail drops Re-Execute, Re-Prompt, Pause/Resume and any "Add…" |
| `t32-grid-F4-r1-…` | Invalid: the session was lost 1.85 s in (the infra "session trap") | `cdp-login.mjs` settles 8 s after login, then opens the editor fresh; `run.sh` stops when the editor did not load |
| `t32-grid-F4-r2-…` | **Met.** INV_GONE_STAYS_GONE broke at 14.1 s ("Region stayed (x)"). 14 removals tracked (8 trusted, 5 synthetic), 0 resets, all 14 still in Report Objects at the end. INV_RFR_RESETS_UNDO was never read (`undoChecked` 0) | A pending Undo reading is now dropped only by a click on a control outside the object panels; settle time is 800 ms |
| `t32-grid-F4-r3-…`, `t32-grid-F4-r5-…` | Invalid: login stayed on the login page for 99 s (r5 even with 3 form attempts). Both came right after a run whose logout deleted live connections; r2, r4 and r6 (after a 3-minute pause) logged in. This looks like a server-side delay after the forced logout, but that is not confirmed | Login retries; a failed login records the page text (`authText`) |
| `t32-grid-F4-r4-…` | **Met.** INV_RFR_RESETS_UNDO broke at 3 s, INV_GONE_STAYS_GONE at 10 s. But there were 27 tracker resets, all right after clicks in ALL OBJECTS (a press on a row's hover "Add" adds the object) | ABLE_TO_FAIL keeps default clicks out of the ALL OBJECTS panel |
| (after r6) | An orphan headless Chrome from the 08:24Z run (started 08:24:14Z, scratch profile) held port 9343 through r1–r6. Login and Bombadil probably drove its tab, which may explain the r3/r5 login failures. It was stopped, the lane was logged out again (0 sessions) and the inventory was unchanged | `run.sh` refuses to start while its debugging port is in use |
| `t32-grid-F4-r6-…` | **Met, clean.** INV_RFR_RESETS_UNDO broke at 1 s ("Undo enabled after removing …"), INV_GONE_STAYS_GONE at 10 s ("Year stayed (x)"), plus one noUnhandledPromiseRejections. Tracker: 7 removals (6 trusted, 1 synthetic), **0 resets**, all 7 still in Report Objects after 86 s. busy was never true. Actions: 1,087 Click, 574 Wait, 2 Custom | – |

| File | What |
|---|---|
| `spec.ts` | Entry. Holds the properties (model rules and product oracles), the action weights, and the exported generators (`explore`, `burstRepeat`, `recoverFromError`, `waitWhileBusy`) |
| `config.ts` | The run switches `ABLE_TO_FAIL` and `CLOSE_DONT_SAVE`, plus the windows used by the oracles and the tracker |
| `safety.ts` | The D6/R6 safety rules: the BLOCK list, title-bar Close, consumption's Edit, error-dialog OK, prompt exits, and the REPORT OBJECTS filter |
| `tracker.ts` | The removal tracker behind INV_GONE_STAYS_GONE and INV_RFR_RESETS_UNDO, with counters in its `stats` |
| `targets.ts` | The feature controls, read from the page in every state (`featureTargets`), and the burst bookkeeping |
| `synthetic.ts` | The in-page custom action that hovers, then clicks or bursts |
| `oracles.ts` | Readings for INV_GRID_IN_REPORT, stale grid and panels vanish |
| `page.ts` | The in-page DOM readers that the modules share |
| `run.sh`, `cdp-login.mjs`, `variant.sh` | The runner, the login helper and the run-copy maker |
| `check.sh`, `exports.check.ts` | The offline checks |
| `observe-extract.ts` | The S2 `modelObs` spike, kept as it was; the wired form is `modelObs.ts` |
| `modelObs.ts` | The `modelObs` snapshot per state behind `MODEL_OBS` (T3.4) |
| `replay-window.mjs`, `replay-session.mjs`, `replay-steps.mjs`, `replay-page.mjs` | The replay gate (T3.5): plan, Playwright session, step executors, in-page readers |
| `okRules.ts`, `errorOk.ts` | Round 2: when the error dialog's OK may be pressed (pure), and its in-page record (`okState`) |
| `seamRules.ts`, `net.ts` | Round 2: the network seams and the page's request log (pure rules; in-page wrappers, the `t33Seam` custom action, `netState`) |
| `askRules.ts`, `ask.ts` | Round 2: INV_ASK (pure reading; in-page `askReading`, state in sessionStorage) |
| `dropRules.ts`, `dropped.ts` | Round 2: CLICK_DROPPED (pure reading; in-page `dropReading`) |
| `replay-seam.mjs` | Round 2: the replay re-arms a seam (Playwright route on its own page) and reads INV_ASK / CLICK_DROPPED |
| `replay-reduce.mjs` | Round 3: the live side of `--reduce` (one session per ddmin candidate, the gate and control, `reduce.json`) |
| `replay-copier.mjs` | `--fresh-copy` (qa-test-explore): one REST session that copies the source before every session; its login window goes to `reduce-sessions.jsonl` |

## Safety of the feature actions (review fix, 2026-11-25)

The default `clicks` always went through the D6 rules (`safety.ts`), but the feature generators did not: a hover
click (`xHover`, `menuHover`, `removeAllHover`, and the `close` / `dontSave` targets) clicks whatever element is on
top at the control's point, with that element's fingerprint. A menu item such as "Save" lying over a chip "x" would
have been clicked and could have overwritten a fixture copy. Now every feature target records `top`, the fingerprint
of the element on top at its point in that state (`targets.ts`), and `spec.ts` offers a target only when
`safeTarget` (`safety.ts`: the same BLOCK list, title-bar Close, consumption Edit, no-click boxes and tracker rules
as the default clicks) passes on it. `burstRepeat` reads the element on top at the burst point in the current state
(`Burst.top`) and repeats only when it passes too. `exports.check.ts` makes the rule a type-level requirement.
No report-mode run happened before the fix.

## What Bombadil 0.8.0 offers

These facts come from the published types (`@antithesishq/bombadil@0.8.0`) and the v0.8.0 source (`actions.rs`,
`verifier.rs`):
- **Action kinds:** Click, DoubleClick, TypeText, PressKey, ScrollUp/Down, MouseDrag, SetFileInputFiles,
  SetViewport, Back/Forward/Reload/Wait, plus `registerCustomAction`, a handler that runs in the page. There is
  **no hover, no mouse-move and no sequence action**.
- **Click** sends `mouseMoved`, `mousePressed` and `mouseReleased` back to back, with no pause. The chip "x" is a
  hover overlay, and in R6 a press like that landed on the `mstrmojo-Editor-curtain` (r6-results.md §5). So
  targets.ts offers a *hover* click first: a click at the control's point while something else is on top, which
  leaves the mouse there. In a later state, when `elementFromPoint` shows the control on top, it offers the control
  as *ready*, with a high weight. A chip whose "x" is not laid out at all gets a synthetic hover (`synthetic.ts`)
  instead. There is also a synthetic hover-then-click fallback.
- **MouseDrag** presses with no move first, so drag-out is offered only while the chip's label is on top.
- **Generators:** every exported generator weighs the same. `burstRepeat` is exported on its own, so busy does not
  gate it, and a burst continues with even odds.
- **Fingerprints** are camelCase. R6's hand-made `accessible_name` key was dropped silently. Feature clicks now use
  `getFingerprint`.

## Selector status

**JUSTIFIED** means the selector was seen in R6 or D6 evidence, mostly the R6 trace
`output/qa-test-plan/BCIN-6386-formal/pbt/20261125T031531Z-run/run.bin`:
- Grid zones and chips; chip "x" `span.clear-icon` (22,759 targets).
- REPORT OBJECTS list and its filter controls.
- ALL OBJECTS rows (aria-label "Attribute, X.").
- EDITOR ⋮ icon (2,886 states).
- Undo, Redo, Pause and Resume Data Retrieval (clicked 76, 66, 5 and 60 times).
- Title-bar Close (y 19.5), the EDITOR tab, and the D6 error, spinner and busy selectors.
- The save-question text (base probes P2/P3) and, since round 2, its markup (`.mstrmojo-ConfirmSave-Editor`, Don't
  Save a `div.mstrmojo-Button.nosave[role=button]`; `infra/probe-close-path.mjs`, 2026-11-26).

**UNVERIFIED** (treat what they report as leads):
- How a disabled Undo looks.
- That the ⋮ click opens a popover, and the "Remove All" item in it. No pilot trace ever showed it.
- Whether a CDP drag starts react-dnd. The tracker counts `dragStarts` and `drops`.
- Whether the editor acts on synthetic events. The tracker counts `xSynthetic` apart from `xTrusted`.
- The grid header selector used by the stale-grid oracle.
- That no legitimate state hides every panel.
- Whether a long REPORT OBJECTS list is virtualized.

## Switches and commands

`ABLE_TO_FAIL` (set by `MODE=grid`) runs under the default application, where "x" removes from the grid only. The
weights drop every action that resets the tracker, so INV_GONE_STAYS_GONE ("stayed") and INV_RFR_RESETS_UNDO must
break. The T3.2 acceptance is a break within 90 s. `CLOSE_DONT_SAVE=1` allows the title-bar Close and "Don't Save"
in the save dialog; see [Round 2](#round-2-2026-11-26-error-ok-network-seams-close-path) for the boundary it needs.
Save and Save As are blocked in every mode.

Credentials come only from `ENV_FILE`. `USER_VAR` and `PASS_VAR` give the *names* of the account variables:

```bash
# Grid-mode able-to-fail (90 s)
ENV_FILE=<main checkout>/.env USER_VAR=<ACCOUNT>_USER PASS_VAR=<ACCOUNT>_PASS MODE=grid \
  bash docs/plans/2026-11-25-formal-integration/pbt/run.sh <out-dir> <profile-root> <reportId> 90s
# Counted report-mode run (10 min)
ENV_FILE=<main checkout>/.env USER_VAR=<ACCOUNT>_USER PASS_VAR=<ACCOUNT>_PASS APP=<report-mode app id> \
  bash docs/plans/2026-11-25-formal-integration/pbt/run.sh <out-dir> <profile-root> <reportId> 10m
# Read the tracker counters of the last state
bombadil trace --json <out-dir>/run.bin | jq -c '.snapshots[]? | select(.name=="tracker") | .value.stats' | tail -1
```

Add `DRY_RUN=1` to check the inputs and print the start URL and boundary with no login. The as-run spec stays in
`<out-dir>/spec/`.

More switches (T3.4, T3.6):
- `MODEL_OBS=1` records a `modelObs` snapshot per state (`modelObs.ts`, which wraps
  `skills/qa-test-plan/references/models/report-editor/observe-dom.js`; `variant.sh` copies that file into the run
  copy). Convert with `bombadil-observed.mjs <trace.json> <observe.json> <out.jsonl>` and check with
  `check-trace.mjs <feature-dir> <out.jsonl>`. For F8 the unit map is `../fixtures/observe-F8.json`.
- `FOCUS=chipX,removeAll,...` keeps only the named catalog action groups among the feature generators (spec.ts
  `FOCUS_GROUPS`: chipX, undoRedo, addBack, removeAll, closeDontSave, dragOut, rapidBurst, pauseResume, and since
  round 2 the network seams failTemplateUpdate and slowTemplateUpdate); the generic D6 actions stay. run.sh refuses
  a name with no generator (`createBlankReport` is not built).
- `NEW=1` (F7): `<reportId>` is the Blank Report template (`05B202B9999F4C1AB960DA6208CADF3D`); the start is
  `<app URL>/<template>/edit?isNew=true` and the boundary the template's path.

## Replay gate: `replay-window.mjs` (T3.5)

```bash
ENV_FILE=<main checkout>/.env USER_VAR=QA_FORMAL_BACKTEST_USER PASS_VAR=QA_FORMAL_BACKTEST_PASS \
  node docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs <trace.json> <property> \
  --start <url or /app/... path> --out <dir> [--at i] [--onset i] [--window 8] [--runs 3] [--pace-ms 3000] \
  [--allow-url <prefix>] [--profile-root <dir>] [--then-ok] [--dry-run]
# after every batch
NODE_TLS_REJECT_UNAUTHORIZED=0 node --no-warnings docs/plans/2026-11-25-formal-integration/infra/close-lane-sessions.mjs
pkill -f -- "--user-data-dir=<profile-root>"
```

- **Plan** (pure, `skills/qa-test-plan/scripts/lib/formal/replay{Window,Oracle,Verdict}.mjs`): the onset is the
  first state that lists the property. A "stayed" INV_GONE_STAYS_GONE reading is a 10 s timer, so the window ends at
  the state where the tracker started watching that object (the "x"); `--onset` sets the window end by hand, and `--at` picks a later violating state (another class of the same property: its onset and its reading). The
  window is the last `--window` non-Wait actions up to it. A click on a ready chip "x" (the previous state's
  `featureTargets`) becomes "x on <chip>"; a hover click whose press hit an overlay becomes a hover only; the
  spec's `t32SyntheticClicks` becomes a real hover-then-click on the named chip or button; Waits fold into pauses
  (at most 10 s). The oracle comes from the violated property's cell at the onset.
- **Session** (`replay-session.mjs`, `replay-steps.mjs`, `replay-page.mjs`): a fresh Chrome profile under
  `--profile-root`, 1024x768, lane login (values passed to the page as evaluate arguments), 8 s settle, the start
  URL, then one step per `--pace-ms`. Every press first reads the element on top at its point: a blocked label
  (Save, Save As, Delete, Share, ...) is never pressed, a chip "x" is pressed only when that chip's "x" is on top
  (re-hovering up to 10 times: the editor curtain covers it for a while after a load), and a fingerprint mismatch
  is noted. The oracle is sampled once a second for its hold window. The session logs out at the end.
- **Verdict:** CONFIRMED when 2 of the first `--runs` valid sessions reproduce; NOT_CONFIRMED when 2 can no longer
  be reached; INCONCLUSIVE otherwise. Login failure, a missing app or object, the session cap, "Session Timed Out"
  or an editor that did not load make a session invalid; up to 3 extra sessions replace invalid ones.
- **Oracle needs the action:** "Year still in REPORT OBJECTS after x" counts only when the replay pressed the "x" of
  Year (the page records every "x" press); Undo enabled counts only after a replayed removal of a named object.
- **Round 2:** a `t33Seam` step re-arms the same seam at the same step (`replay-seam.mjs`: a one-shot Playwright
  route on the session's own page; it needs a Node that strips types, 22.18+ / 23.6+). `--allow-home` keeps the
  Library home inside the boundary. The INV_ASK oracle needs a replayed Close after a 2xx change, no save question,
  and the editor left; the CLICK_DROPPED oracle a replayed "x" on the named chip with no request of its own in 10 s
  and the chip still there.
- **`--then-ok`** (BCIN-10869): after a reproduced error dialog the session presses its OK and holds 15 s;
  `afterOk.panelsGone` per session and `afterOkVerdict` (same 2-of-N rule) say whether the editor panels vanished.

## Round 2 (2026-11-26): error OK, network seams, Close path

Owner decisions of 2026-11-26: (a) the spec may press an error dialog's OK when that stays inside the boundary;
(b) build the network seams for BCIN-10868, BCIN-10888 and BCIN-10935. Results:
[backtest-results.md](../backtest-results.md#2026-11-26-round-2) (BCIN-10868, BCIN-10888 and BCIN-10935 reproduced
3/3 from hand-reduced windows, superseded by round 3: NOT_CONFIRMED from their raw run windows, 10888 has no raw
window with its shape; INV_PANELS_STAY broke live on F1).

**The OK rule** (`okRules.ts`, `errorOk.ts`, `safety.ts okAllowed`, `spec.ts recoverFromError`). While a server or
engine error dialog is up, `recoverFromError` presses its OK (and the default clicks may too) unless the dialog is
the session-timeout one, or an earlier OK in this run left the boundary: an OK press is recorded in sessionStorage
with its path, and a state on another path within 10 s marks it "left" (R6: the OK went to Library home). A reload
of the same path is not leaving. After an OK, nothing but Wait is offered while the panels are gone (or for 4 s), up
to `OK_READING_MS` (18 s), so INV_PANELS_STAY (15 s) is read; then Reload recovers if the panels are still gone.
Blocked OK: Reload, as before.

**The seams** (`seamRules.ts`, `net.ts`). `netState` wraps the page's own `fetch` and `XMLHttpRequest` once per page
and logs every API request (method, masked path, status). The custom action `t33Seam(kind, mode, holdMs)` arms a
one-shot seam on the page's next template update, `PUT api/model/reports/<id>` (a report-mode "x" sends it, then
`POST .../manipulations`; probe 2026-11-26): `failTemplateUpdate` with `http500` (an injected 500 JSON answer) or
`network` (a `TypeError: Failed to fetch`, the BCIN-10888 symptom), and `slowTemplateUpdate` with a 3, 5 or 8 s hold
before the real request goes out (BCIN-10935). A seam only fails or delays a request the page made; nothing is sent
to the server, no request is crafted. Each arming, each ignored arming and each hit (with the request) is in the
`netState` snapshot of every state, so the trace shows them. Generators `seamFail` / `seamSlow` (weight 12) arm when
nothing is armed; FOCUS names `failTemplateUpdate`, `slowTemplateUpdate`.

**The properties.** `INV_ASK` (`askRules.ts`, `ask.ts`): a change is a 2xx template update sent 5 s or more after
the editor session began; manipulations alone (page-by pick, sort, Resume, Undo, Re-Execute) do not count, and a new
page (Reload: a fresh instance) starts a fresh session (both fixed after run r2-F4-10888 read a page-by pick and
changes from before a Reload); Undo, Redo, Re-Execute and Re-Prompt make the state unknown. A title-bar Close after a change that leaves the editor with no save question is a
violation. `CLICK_DROPPED` (`dropRules.ts`, `dropped.ts`): a trusted chip "x" press made while nothing was busy,
with no request of its own (its template update in report mode, any edit request in grid mode) within 10 s and the
chip still in the grid then. Synthetic and busy presses are counted apart in `dropReading.stats` and never break
it. Able to fail: the unit tests feed each property the defect's reading (`pbtAskDropRules.test.mjs`).

**The Close boundary.** Probe `infra/probe-close-path.mjs` (2026-11-26, F4): under the report-mode application,
consumption's Edit still drops `/app/config/<app>` (R6) and the editor it opens is in **grid mode** (Region stayed in
Report Objects after "x"), so the consumption start cannot test the report-mode defects. After a direct `/edit`
start the title-bar Close shows the save question (an mstrmojo `ConfirmSave` editor: the T3.6 selectors never matched
it, so before round 2 the spec could not have pressed Don't Save) and Don't Save lands on the Library home
`/MicroStrategyLibrary/app`; Back from there reopens the editor. So `CLOSE_DONT_SAVE=1` with a direct start adds the
exact home path to `--allow-url` (run.sh; no wildcard, nothing else of the Library), and on the home page the spec
offers only Back (`backFromHome`). The home page itself fires `DELETE api/dossierPersonalView` calls that answer
500 (the product's own, 18 in the probe): expect `noHttpErrorCodes` there.

```bash
# BCIN-10888 aim (F4): failure seam + Close
CLOSE_DONT_SAVE=1 FOCUS=chipX,failTemplateUpdate,closeDontSave APP=<report-mode app> ... run.sh <out> <profiles> <F4> 10m
# BCIN-10935 aim (F4): slow seam + bursts
FOCUS=chipX,slowTemplateUpdate,rapidBurst APP=<report-mode app> ... run.sh <out> <profiles> <F4> 10m
# Replay a class whose window holds a seam (re-armed at the same step) or a Close (home allowed)
node --use-system-ca replay-window.mjs <trace.json> INV_ASK --start <direct /edit path> --out <dir> --at <i> --allow-home
```

Reduced windows (round 2, superseded): the round-2 verdicts replayed hand-built minimal traces
(`output/formal-backtest/r2-reduced/reduce.mjs`, kept with the evidence, not in the repo). Under the evidence rule
below they are labelled "hand-reduced" and carry no CONFIRMED label; use `--reduce` instead.

## Automatic reduction: `replay-window.mjs --reduce` (round 3)

Owner decision 2026-11-26: **a confirmation may rest on a shortened replay only when the shortening is a mechanical
subsequence of the recorded run window, never a hand choice.**

```bash
ENV_FILE=<main checkout>/.env USER_VAR=QA_FORMAL_BACKTEST_USER PASS_VAR=QA_FORMAL_BACKTEST_PASS \
  node --use-system-ca replay-window.mjs <run>/trace.json <property> --start <direct /edit path> --out <dir> \
  --reduce [--reduce-budget 30] [--window 16 | --from-load] [--at i] [--pace-ms 3000] [--allow-home] [--dry-run]
```

- **Window.** The last `--window` (default 16 with `--reduce`) non-Wait actions up to the anchor, which is a rule
  per property, not a pick: the "x" of a "stayed" reading; for INV_ASK the last Close at or before the onset (the
  reading comes a state later); for CLICK_DROPPED the last "x" on the named chip at least 10 s before the onset. A seam
  still armed when the window starts (`netState.armed`) is carried in as the first step (its last `t33Seam` arming).
  `--at` chooses which violation (class) to replay; `--onset` (a hand-set window end) makes the label "hand window".
  Round 4 adds rules for INV_RFR_RESETS_UNDO, INV_PANELS_STAY and INV_GONE_STAYS_GONE and the `--from-load` window
  ([below](#round-4-window-rules-and---from-load)).
  The trace must be a recorded run: a window state without the browser's `resources` (a hand-built trace) is refused.
- **Pre-pass** (`reduceUnits.mjs prePass`): drops Waits, steps with no replay, scrolls that changed neither the window
  scroll nor the clickable points, clicks with an empty fingerprint, and (round 5, `inertSteps.mjs`) a title-bar
  Close the run stayed through: for 5 s after the press the run stayed on the same page, showed no save question and
  had no Reload, Back or Forward (an acting Close shows its effect within about 200 ms in the recorded runs). Its result is replayed once; if it does not
  reproduce, the whole window is replayed once. If neither reproduces, nothing is reduced (ddmin needs a reproducing
  start) and the gate runs on the window.
- **ddmin** (`ddmin.mjs`, 1-minimal): one fresh session per candidate, the same oracle. Candidates keep the window
  order and are subsequences only; a seam step is bound to the next action after it (dropped with it, kept before
  it). Tested candidates are cached. Invalid sessions (login failure, session cap, app missing, editor not loaded) are
  retried (3 at most per candidate), never counted as pass or fail and not charged to the budget. The budget
  (`--reduce-budget`, default 30) counts the valid reduction sessions, pre-pass and window included; when it runs out
  the smallest reproducing candidate so far is kept and `oneMinimal` is false.
- **Gate and control** (`reduceFlow.mjs gateReduction`): the final subsequence gets the usual gate (3 valid fresh
  sessions, 2 of 3). When it confirms, the control (the final minus the trigger) gets the same gate and should be
  NOT_CONFIRMED. The trigger comes from ddmin's results (`reduceRecord.mjs triggerUnit`): a unit is necessary when
  the final without it was tested and did not reproduce; the trigger is the last necessary unit that is not the
  oracle's own action (the Close for INV_ASK, the "x" on the named chip for CLICK_DROPPED, "stayed" and Undo),
  because dropping that action only makes the oracle unreadable. Fallbacks, in order: the last necessary unit; the
  last unit that is not the oracle's action (necessity untested); the last unit.
- **Invalid sessions (round 5).** When a candidate stays invalid after its retries, ddmin stops and, as at the budget,
  the smallest reproducing candidate so far is kept (`ddmin.stoppedBy: "invalid sessions"`). The live runner sweeps
  the lane (`replay-sweep.mjs`: `close-lane-sessions.mjs`, then a 60 s pause) after every invalid session and every
  10 sessions: each session leaves about 2 connections the logout does not free.
- **Labels:** `CONFIRMED (window)` when the final is the whole window, `CONFIRMED (auto-reduced)` for a pre-pass or
  ddmin result, `... (hand window)` with `--onset`; the same suffixes for NOT_CONFIRMED and INCONCLUSIVE.
- **Output:** `reduce.json` (`formal-reduce/v1`: window, pre-pass, units, every candidate with its positions (indexes
  into `plan.steps`), state indexes, result and sessions; the ddmin outcome; the final subsequence; trigger, gate,
  control, label), `reduce-sessions.jsonl` (every session in full as it ends; with `--fresh-copy` also the copier's
  REST login window, `{"phase":"copier","login":{...}}`), `cand-<n>-<attempt>.png`,
  `gate-session-<k>.png`, `control-session-<k>.png`. `--dry-run` writes `plan.json` with the pre-pass and units.

## Round 4: window rules and `--from-load`

Owner rule as before: no window end or start is set by hand. Every window end is a rule
(`skills/qa-test-plan/scripts/lib/formal/replayAnchors.mjs`):

| Property | Window end (anchor) |
|---|---|
| INV_GONE_STAYS_GONE | the removal press the tracker's reading names ("Year stayed (x)": the last "x" on Year, or on Metric Names, at or before the start of the tracker's watch of Year; "(removeAll)": the last Remove All) |
| INV_RFR_RESETS_UNDO | the last removal ("x" on a named object or on Metric Names, a synthetic "x" burst, Remove All) of an object the Undo reading names, before the onset; a later "x" on another chip is not the anchor |
| INV_PANELS_STAY | the error-dialog OK press before the onset (an OK with the dialog up in the state before it); the window also reaches back to the press that raised that dialog |
| INV_ASK | the last Close at or before the onset (round 3) |
| CLICK_DROPPED | the last "x" on the named chip at least 10 s before the onset (round 3) |
| any other property | the onset (its reading is the state the last action made, e.g. an error dialog) |

A rule that finds nothing exits 2 with `no anchor: <property>: <why>`: there is no fallback to the onset (round 3
fell back silently for INV_ASK and CLICK_DROPPED).

**`--from-load`** replaces the action count: the window runs from the first state after the last page load before
the anchor (the anchor's own navigation, a Close whose state is already the next page, does not count) (a Reload, Back or Forward action, or a state whose URL, without the hash, differs from the one
before) to the anchor, or from state 1 when the run had no load before it. The replay opens the start URL fresh, so
the load itself is not a step. `plan.json` and `reduce.json` record `windowMode` (`actions` or `from-load`) and
`load` (the load's state index). Such windows are long (82 and 208 steps on the round-4 classes), so each session
takes minutes; raise `--reduce-budget` and expect the live time, not the budget, to bind. When the budget runs out the
smallest reproducing candidate so far is kept (still a subsequence of the recorded run) and gated.

```bash
node --use-system-ca replay-window.mjs <run>/trace.json INV_ASK --at <i> --allow-home --start <direct /edit path> \
  --out <dir> --reduce --from-load --reduce-budget 40 [--pace-ms 1000]
```

## Offline checks

`bash skills/qa-test-explore/profiles/report-editor/spec/check.sh` runs `tsc --noEmit` (strict) against the 0.8.0 types, which it installs into
`${TMPDIR}/bombadil-types-0.8.0`, outside the repo. It then runs Bombadil's own load (bundle and evaluate) for
the default, able-to-fail and close-dont-save settings, pointed at a closed local port, with no browser.
`bash tests/formal_integration_pbt_run.sh` tests the runner's dry run.

These checks cannot show that the controls are reached, that a property breaks, or that a generator is right at run
time. Only a live run shows those.
