# Knowledge Dashboard inline review UI — approved design

## Goal

Refactor the Knowledge Inventory artifact dialog and Review Center queue so reviewers can read rendered knowledge, write their rationale immediately, and invoke every existing status-appropriate action without altering state transitions, persistence, or durable trace behavior.

The approved interaction reference is the browser mockup recorded under `.superpowers/brainstorm/`. It is design evidence only and is not production code.

## Non-negotiable compatibility contract

This is a presentation and interaction-placement change only. The existing review controller, API calls, transition service, expected digest/version protections, append-only feedback log, journal records, stale-state handling, and confirmation boundary remain authoritative.

| Current status | Existing actions that must remain | Existing result / behavior that must remain |
|---|---|---|
| Draft | Promote, Request changes, Reject, Feedback | Promote uses the promotion workflow; Request changes and Reject use the review workflow; Feedback is status-preserving and append-only. |
| Needs review | Approve, Request changes, Reject, Feedback | Approve queues Needs process; Request changes queues Changes requested; Reject queues Rejected; Feedback is status-preserving and append-only. |
| Changes requested | Approve, Retract request, Reject, Feedback | Approve queues Needs process; retract returns to Needs review; Reject queues Rejected; Feedback is status-preserving and append-only. |
| Needs process, Published, Processed, Rejected | Feedback when `feedback_allowed` is true | Feedback remains append-only and does not change the projected status. |

`Open` is the only removed Review Center button. Its reading purpose moves into the knowledge-content table cell. It must not remove any transition action or cause a new API or storage path.

The UI-action resolver is a pure presentation helper: combine the exact `review.available_actions` list with `promote` only for a Draft artifact, and `feedback` only when `feedback_allowed` is true. It never infers a transition from a display label. This preserves the current lifecycle while ensuring that actions such as `retract-change-request` cannot disappear from a Changes requested item.

Every action continues to require a non-empty operator comment and uses the current confirmation dialog. The inline field pre-populates that dialog; confirmation revalidates the current digest and status before invoking the existing mutation. A blank inline field disables every action for that row.

## Artifact dialog

1. Remove the **Review & feedback** tab. Retain **Knowledge content** and **Lineage**.
2. For `.md` content, replace raw Markdown `<pre>` output with a sanitized Markdown viewer backed by the already-installed `markdown-it` package. It renders headings, paragraphs, lists, links, code blocks, and tables using the dashboard’s existing dark theme.
3. Keep the viewer constrained to a fixed, responsive maximum height with `overflow: auto`, so large Markdown files scroll inside the dialog rather than extending past the viewport.
4. Directly under **Exact source content**, render the existing Governance review and Feedback controls appropriate to that artifact’s status. The field sits before the action group and remains visible without opening a separate tab.
5. Preserve the current confirmation modal and the precise state/trace semantics. The inline comment is copied to, not submitted around, that boundary.
6. JSON and other textual non-Markdown artifacts retain a bounded exact/structured text viewer rather than being misleadingly parsed as Markdown. Binary content retains the current metadata fallback. A truncated item states its truncated byte boundary.

## Review Center queue

The Queue tab uses six columns on desktop, while the current responsive card transformation remains for tablet and mobile.

| Column | Content |
|---|---|
| File name | Existing filename-first identity, with stable artifact ID still discoverable. |
| Status | Existing visible status and current/stale marker. |
| Knowledge content | An expandable, sanitized rendered Markdown excerpt. A long excerpt has its own bounded scrollbar. This replaces **Open**. |
| Artifact path | The canonical artifact/source path, not only a path hidden among evidence metadata. |
| Timestamp | Existing updated/created timestamp selection. |
| Action & rationale | One visible required rationale input plus all existing actions valid for the row’s status. Each action is disabled until the input has non-whitespace text. |

`reviewCenterReader` owns queue action projection. Its queue rows must add the current artifact’s `review.available_actions` and `feedback_allowed` fields (with no content bytes) alongside the existing status/digest metadata. This gives the pure UI-action resolver all action eligibility without previewing a row. The reader is the sole source for that projection, and existing queue rows remain content-free until a reviewer expands one.

Expanding content is read-only with respect to artifact status and review transitions. It calls the existing `api.preview(artifact_id)` exactly once per artifact ID + digest cache key and deliberately retains the current `artifact.previewed` journal trace produced by that endpoint; it adds no new trace format or persistence route. The content loader is owned by `reviewCenterController`: it tracks `{ idle | loading | loaded | error }` keyed by artifact ID + digest, ignores superseded expand responses through a per-row request sequence, caches only a successful preview for the current digest, and offers a row-local Retry after an error. Collapse does not clear a successful cache. If a preview response has a different digest, the controller discards that content, invalidates the row’s rationale key, and exposes the existing stale/retry recovery instead of mixing content and actions from different digests.

