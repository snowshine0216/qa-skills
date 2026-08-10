# Knowledge Dashboard inline review correction — approved design

**Date:** 2026-08-10
**Status:** User-approved
**Supersedes:** `docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-design.md` wherever the two conflict

## Goal

Correct the inline-review UI without changing governance behavior: Inventory content details and Review Center must expose the same state-eligible decision buttons, keep the update rationale beside the displayed artifact content, and submit through the existing promotion/review workflows without opening a second confirmation dialog.

The approved visual reference is `.superpowers/brainstorm/65356-1786335730/state-action-parity-v2.html`. It is design evidence, not production code.

## Binding correction

Only these review-surface controls are removed:

- **Record feedback / Feedback** from the Inventory artifact-detail review area and Review Center Queue action area.
- **Open** from Review Center Queue rows because the row itself exposes expandable content details.

Everything else stays unless this document explicitly changes its placement:

- Keep Promote, Approve, Request changes, Reject, and any other existing non-feedback governance action when the backend projection says it is eligible.
- Keep the Review Center Feedback tab, historical feedback records, Retrieval Lab feedback entry points, feedback APIs, append-only storage, and durable trace. Removing these is out of scope.
- Keep Lineage reference-opening controls. “Remove Open” applies only to the redundant Review Center Queue artifact-opening control.

## State-driven action contract

Inventory and Review Center must consume one shared pure action resolver. Each surface may adapt its artifact shape into the resolver, but neither renderer may maintain a separate action matrix.

| Displayed state | Buttons shown in both surfaces | Button workflow | Result after a successful click |
|---|---|---|---|
| Draft | Promote, Request changes, Reject | Promote uses the existing promotion endpoint; the other two use the existing review-transition endpoint. | Promote: Draft → Published. Request changes: Draft → Changes requested. Reject: Draft → Rejected. |
| Needs review | Approve, Request changes, Reject | All three use the existing review-transition endpoint. | Approve: Needs review → Needs process. Request changes: Needs review → Changes requested. Reject: Needs review → Rejected. |
| Changes requested | Approve, Retract request, Reject | All three use the existing review-transition endpoint. | Approve: Changes requested → Needs process. Retract request: Changes requested → Needs review. Reject: Changes requested → Rejected. |
| Needs process, Published, Processed, Rejected | No governance button unless the existing server projection adds a non-feedback action in the future. | None. | State is unchanged. |

The resolver rules are:

1. Trust the server-projected `available_actions` for review transitions; never infer approval, change-request, retraction, or rejection eligibility from display text.
2. Add Promote only for a current, governable Draft artifact that is eligible for the existing dedicated promotion workflow.
3. Remove `feedback` and `open` from the returned UI action list even if legacy view data contains them.
4. Preserve the existing deterministic button order: Promote or Approve, Request changes or Retract request as projected, then Reject.
5. Return no governance buttons for stale or non-governable artifacts when the authoritative projection contains no eligible action.

## Shared inline interaction

Both surfaces use the same interaction sequence:

1. Show the exact bounded artifact details.
2. Show one digest-bound **Update rationale** text box in the same page, row, or open artifact-detail dialog as those details.
3. Show the state-eligible buttons directly below or beside that text box.
4. Disable every decision button while the trimmed rationale is empty.
5. On click, submit immediately through the existing action-specific request builder and API client. Do not open `review-action` or any replacement confirmation modal.
6. While submitting, keep the content and rationale visible, disable duplicate submission, and expose a single inline status region.
7. On success, clear the successful digest’s rationale, refresh Inventory counts/rows and Review Center projections, and display the resulting state.
8. On validation, network, stale digest/status/version, promotion conflict, or idempotency conflict, keep the user on the same content-detail surface and render the error next to the rationale. Do not navigate or open another modal.

Inventory actions may become eligible only after the artifact-detail preview has loaded. Review Center actions remain disabled while content is collapsed, loading, or in error; they become eligible only when the row has a ready preview whose artifact ID and digest match the Queue projection. The action payload takes `expected_digest`, internal projected review status, and `expected_version` from that exact ready preview snapshot. Typing a rationale alone never makes an unpreviewed or mismatched row actionable. Preview collapse may retain a successful cached snapshot, but the UI must keep the exact content visible whenever its decision buttons are enabled.

The existing request contracts remain exact:

- Promote sends `actor`, trimmed `comment`, `expected_digest`, `expected_version`, and `request_id` to the existing promotion endpoint.
- Approve, Request changes, Retract request, and Reject send `action`, `actor`, trimmed `comment`, `expected_digest`, `expected_status`, `expected_version`, and `request_id` to the existing review endpoint.
- Request IDs retain the existing idempotency/conflict semantics.
- The server remains authoritative and revalidates action eligibility, digest, status, version, and non-empty comment.

