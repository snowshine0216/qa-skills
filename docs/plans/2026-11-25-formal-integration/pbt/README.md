# T3.2 Bombadil spec: reachable feature controls

This folder holds the R6 pilot spec ([r6-pbt/spec.ts](../../2026-11-24-formal-coverage-scorecard/r6-pbt/spec.ts),
left as it was), changed so Bombadil can reach the BCIN-6386 controls. It also adds the model rules and the product
oracles as properties.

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
| `observe-extract.ts` | The S2 `modelObs` spike. It is not wired in yet (T3.3) |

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
- The save-question text (base probes P2/P3).

**UNVERIFIED** (treat what they report as leads):
- How a disabled Undo looks.
- That the ⋮ click opens a popover, and the "Remove All" item in it. No pilot trace ever showed it.
- The save dialog's markup and its "Don't Save" button.
- Whether a CDP drag starts react-dnd. The tracker counts `dragStarts` and `drops`.
- Whether the editor acts on synthetic events. The tracker counts `xSynthetic` apart from `xTrusted`.
- The grid header selector used by the stale-grid oracle.
- That no legitimate state hides every panel.
- Whether a long REPORT OBJECTS list is virtualized.

## Switches and commands

`ABLE_TO_FAIL` (set by `MODE=grid`) runs under the default application, where "x" removes from the grid only. The
weights drop every action that resets the tracker, so INV_GONE_STAYS_GONE ("stayed") and INV_RFR_RESETS_UNDO must
break. The T3.2 acceptance is a break within 90 s. `CLOSE_DONT_SAVE=1` allows the title-bar Close and "Don't Save"
in the save dialog. Leave it off after a direct `/edit` start: Close lands on the Library home (P3), which is outside
`--allow-url` and ends the run. Save and Save As are blocked in every mode.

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

## Offline checks

`bash check.sh` runs `tsc --noEmit` (strict) against the 0.8.0 types, which it installs into
`${TMPDIR}/bombadil-types-0.8.0`, outside the repo. It then runs Bombadil's own load (bundle and evaluate) for
the default, able-to-fail and close-dont-save settings, pointed at a closed local port, with no browser.
`bash tests/formal_integration_pbt_run.sh` tests the runner's dry run.

These checks cannot show that the controls are reached, that a property breaks, or that a generator is right at run
time. Only a live run shows those.
