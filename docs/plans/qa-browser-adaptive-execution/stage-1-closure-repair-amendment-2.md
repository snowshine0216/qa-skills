# Plan: Stage 1 repair amendment 2 — preserve stale live status across rerenders

## Context

The user approved Stage 1 repair revision 2 for SR1–SR4 (`stage-1-closure-repair-plan.md` SHA-256 `c324233eb7ec0ce3baa1bbe50fb46629d6623b3521b2280281f37af560e53a88`; index SHA-256 `b42a2cddb43aa23ad8e2c95bbfe45ef135e9a2c5a5098138b3c1db96cddd2725`). Do not mutate those approval-bound files. SR3's timeout behavior passes its focused test and browser test, but independent implementation review found that a later `renderL2()` call recreates `liveExecutionNode(ctx, view.live_progress)` with default `stale:false`. A phase filter or artifact rerender therefore removes the stale warning without any new producer evidence. This amendment adds one view owner, a unit RED test, and a browser stale-rerender assertion to the same Stage 1 milestone.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Stale state owner | Keep client transport staleness in `liveRefresh.stale`, set on failed/timed-out request and cleared only on accepted success or new run start; `liveExecutionNode` reads it by default | Mutate server `liveness.freshness` or observe DOM replacement | One view and one refresh owner change; avoids conflating server freshness with client fetch state |

## Assumptions & open questions

- The existing accepted server `live_progress` payload remains immutable on a browser fetch failure. Only client-side presentation is stale.
- No open product decision is identified. The independent reviews must verify that navigation disposal and new-run start cannot carry the flag into another run.

## Out of scope

Changing the read-only server API, annotation persistence, other dashboard cards, or Stage 2/3 behavior.

## Numbered work items

1. **SR5 — Retain stale live warning across detail rerenders** — S1.3; R5; packet: `stage-1-closure-repair-amendment-2-work-items.json#SR5`. RED at the refresh/view boundary: after a hung request times out, re-render the same live snapshot through `liveExecutionNode` with no explicit options, as `renderL2` does. The stale class and label persist; an accepted later response clears them. A browser flow aborts a live request, changes the phase filter at desktop/mobile widths, verifies the stale label remains, and captures it. Implement only in `live-refresh.mjs`, `live-execution.mjs`, `liveExecution.test.mjs`, and `liveExecution.browser.test.mjs`.

## Planning readiness reviews

### Cold implementer review

Independent review on 2026-09-23 raised CR-SR5-1 as open-material: E1 claimed stale desktop/mobile captures after rerender, but the existing browser test captured only healthy states and was outside green ownership. The amended plan owns `liveExecution.browser.test.mjs`, requires aborted-request plus phase-filter rerender assertions at both widths, and names separate stale captures. It also pins navigation/new-run reset and explicit `stale:false` precedence in the unit RED. Re-review found no remaining material issue.

### Cross-stage contract review

Independent cross-stage review on 2026-09-23 found the same visual-evidence mismatch. The browser flow and capture paths above resolve it; the server `live_progress` payload remains untouched, navigation/request ownership remains in SR3's refresh owner, and all new captures stay under `s1-repair/`. Re-review returned ready with no remaining material issue. Implementation review must verify the test actually captures stale state after each rerender.

## Stage closure gate hook

The approved Stage-1-only G1 exception continues to supersede the CDT-specific packet/hook. Retain exact ownership, TDD, independent review, durable evidence, new informed user acceptance, `ship`, and `stage-done`; do not assert a fabricated gate result.

## Steps

1. Obtain approval of this additive SR5 ownership; preserve the revision-2 plan/index hashes above.
2. Have an implementer add the RED rerender test, then persist and consume client stale state with a minimal GREEN change.
3. Rerun the focused Vitest, desktop/mobile browser compatibility test with `QBT_LIVE_SCREENSHOT_DIR` set to `s1-repair/`, combined Stage 1 checks, and independent implementation review.
4. Bind the refreshed bytes and visual captures into the new Stage 1 acceptance packet before resuming ship/stage-done.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Timeout stale state survives detail rerender and clears on accepted data | `node_modules/.bin/vitest run tools/run-dashboard/tests/liveExecution.test.mjs` | The named new regression and all existing live refresh tests pass; navigation/new-run reset and explicit option precedence are pinned |
| A2 | Desktop/mobile stale rerender UI | `QBT_LIVE_SCREENSHOT_DIR=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair node_modules/.bin/playwright test tools/run-dashboard/tests/liveExecution.browser.test.mjs --project=compatibility --workers=1 --reporter=list --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair/test-results` | One compatibility test passes after aborted request plus phase-filter rerender at both widths; stale screenshots stay under `s1-repair/` |
| A3 | Source hygiene | `git diff --check` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Stale warning after a browser rerender | Open the desktop/mobile stale captures and the recorded browser rerender assertion | The current-execution card labels old data stale at both widths after the filter changes, until an accepted update; no clipped labels or lost annotation draft | Primary `output/playwright/qbt-adaptive-execution/s1-repair/{stale-desktop,stale-mobile}.png` plus final repair receipt |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| User sees that a run state is stale after a failed fetch, even after filtering/rerendering | A1, A2, E1 |

Approval of this amendment authorizes SR5 implementation only. Fresh implementation evidence and visual acceptance remain separate decisions before merge.