### Request ID and retry semantics

- When the user first clicks an enabled action, freeze the action, trimmed rationale, expected digest/status/version, and a newly generated request ID as one immutable submission attempt.
- Disable all action controls for that artifact while the attempt is in flight.
- If the client receives no authoritative mutation result because of a transport interruption, timeout, or equivalent unknown outcome, preserve the displayed content and rationale and offer **Retry**. Retry must resend the identical frozen payload with the same request ID so the existing reservation/idempotency layer can reconcile a mutation that may already have committed.
- If the server authoritatively returns a stale digest/status/version error, promotion conflict, or request conflict, discard the frozen attempt, refresh the Queue projection and artifact preview, and generate a new request ID only after the refreshed snapshot is ready and the operator clicks again.
- After authoritative refresh, preserve the rationale only when artifact ID, digest, projected status, and version are all unchanged. Clear it when any binding field changes so a rationale cannot cross snapshots.
- A request conflict always receives a fresh request ID after refresh; it never retries the conflicting ID with a changed payload.

## Inventory content details

- Keep **Knowledge content** and **Lineage** tabs; do not restore the removed Review & feedback tab.
- Keep rendered Markdown and bounded non-Markdown fallbacks exactly as already designed.
- For a staging proposal, keep both **Candidate publication** and **Bounded source proposal JSON**, each with its relative local path.
- Render Update rationale and its eligible decision buttons inside the Knowledge content pane, directly after the content details.
- Remove the Inventory **Record feedback** button and feedback call-to-action copy from this pane.
- Do not open a second dialog when an action is clicked. The artifact detail dialog itself remains open while pending, on error, and until the successful refresh is rendered.

## Review Center Queue

- Keep the six-cell responsive layout: File name, Status, Knowledge content, Artifact path, Timestamp, and Action & rationale.
- Keep content expansion, rendered Markdown, proposal sections, relative paths, bounded scrolling, and digest-keyed preview state.
- Remove only the Queue **Open** and **Feedback** buttons.
- Keep Update rationale in the same expanded row as the content details. On small screens it may stack below the content, but it must remain in the same row/card and must not move to a modal or another page.
- Use the same action resolver and click workflow as Inventory so equivalent artifacts expose the same buttons and mutation behavior.
- Do not prefetch every row. Existing lazy preview and stale-digest protections remain, but action submission must use the digest/status/version bound to the currently displayed content.
- Keep Queue actions disabled while content is collapsed, loading, failed, or stale. After a ready matching preview is expanded, the exact content, rationale, and enabled actions remain visible together.

## Theme and visual treatment

- Reuse the dashboard’s existing theme tokens in both dark and light themes; do not hard-code orange or introduce a separate review palette.
- Promote and Approve use the existing positive tokens (`--green`, `--green-soft`).
- Request changes and Retract request use the existing warning tokens (`--amber`, `--amber-soft`).
- Reject uses the existing destructive tokens (`--red`, `--red-soft`).
- Neutral, disabled, hover, focus, and pending states reuse existing surface, line, focus, and opacity rules.
- Preserve 44px minimum targets, visible focus, sufficient contrast, and readable wrapping at desktop, tablet, and mobile widths.

## Data flow and boundaries

- `reviewCenterPresentation.js` owns the shared pure governance-action resolver and presentation-only ordering/filtering.
- `renderArtifactDetail.js` and `renderReviewCenter.js` adapt their artifact/row shapes into that resolver and render the same Update rationale/action component contract.
- `reviewCenterController.js` owns digest-keyed rationale, inline pending/error state, action-specific request construction, mutation submission, stale recovery, and coordinated refresh. It must no longer require `review-action` modal state for these actions.
- `reviewCenterBindings.js` routes both Inventory and Review Center decision clicks into that shared controller path.
- Existing server routes, `reviewTransitionService`, `draftPromotion`, reservation/idempotency behavior, journals, projections, and feedback storage are out of scope for behavioral changes.

## Required regression coverage

### Shared resolver and rendering tests

