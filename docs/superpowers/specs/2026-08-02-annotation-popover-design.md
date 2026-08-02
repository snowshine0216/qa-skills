# Annotation Popover Design

## Goal

Make annotations editable in context without moving the operator away from the evidence being inspected.

## Interaction

- Put the annotation icon on the left edge of each annotatable target's action area. In phase rows, it is the first grid cell before the disclosure caret; in error blocks it precedes the error content; in artifact rows it becomes the first column; and the run-level icon precedes the Annotations card title.
- Clicking the icon opens a popover anchored to that icon. It must not scroll the page or switch to the Annotations card.
- The popover lists every current logical annotation for the target, ordered by latest correction timestamp (`created_at`) descending and then `annotation_id` ascending as a deterministic tie-breaker. "Current logical annotation" means the server-folded latest record for each `annotation_id`, matching what the permanent Annotations card shows; superseded correction records and retracted annotations are history in the append-only file, not separate chooser entries.
- Each listed annotation has an Edit action that opens a prefilled editor inside the same popover.
- A separate New annotation action opens a blank editor.
- Save keeps the append-only correction model: edits post the existing `annotation_id`; new annotations omit it.
- After Save, refresh authoritative annotation data and return the popover to its chooser view.
- Cancel returns from the editor to the chooser. Escape and outside click close the popover without changing data.
- The permanent Annotations card remains the run-level folded-current view and retains its existing edit controls. Raw superseded and retracted records remain available only in the append-only file and CLI history surfaces; neither UI presents them as separate current annotations.
- Clicking the same annotation icon while its popover is open closes it. Closing and later clicking the icon opens a freshly resolved chooser, including annotations saved since the previous opening.

## Client State

Replace the page-level inline `editing` state with popover state containing:

- the target and run;
- the clicked anchor element;
- the mode: `choose`, `new`, or `edit`;
- the selected existing annotation when mode is `edit`.
- a monotonically increasing popover identity and optional in-flight request identity.
- monotonically increasing refresh sequence numbers for the run annotation store and board digest.

Only one annotation popover may be open at a time.

Every annotation entry point uses this state. The permanent card's row-level Edit action opens the same popover directly in `edit` mode, anchored to that Edit button; it no longer inserts an inline editor into the card.

## Rendering and Positioning

- Render one document-level popover so table and phase-card overflow cannot clip it.
- Position from the anchor button's bounding rectangle.
- Align to the anchor's left edge and choose whichever of the space above or below the anchor is larger.
- Clamp horizontally and vertically inside an 8px viewport margin. Set maximum height from the chosen side's actual available space, capped at 560px, rather than from viewport height alone.
- Scroll the chooser/editor body internally so any number of annotations remains reachable without extending beyond the available placement space.
- Reposition on resize or scroll without changing document scroll position.
- Move the phase annotation button into the first grid track and retain the row's existing click-to-expand behavior by stopping propagation on the button.
- Clicking a different annotation icon replaces the open popover and resolves the new target's chooser.

## Data Flow

1. Open the anchored popover immediately in a loading state without navigating, using a new popover identity.
2. Refresh run annotations from the server so the chooser reflects concurrent changes from other tabs. Assign every refresh a monotonically increasing sequence number.
3. Apply refreshed data to shared annotation stores only when its sequence is newer than the last applied sequence. Apply it to the chooser only if the popover identity and target also still match; otherwise discard the stale completion entirely.
4. Selecting Edit supplies the chosen record to the existing editor controls.
5. Selecting New supplies an empty record.
6. Save posts through the existing `POST /api/annotate` endpoint with a request identity tied to the current popover identity.
7. Edits include the existing `annotation_id`; new records do not.
8. Treat HTTP 201 as committed even if a later refresh fails. Never re-enable the same editor as unsaved after a committed response; instead show that the annotation was saved but the view could not refresh, and require close/reopen to reconcile.
9. Refresh run annotations and board annotation counts from the server.
10. Rerender the chooser at the same anchor with the saved result visible only when the popover/request identity still matches. A stale completion must neither update shared stores nor reopen, replace, or move the current popover.
11. Permanent-card Edit follows the same loading refresh before entering edit mode, then resolves the requested `annotation_id` from the refreshed folded store. If it changed concurrently, edit the refreshed body and severity. If it was retracted or no longer exists, show a non-destructive "annotation is no longer current" message and return to the target chooser.

No server or annotation-storage format change is required.

## Failure Handling

- A failed save uses the existing page failure callout.
- Keep the popover editor open after a failed save so entered text is not lost.
- Disable Save only while the request is active and restore it if the request fails.
- Distinguish a POST failure from a post-commit refresh failure. Only a POST failure restores Save; a refresh failure reports "saved, refresh failed" and prevents duplicate resubmission.
- If the anchor disappears during a run rerender or navigation, close the popover safely.
- Ignore late open/save completions for a closed or replaced popover by checking their captured identity before rendering.
- Sequence shared-store updates as well as popover rendering so an older response cannot overwrite newer annotations or counts.

## Accessibility

- Give annotation buttons an accessible label describing the target.
- Connect each button to the popover with `aria-expanded` and `aria-controls`.
- Give the non-modal popover `role="dialog"`, an accessible name containing the target label, and a stable id referenced by `aria-controls`.
- On chooser open, focus the popover container without focusing a textarea; Tab then reaches each annotation's Edit action and the New annotation action in visual order.
- Move focus into the textarea only after the operator chooses New or Edit.
- Each chooser entry displays severity, a one-line body excerpt, latest correction time, and author. Its Edit button accessible name includes those fields plus the unique `annotation_id`, so repeated controls remain distinguishable.
- Cancel from an editor returns to the chooser and focuses the popover container. Successful Save returns to the refreshed chooser, focuses the container, and visually identifies the saved annotation. If refresh fails after commit, focus the popover's saved-state message.
- Support Escape to close and restore focus to the originating button. Outside click closes without moving focus unexpectedly.
- If the originating anchor disappears while focus is in the popover, close it and move focus to the programmatically focusable main run-view container as a stable fallback.
- Keep chooser and editor actions keyboard operable, including Enter/Space activation through native buttons.

## Tests

Add DOM-level regression coverage for:

- the phase annotation icon appearing before the caret;
- error, artifact, and run annotation icons appearing at the left edge of their action areas;
- opening the chooser without focusing a textarea or changing scroll position;
- the popover being anchored to the clicked button and clamped inside the viewport;
- long chooser lists using bounded internal scrolling;
- opening without navigation, hash change, panel switch, or Annotations-card scrolling;
- listing every current logical annotation for the selected target, each with an Edit action;
- New annotation opening a blank editor;
- Edit opening the selected annotation's body and severity;
- Save using or omitting `annotation_id` as appropriate;
- same-icon toggle, different-icon replacement, Cancel, Escape, and outside-click behavior;
- refresh-on-open consistency and stale open/save completion guards;
- request sequencing that prevents stale shared-store updates;
- POST failure versus committed-but-refresh-failed behavior, including duplicate-resubmission prevention;
- focus restoration, `role`, accessible name, `aria-expanded`, `aria-controls`, and keyboard operation;
- anchor-removal focus fallback and concurrent permanent-card Edit resolution;
- permanent-card Edit opening the shared popover directly in edit mode;
- failed saves preserving editor contents.

## Out of Scope

- Changing the append-only annotation model.
- Adding delete support.
- Replacing the permanent Annotations card.
- Showing annotations from other targets in the chooser.