Choosing a valid action opens the existing confirmation dialog with the inline rationale populated; Cancel returns focus to the originating action and preserves the typed inline rationale. Inline draft state is owned by the Review Center view state, keyed by artifact ID + digest. It survives redraws, filters, cancel, and a stale-error dialog; it is transferred only after preview succeeds and is cleared only on a successful durable mutation or after a digest-refresh invalidates the key. It is never shared between rows.

## Implementation boundaries

- `renderArtifactDetail.js` owns dialog structure, tab removal, source-viewer placement, and status-appropriate action composition.
- A small pure Markdown-rendering module owns Markdown conversion plus the safe rendering policy; it receives content and returns display HTML only.
- `renderReviewCenter.js` owns the current article/card structure, an explicit six-cell desktop grid with cell labels, and the inline content/action widgets. It does not introduce native table markup because the responsive card presentation and current row semantics remain.
- `reviewCenterBindings.js` and `reviewCenterController.js` retain responsibility for opening/confirming actions, inline preview loading, request sequencing, and scoped inline-draft state. A narrow adapter transfers an inline comment to the existing `review-action` modal without changing mutation requests.
- The inline action resolver is a small pure UI module, backed solely by `review.available_actions`, Draft/Promote eligibility, and `feedback_allowed`.
- `modal.css`, `styles.css`, and `responsive.css` own bounded viewer and responsive layout presentation.
- Existing state transition and persistence modules are explicitly out of scope for modification.

## Accessibility and failure handling

- Preserve semantic table/card reading order, visible labels, 44px targets, keyboard tab order, and current dialog focus restoration.
- Use `<details>/<summary>` or an equivalent button with correct expanded state for each content disclosure.
- Ensure each inline rationale input has an artifact-specific accessible label and an always-visible hint referenced through `aria-describedby`; the hint explains that a rationale enables actions because disabled buttons are not focusable.
- Long viewer and long paths must wrap or scroll without horizontal page overflow at desktop, tablet, and mobile widths in both themes.
- Markdown uses `markdown-it` with raw HTML disabled. The renderer rejects `javascript:`, `data:`, and other unsafe link schemes; rendered external links open in the current browsing context unless existing dashboard policy supplies a safer target. It never forwards arbitrary attributes or raw HTML. Unit regressions cover escaped `<script>`/event attributes and rejected unsafe URLs.
- If Markdown conversion fails or input is unavailable, show the existing bounded text fallback and an accessible notice; never render unsanitized HTML. The same media-type rules and fallbacks apply to both the dialog viewer and Review Center’s expandable excerpt.
- Stale or network failures remain rendered and recovered through the current confirmation workflow.

## Out of scope

- Any new review status, transition, API route, journal schema, feedback store, or mutation behavior.
- Changing promotion, approval, rejection, feedback, or change-request authorization.
- Editing artifact contents, adding collaborative comments, or adding filters/search beyond the existing Review Center controls.
- Changing Queue, Feedback, or Decision history tab membership outside the requested layout refactor.

## Acceptance criteria

1. A draft artifact’s dialog shows rendered, scrollable Markdown and still exposes Promote, Request changes, Reject, and Feedback below the source.
2. A Needs review row exposes Approve, Request changes, Reject, and Feedback; a Draft row exposes Promote, Request changes, Reject, and Feedback; a Changes requested row exposes Approve, Retract request, Reject, and Feedback; none contains Open.
3. Every action is disabled before an inline rationale is entered, and opens the existing confirmation flow with that rationale after it is entered. Whitespace-only input remains invalid.
4. The request contract remains field-equivalent to the current supported flow: action, actor, trimmed comment, expected digest, expected status, expected version, and request ID semantics are unchanged. Existing promotion and feedback requests retain their distinct current payload shapes.
5. Feedback remains append-only and status-preserving; existing durable journal/evidence output remains unchanged.
6. Markdown expansion is keyboard-operable; loading, error, and retry states are announced; a long item scrolls within its viewer without page overflow; stale refresh never applies a rationale from the prior digest.
7. Markdown and path content stays readable, contained, and keyboard-accessible across supported desktop, tablet, and mobile viewports and dark/light themes. XSS, unsafe-link, non-Markdown, binary, and truncated-content fallbacks are unit-tested.
