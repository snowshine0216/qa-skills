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

Only one annotation popover may be open at a time.

Every annotation entry point uses this state. The permanent card's row-level Edit action opens the same popover directly in `edit` mode, anchored to that Edit button; it no longer inserts an inline editor into the card.

## Rendering and Positioning

- Render one document-level popover so table and phase-card overflow cannot clip it.
- Position from the anchor button's bounding rectangle.
- Prefer placement below and aligned to the anchor's left edge.
- Flip above when there is insufficient room below and clamp horizontally inside the viewport.
- Cap the popover at `min(70vh, 560px)` and scroll its chooser/editor body internally so any number of annotations remains reachable without extending beyond the viewport.
- Reposition on resize or scroll without changing document scroll position.
- Move the phase annotation button into the first grid track and retain the row's existing click-to-expand behavior by stopping propagation on the button.
- Clicking a different annotation icon replaces the open popover and resolves the new target's chooser.

## Data Flow

1. Open the anchored popover immediately in a loading state without navigating, using a new popover identity.
2. Refresh run annotations from the server so the chooser reflects concurrent changes from other tabs.
3. Apply the refreshed chooser only if the popover identity and target still match; otherwise discard the stale completion.
4. Selecting Edit supplies the chosen record to the existing editor controls.
5. Selecting New supplies an empty record.
6. Save posts through the existing `POST /api/annotate` endpoint with a request identity tied to the current popover identity.
7. Edits include the existing `annotation_id`; new records do not.
8. Treat HTTP 201 as committed even if a later refresh fails. Never re-enable the same editor as unsaved after a committed response; instead show that the annotation was saved but the view could not refresh, and require close/reopen to reconcile.
9. Refresh run annotations and board annotation counts from the server.
10. Rerender the chooser at the same anchor with the saved result visible only when the popover/request identity still matches. A stale completion may update shared authoritative stores, but it must not reopen, replace, or move the current popover.

No server or annotation-storage format change is required.

## Failure Handling

- A failed save uses the existing page failure callout.
- Keep the popover editor open after a failed save so entered text is not lost.
- Disable Save only while the request is active and restore it if the request fails.
- Distinguish a POST failure from a post-commit refresh failure. Only a POST failure restores Save; a refresh failure reports "saved, refresh failed" and prevents duplicate resubmission.
- If the anchor disappears during a run rerender or navigation, close the popover safely.
- Ignore late open/save completions for a closed or replaced popover by checking their captured identity before rendering.

## Accessibility

- Give annotation buttons an accessible label describing the target.
- Connect each button to the popover with `aria-expanded` and `aria-controls`.
- Give the non-modal popover `role="dialog"`, an accessible name containing the target label, and a stable id referenced by `aria-controls`.
- On chooser open, focus the popover container without focusing a textarea; Tab then reaches each annotation's Edit action and the New annotation action in visual order.
- Move focus into the textarea only after the operator chooses New or Edit.
- Each chooser entry displays severity, a one-line body excerpt, latest correction time, and author. Its Edit button accessible name includes the severity, body excerpt, and author so repeated controls are distinguishable.
- Cancel from an editor returns to the chooser and focuses the popover container. Successful Save returns to the refreshed chooser, focuses the container, and visually identifies the saved annotation. If refresh fails after commit, focus the popover's saved-state message.
- Support Escape to close and restore focus to the originating button. Outside click closes without moving focus unexpectedly.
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
- POST failure versus committed-but-refresh-failed behavior, including duplicate-resubmission prevention;
- focus restoration, `role`, accessible name, `aria-expanded`, `aria-controls`, and keyboard operation;
- permanent-card Edit opening the shared popover directly in edit mode;
- failed saves preserving editor contents.

## Out of Scope

- Changing the append-only annotation model.
- Adding delete support.
- Replacing the permanent Annotations card.
- Showing annotations from other targets in the chooser.