1. A Draft fixture resolves exactly `promote`, `request-changes`, `reject` in both Inventory and Review Center.
2. A Needs review fixture resolves exactly `approve`, `request-changes`, `reject` in both surfaces.
3. A Changes requested fixture retains its projected `approve`, `retract-change-request`, `reject` actions.
4. Feedback and Queue Open never render in these action areas, even if legacy input includes `feedback` or `open`.
5. The Review Center Feedback tab and historical feedback rows still render.
6. Each surface renders Update rationale in the same content container/card as the exact details.
7. No action click path renders or opens `review-action` or another confirmation dialog.
8. Review Center buttons remain disabled when the preview is collapsed, loading, failed, or digest-mismatched, even when rationale text exists; a ready matching preview plus non-whitespace rationale enables only the projected actions.

### Controller and request-contract tests

For both Inventory and Review Center entry points, cover all six required Draft/Needs review actions:

| Starting state | Click | Expected API client | Expected resulting state |
|---|---|---|---|
| Draft | Promote | `promoteArtifact` | Published |
| Draft | Request changes | `reviewArtifact` with `action: request-changes` | Changes requested |
| Draft | Reject | `reviewArtifact` with `action: reject` | Rejected |
| Needs review | Approve | `reviewArtifact` with `action: approve` | Needs process |
| Needs review | Request changes | `reviewArtifact` with `action: request-changes` | Changes requested |
| Needs review | Reject | `reviewArtifact` with `action: reject` | Rejected |

Each test must assert the full existing payload shape, trimmed rationale, fresh request ID, duplicate-submission lock, coordinated post-success refresh, and inline error behavior. Add focused regressions for whitespace, stale digest, stale status, stale version, promotion conflict, request conflict, retry, and preservation/clearing of digest-keyed rationale.

Also cover every preserved Changes requested action from both entry points:

| Starting state | Click | Expected API client | Expected resulting state |
|---|---|---|---|
| Changes requested | Approve | `reviewArtifact` with `action: approve` | Needs process |
| Changes requested | Retract request | `reviewArtifact` with `action: retract-change-request` | Needs review |
| Changes requested | Reject | `reviewArtifact` with `action: reject` | Rejected |

For all three, assert the complete review payload and inline/no-modal behavior in Inventory and Review Center. The Retract request test must additionally prove the durable event references the active change-request event ID.

Retry tests must distinguish unknown outcome from authoritative rejection: an unknown-outcome retry reuses the byte-equivalent payload and request ID; stale/status/version, promotion, and request-conflict recovery refreshes first and uses a new request ID. Assert rationale preservation only for an unchanged refreshed binding and rationale clearing whenever digest, status, or version changes.

### Server and durable-transition tests

- Preserve or extend integration coverage proving every table transition above produces the existing event type, `previous_status`, `resulting_status`, digest binding, actor, required comment, source path, and application state.
- Assert Promote still durably updates Draft frontmatter to Published and records `review.promoted`.
- Assert Approve records `review.approved` and moves to Needs process without modifying staging evidence or running an LLM.
- Assert Request changes records `review.change-requested`; Reject records `review.rejected` and preserves source evidence.
- Assert stale and conflicting requests return the existing typed errors and do not append a second event or partially mutate content.
- Assert feedback APIs/storage and historical reads remain unchanged even though the two review-surface feedback buttons are removed.

### Browser parity and theme tests

- In dark and light themes, capture Draft and Needs review examples in Inventory and Review Center at desktop and mobile widths.
- For each state, assert the button labels and enabled/disabled conditions are identical across the two surfaces.
- Enter a rationale and execute one promotion plus each review transition in representative fixtures; assert no second modal appears and the visible state refreshes correctly.
- Assert the textarea and rendered content are simultaneously visible in the same dialog/row before clicking.
- Assert Review Center actions cannot execute while content is collapsed, loading, failed, or stale, and become enabled only after the matching preview and rationale are visible.
- Inspect computed styles or stable visual evidence to prove action colors use theme tokens and do not regress to blanket orange styling.

## Acceptance criteria

1. Draft shows exactly Promote, Request changes, and Reject in both Inventory and Review Center.
2. Needs review shows exactly Approve, Request changes, and Reject in both surfaces.
3. Existing eligible non-feedback actions for other states remain intact; only the scoped Feedback/Record feedback and Queue Open controls are removed.
4. Update rationale stays on the same page/card/dialog as the content details and no decision opens a second modal.
5. Every click retains its existing backend workflow, exact request contract, durable event semantics, and state transition.
6. Cross-surface unit, controller, server, browser, stale/conflict, and theme regressions pass.

## Out of scope

- New statuses, transitions, APIs, persistence formats, journal events, or authorization rules.
- Deleting feedback data, removing Feedback history, or changing other feedback entry points.
- Changing retrieval eligibility or external consolidation behavior.
- Replacing the dashboard theme or changing unrelated buttons.
