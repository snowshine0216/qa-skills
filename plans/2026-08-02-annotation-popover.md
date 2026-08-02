# Plan: anchored annotation chooser and editor

## Context

The run dashboard currently renders annotation controls and an inline editor in `tools/run-dashboard/static/dashboard.html:1493`. `openAnnotationEditor` writes global `state.editing`, rerenders the permanent Annotations card, and focuses its textarea. That focus moves the viewport away from the selected evidence. Phase controls are also rendered in the last phase-header grid track rather than the requested left edge.

The approved design is `docs/superpowers/specs/2026-08-02-annotation-popover-design.md`. The server's append-only `POST /api/annotate` contract remains unchanged.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Floating surface | One document-level popover anchored to the clicked control | Inline editor in the permanent card or modal dialog | Low: client-only rendering and state change |
| Existing-note entry | Chooser lists every folded-current annotation for the target, with one Edit action each | Automatically edit the latest annotation | Low: chooser rendering can be replaced without changing storage |
| New-note entry | Explicit New annotation action | Blank editor on every icon click | Low: mode transition only |
| Edit persistence | Reuse append-only correction by posting the existing `annotation_id` | Add PUT/update endpoint | High: server and storage model change |
| Consistency | Refresh-on-open with sequenced responses | Use the loaded snapshot only | Medium: removing sequencing is easy, but weakens multi-tab correctness |
| Permanent-card edit | Reuse the same popover anchored to each Edit button | Keep a second inline editor path | Medium: a second path duplicates state and accessibility behavior |

## Assumptions & open questions

- The existing server-folded annotation store is the authoritative current view; raw superseded and retracted records are not chooser entries.
- The current localhost single-operator trust boundary remains unchanged.
- The approved design answers all UX questions. There are no open questions blocking implementation.

## Out of scope

- Server routes, annotation storage, deletion, or raw-history UI.
- Visual redesign of the permanent Annotations card.
- Annotation support on new target kinds.

---

## Steps

1. Add `tools/run-dashboard/tests/annotationPopover.test.mjs` with one failing jsdom behavior test proving that a phase annotation control is left of the caret and opens an anchored chooser without changing scroll position or focusing an editor.
2. Implement the minimum shared popover shell, left-side control placement, target annotation lookup, and chooser rendering in `tools/run-dashboard/static/dashboard.html`; run the single tracer test to green.
3. Add one failing behavior test for New annotation opening a blank editor and implement that mode transition.
4. Add one failing behavior test for choosing any existing annotation and receiving its prefilled body, severity, and `annotation_id`; implement shared edit mode and route permanent-card Edit through it.
5. Add focused failing tests one at a time for same-button toggle, different-button replacement, Cancel, Escape, outside click, focus restoration/fallback, viewport clamping, bounded chooser scrolling, and ARIA state; implement each behavior minimally before moving to the next.
6. Add failing async tests one at a time for refresh-on-open sequencing, stale popover responses, POST failure text preservation, and committed-but-refresh-failed duplicate prevention; adapt annotation refresh/save orchestration until each passes.
7. Remove the obsolete inline `state.editing` rendering path and consolidate repeated popover logic without changing observable behavior.
8. Run the focused suite and the complete run-dashboard test directory, then inspect the live `http://localhost:4317/` interaction at desktop and narrow viewport widths.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Popover interaction, editing, positioning, async sequencing, and accessibility regressions | `npx vitest run tools/run-dashboard/tests/annotationPopover.test.mjs` | Exit 0 with zero failed tests |
| A2 | Existing dashboard behavior remains intact | `npx vitest run tools/run-dashboard/tests` | Exit 0 with zero failed tests |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Phase annotation chooser on desktop | Open `http://localhost:4317/`, open a run and phase, click the left-side annotation icon | Popover stays beside the icon, the page does not jump, all current notes have Edit, and New annotation is separate | `output/verification/run-dashboard/2026-08-02-annotation-popover-desktop.png` |
| E2 | Edit and New flows | In the same popover, open an existing note, save a correction, then create a new note | Existing text and severity are prefilled; New is blank; each save returns to the chooser with the result visible | `output/verification/run-dashboard/2026-08-02-annotation-popover-edit.png` |
| E3 | Narrow viewport containment | Repeat E1 at 390px viewport width | Popover remains inside the viewport with internal scrolling and no horizontal page overflow | `output/verification/run-dashboard/2026-08-02-annotation-popover-mobile.png` |
