# Knowledge Inventory Review Center Design

**Date:** 2026-08-07  
**Status:** User-approved design  
**Target:** `tools/knowledge-dashboard`, `skills/strategy-knowledge`, and the separately invoked knowledge-consolidation workflow

## Goal

Make knowledge review visible, explicit, durable, and recoverable without integrating an LLM into the dashboard.

The dashboard must:

1. let an operator promote local drafts and review synced staging artifacts;
2. require a comment and confirmation for every governance decision and feedback submission;
3. display the resulting status immediately and preserve every reason;
4. consolidate feedback and human decisions in a dedicated Review Center;
5. expose the authoritative local persistence paths;
6. keep synced staging evidence immutable;
7. hand approved synced artifacts to a separately invoked IDE/LLM workflow; and
8. distinguish Published knowledge from Processed staging evidence.

## Confirmed product language

The UI supports these seven visible statuses. It does not display a Reviewed status.

| Status | Meaning | Searchable in Retrieval Lab | Dashboard actionability |
|---|---|---:|---|
| `Draft` | Authored knowledge that has not been promoted | Yes | Promote, Request changes, Reject, Submit feedback |
| `Needs review` | Synced staging evidence awaiting a human decision | No | Approve, Request changes, Reject, Submit feedback |
| `Needs process` | Synced evidence approved for separate LLM consolidation | No | Read-only in dashboard except Submit feedback |
| `Changes requested` | A required correction was recorded for the current digest | No | Show reason; Submit feedback; a new digest returns to its source lane |
| `Published` | Approved live knowledge | Yes | Submit feedback |
| `Processed` | A staging proposal was successfully consolidated by the external workflow | No | Read-only lineage plus Submit feedback |
| `Rejected` | The current digest was rejected with a required reason | No | Show reason; Submit feedback |

Existing knowledge files with `status: published` render as Published rather than Processed. Existing live knowledge with legacy `status: reviewed` also renders as Published; Reviewed remains an accepted legacy input value, not a visible UI status. A newly promoted draft is normalized to `status: published` in frontmatter.

Retrieval eligibility is exactly Published plus Draft. No other status is searchable.

## Lifecycle

### Authored draft lane

~~~text
Draft --Promote with required comment--> Published
   \--Request changes with required comment--> Changes requested
   \--Reject with required comment-----------> Rejected
~~~

Promote is a dashboard-owned publication action. It atomically changes the selected Markdown file's frontmatter from `draft` to `published`, records the decision, refreshes inventory counts, and makes the visible status Published. Draft is already searchable, so the transition changes governance state and presentation rather than first-time retrieval admission.

### Synced evidence lane

~~~text
Needs review --Approve with required comment--> Needs process
           \--Request changes with comment---> Changes requested
           \--Reject with required comment---> Rejected

Needs process --separately invoked IDE/LLM consolidation--> Processed
                                                       \--> Published knowledge output(s)
~~~

Approve does not run an LLM, publish knowledge, or modify the synced staging JSON. It records that the exact staging digest is eligible for the separate consolidation workflow.

The external workflow reads Needs process entries, resolves their immutable `knowledge/staging/<digest>.json` inputs, consolidates them into coherent knowledge articles, writes or updates Published knowledge, and only then records the source staging proposal as Processed.

### New digest behavior

Review state is bound to an exact artifact digest. If source content changes:

- the old decision and comment remain in Decision history;
- the old decision no longer controls the new digest;
- a new local draft returns to Draft;
- a new synced proposal returns to Needs review; and
- the operator must review the new content before another transition.

## UI architecture

### Navigation

Add **Review Center** as a first-class destination. Keep **Activity** as the complete machine-and-human audit stream.

The destinations become:

~~~text
Inventory · Sync · Evaluations · Golden Plans · Retrieval lab · Glossary · Review Center · Activity
~~~

Review Center carries an attention badge derived from Needs review, Needs process, and Changes requested. Drafts remain available in its Queue but do not inflate the attention badge merely by existing.

### Inventory

Inventory remains the complete artifact list and entry point for artifact details. It must:

- display Draft, Needs review, Needs process, Changes requested, Published, Processed, and Rejected;
- offer all seven values in the Status filter;
- show counts for all seven statuses;
- render `published` and legacy `reviewed` frontmatter as Published;
- show the latest required reason inline for Changes requested and Rejected, with the full reason in details;
- keep exact source path and digest discoverable; and
- open the same focused artifact detail dialog used by Review Center.

### Review Center

Review Center contains three tabs.

#### Queue

The Queue is the operational workbench. Each row shows:

- artifact title and stable ID;
- source and category;
- current projected status;
- latest relevant comment or reason;
- updated time and actor;
- exact source or staging path; and
- the available primary action (`Review` or read-only `Open`).

Queue filters cover all seven statuses, artifact type, source, actor, and free-text search. The default ordering puts Needs review and Changes requested first, then Needs process, then Draft, with newest content first inside each group.

#### Feedback

Feedback consolidates artifact feedback and Retrieval Lab feedback. It is newest-first and filterable by:

- artifact ID/title;
- source;
- current status;
- author;
- feedback type; and
- time/query text.

Each entry shows the required comment, actor, timestamp, bound digest, status at submission time, current stale/current relationship, and local evidence path. A newly submitted feedback entry must be visible at the top without a full-page reload.

#### Decision history

Decision history contains human governance actions only: Promote, Approve, Request changes, and Reject. It deliberately excludes sync phase, evaluation noise, and machine processing acknowledgements.

Every entry shows the before/after status, required comment, actor, timestamp, exact digest, current/stale state, evidence references, and local persistence path.

External Processed acknowledgements remain discoverable from the Processed queue row, artifact lineage, and Activity. They name the processing run and published outputs but are not presented as human decisions and do not invent a human comment.

### Activity

Activity remains the complete chronological journal of sync, preview, review, feedback, evaluation, glossary, external processing, and retraction events. It is not the primary feedback-discovery experience.

Activity and Review Center read the same canonical events. Review Center applies human-workflow projections and filters; it does not create a competing event store.

## Action dialogs

Every Promote, Approve, Request changes, Reject, and Submit feedback action opens a keyboard-trapped confirmation dialog. The mandatory-comment rule applies to governance and feedback actions, not to navigation, Cancel, Close, Retry, or other utility controls.

Each dialog shows:

- action-specific title and confirmation verb;
- artifact title, stable ID, source, and digest;
- current status and resulting status;
- a concise impact statement;
- required comment field;
- inline validation;
- Cancel; and
- the action-specific confirm button.

The confirm button remains disabled until the trimmed comment is non-empty. Server validation independently enforces the same rule.

Action-specific impact copy:

| Action | Result | Required message |
|---|---|---|
| Promote draft | Published | The Markdown frontmatter will become `status: published`; the article remains searchable |
| Approve synced artifact | Needs process | No LLM runs and no knowledge is published; immutable staging evidence remains unchanged |
| Request changes | Changes requested | The reason will be pinned to this digest and visible in Review Center |
| Reject | Rejected | The reason remains visible; source evidence is preserved; retrieval excludes the artifact |
| Submit feedback | Status unchanged | The note is appended and linked from Feedback; it does not make a governance decision |

On success, the dialog closes, inventory rows and counts update immediately, and a dismissible success banner links to the saved Review Center record.

## Banner behavior

Every success, warning, degraded-data, and error banner has a keyboard-accessible Close button with an explicit accessible name.

Closing a banner changes presentation only. It never removes or changes a job, error, feedback event, decision, or audit record.

- A later distinct event may show a new banner.
- Completed success banners do not reappear after reload.
- Still-active operational errors may reappear after reload because their underlying condition remains active.
- Retry remains an adjacent explicit action where retry is supported.

## Persistence model

### Existing authoritative files

The canonical dashboard state root remains:

~~~text
<main-root>/output/knowledge-dashboard/
~~~

Human feedback content has its canonical append-only record at:

~~~text
<state-root>/feedback/feedback-events.jsonl
<state-root>/feedback/requests/<request-id>.json
~~~

The complete hash-chained activity/review journal remains at:

~~~text
<state-root>/journal/events.jsonl
~~~

The two logs have non-overlapping authority:

- `feedback-events.jsonl` is authoritative for artifact and retrieval feedback content;
- `journal/events.jsonl` is authoritative for review transitions and the global event order; and
- each feedback submission creates a stable journal activity event that references its canonical feedback event rather than becoming a second independently editable feedback record.

Feedback uses the existing durable request-claim/outbox pattern. A request claim is written first, then the canonical feedback event, then its stable journal reference. Retry reconciles whichever effect is missing. The status projector consumes review-transition events only and ignores feedback events for status changes.

### Current review-state projection

Add a rebuildable materialized projection:

~~~text
<state-root>/review-state/current.json
~~~

It is keyed by artifact ID and exact digest and contains only values derivable from hash-validated events plus current repository metadata. It is a query/index artifact, not a second source of truth. If absent or corrupt, the system rebuilds it deterministically from the journal.

Each current review-state entry includes at least:

~~~json
{
  "artifact_id": "proposal:...",
  "artifact_digest": "sha256:...",
  "source_path": "knowledge/staging/<digest>.json",
  "base_status": "needs-review",
  "projected_status": "needs-process",
  "latest_event_id": "review:...",
  "latest_action": "approve",
  "comment": "Coverage and lineage are complete.",
  "actor": "local-operator",
  "updated_at": "..."
}
~~~

The exact schema is versioned. Consumers reject unsupported versions rather than guessing.

### Event contracts

Every human governance transition records:

- stable request/event ID;
- action;
- artifact ID;
- exact artifact digest;
- source path;
- previous status;
- resulting status;
- required trimmed comment;
- actor;
- timestamp;
- application/processing state;
- evidence references;
- previous event hash; and
- event hash.

Writes are durable, idempotent, and conflict-detecting. Reusing a request ID with a different payload is an error.

A machine `processing.completed` transition does not require or synthesize a human comment. It requires processing run/attempt ID, exact input artifact ID and digest, resulting Processed status, complete published-output paths and digests, input-to-output attribution, actor `knowledge-processor`, timestamp, evidence references, previous event hash, and event hash.

Feedback uses discriminated schemas:

- `artifact.feedback` requires artifact ID, exact digest, source path, current visible status, required comment, actor, and timestamp; and
- `retrieval.feedback` requires the selected result's artifact ID and exact digest plus query, result position/ID, required comment, actor, and timestamp.

Retrieval feedback is always attached to a selected result; query-only feedback is not part of this design. Both dialog variants explain that the artifact status is unchanged.

### Compare-and-append concurrency

Every ordinary transition request carries the expected artifact digest, expected projected status, and expected latest transition event/version. The server serializes journal appends, recomputes current state inside the append lock, and appends only when all expected values still match and the requested transition remains valid.

Two different request IDs cannot approve and reject the same current version. One transition wins; the other receives a typed stale/conflict response, writes no transition, refreshes the artifact, and requires a new operator decision.

Promote uses the reservation protocol below because its authoritative file write changes the digest before its journal event can be reconciled.

### Draft promotion transaction

Draft promotion spans a repository file write and append-only dashboard state, so it requires a crash-recoverable request record:

1. acquire the per-artifact transition lock;
2. reconcile any prior unfinished reservation for the artifact before accepting another transition;
3. validate the draft path, digest, status, latest transition version, and required comment;
4. durably claim the idempotent request as the artifact's active reserved transition;
5. atomically compare-and-replace only the frontmatter status with `published` while preserving all other bytes semantically;
6. append/reconcile the reserved promotion event with both the reviewed and resulting digests, accepting the resulting digest only when it matches the active reservation's recorded file effect;
7. finalize the durable reservation, rebuild/update the current-state projection, and release the lock.

A retry resumes the same claimed operation. It must not publish twice, duplicate an event, or lose the comment. If content changed before the write, the operation stops as stale and requires a fresh review.

The reviewed digest is SHA-256 over the exact pre-write file bytes and is the value used for stale checks and for identifying what the operator reviewed. The resulting digest is SHA-256 over the exact post-write file bytes and proves the published result. No newline, Unicode, or frontmatter canonicalization occurs before hashing. The event stores `reviewed_digest` and `resulting_digest`; history displays both. Current status for the resulting file comes from its Published frontmatter, while the event remains attached to the reviewed version and links to the resulting version.

Competing Promote, Request changes, and Reject requests for the same artifact serialize on the same per-artifact lock. Once a promotion reservation exists, competing transitions receive an in-progress/conflict response until promotion completes or recovery reconciles it. A crashed process does not release the logical reservation merely because its OS lock disappeared.

Promotion history is current while the repository file digest equals the event's `resulting_digest`. It becomes stale only when a later file version replaces that resulting digest. The reviewed pre-write digest is displayed as the reviewed source, not treated as evidence that the successfully promoted event is immediately stale.

### Synced decisions

Approve, Request changes, and Reject never rewrite `knowledge/staging/*.json`. They append a digest-bound decision and update the rebuildable review-state projection.

The staging path and digest remain directly available to the external workflow. This preserves the source proposal as immutable evidence.

## Separately invoked IDE/LLM workflow

The dashboard does not invoke or embed an LLM.

A separate CLI/workflow is invoked from the IDE or another operator-controlled surface. Version 1 allows one global processor at a time and uses a durable operation manifest beneath `<state-root>/processing-runs/<run-id>/`. Its contract is:

1. acquire the global processing lock before selecting work;
2. validate the journal and rebuild/read `review-state/current.json`;
3. freeze a deterministic, artifact-ID-sorted snapshot of every exact `(artifact_id, digest, staging_path)` entry whose projected status is Needs process;
4. derive the stable logical batch key from the versioned workflow ID plus the sorted input tuples and review-index digest, while each invocation retains a unique run/attempt ID;
5. durably write the claimed input manifest before invoking the LLM;
6. resolve and verify every immutable staging file/digest;
7. ask the LLM to consolidate compatible approved proposals into organized knowledge articles without writing authoritative knowledge yet;
8. validate and durably freeze a proposed-output manifest containing target path, expected prior digest or explicit create-only state, proposed content digest, and input attribution before the first authoritative write;
9. atomically create or compare-and-replace each `knowledge/**/*.md` output with `status: published`, refusing any unexpected target change;
10. record each completed output and its resulting digest in the operation journal;
11. after all outputs are durable, append one stable processing-completed event per consumed staging digest with the run ID and output references; and
12. project each successfully consumed proposal as Processed and release the lock.

Processed describes the staging proposal, not the new knowledge article. The resulting knowledge article appears separately as Published and is searchable.

New Needs process entries that arrive after the input snapshot are left for a later run. A second processor cannot start while the lock is held. If the owner dies, stale-lock recovery uses the durable manifest and operation journal rather than selecting a new batch.

If any output or completion write fails, the affected staging proposal stays Needs process. Resume verifies completed output digests, continues from the first missing effect, and refuses to overwrite an output whose current digest differs from the manifest's expected/resulting digest. Stable event IDs prevent duplicate completion events.

## Status derivation

Status calculation is pure and explicit:

1. normalize repository frontmatter/source metadata;
2. map `published` and legacy `reviewed` live knowledge to Published;
3. map `draft` live knowledge to Draft;
4. map staged/candidate synced proposals to Needs review;
5. reduce valid transition events for the exact current digest in hash-chain order;
6. apply only status-transition events—Approve, Request changes, Reject, and Processed acknowledgement—to the accumulated status while feedback and preview/activity events preserve it; and
7. derive retrieval eligibility from the final visible status: Published or Draft only.

Old-digest events never overlay a new digest.

## Error handling

### Required comment

Client and server both reject empty or whitespace-only comments. No request is claimed and no event is written.

### Stale digest

The action fails closed. The dialog remains open, explains that content changed, and offers Refresh. The operator must inspect and act on the new digest.

### Persistence failure

The UI does not show optimistic success. Status stays unchanged until durable reconciliation succeeds. The error banner shows Retry and the exact state root without leaking content or secrets.

### Draft promotion interruption

The durable request record allows reconciliation of the file write and event append. Startup/retry determines whether the frontmatter write occurred and completes exactly the missing effect.

### Review-state index failure

The UI reports degraded review-state data, continues to show repository inventory where safe, and offers a rebuild/retry. The journal remains authoritative.

### External processing failure

No source proposal becomes Processed until all published outputs and the completion event are durable. Partial work is reported with exact input/output evidence, and retry is idempotent.

### Torn or corrupt event log

Readers fail closed on an invalid/truncated JSONL record or hash-chain break, identify the first invalid byte/record boundary, and do not project later events. The dashboard never silently truncates or skips audit history.

An explicit repair command classifies corruption before changing anything:

- **Torn tail only:** when every complete record through the last newline validates and only an incomplete/unparseable suffix remains, copy the original log and exact invalid suffix to a timestamped quarantine directory, fsync both, atomically replace the live log with the validated prefix, validate it again, then replay durable request/reservation/outbox records to reconcile any missing review or feedback effects.
- **Mid-log corruption or a hash break followed by later bytes:** do not truncate or auto-skip. Quarantine a full copy, leave the dashboard review projection blocked, and require replacement from a separately validated backup/evidence source that preserves the trusted prefix and produces a valid full chain. After replacement, validate the full chain and replay durable request/outbox records.
- **Unsupported projection only:** discard and rebuild `review-state/current.json`; never modify the journal.

Repair emits its own append-only recovery record after the repaired/replaced chain validates. Quarantine artifacts are retained for audit. No valid decision or reason may be removed without remaining byte-for-byte available in quarantine and accounted for in the repair report.

## Accessibility and responsive behavior

- Review Center tabs use correct tab semantics and keyboard navigation.
- Dialog focus is trapped, Escape behaves like Cancel before submission, and focus returns to the invoking control.
- Required-comment errors are programmatically associated with the textarea.
- Status is never communicated by color alone.
- Banner Close controls have explicit accessible names and visible focus.
- Dynamic status changes, newly inserted feedback, and success/error banners use appropriate polite or assertive live regions without announcing the same event twice.
- Desktop uses a table-like queue; mobile uses stacked artifact cards without hiding status, comment, reason, or action.
- Verification covers 1440px desktop, 1024px tablet, and 390px mobile widths. All primary touch targets are at least 44 by 44 CSS pixels.

## Alternatives considered

### Expand Activity only

This would minimize navigation changes but would continue mixing human work with sync/evaluation noise. It does not provide a clear queue. Rejected.

### Inventory side drawer

This would keep context near the artifact list but is cramped on smaller screens and poorly suited to long feedback and decision histories. Rejected.

### Dedicated Review Center

Selected. It separates actionable governance from the full technical audit while reusing the same canonical events and artifact-detail dialog.

## Non-goals

- Running an LLM from the dashboard.
- Automatically processing a synced artifact immediately after approval.
- Making Needs review, Needs process, Changes requested, Rejected, or Processed artifacts searchable.
- Mutating immutable synced staging JSON during review.
- Deleting rejected evidence or old-digest decisions.
- Replacing the complete Activity journal.
- Bulk approve, bulk reject, or accept-all behavior.

## Acceptance criteria

1. A Draft row exposes Promote, Request changes, Reject, and Submit feedback.
2. A Needs review row exposes Approve, Request changes, Reject, and Submit feedback.
3. Every governance and feedback action opens a confirmation dialog and rejects an empty comment in both client and server layers.
4. Promote changes the selected Markdown frontmatter to `status: published`, records one durable decision, and displays Published.
5. Approve records one durable decision, displays Needs process, and leaves the staging file byte-identical.
6. Request changes displays Changes requested and shows the required reason on the row, details, Feedback where applicable, Decision history, and Activity.
7. Reject displays Rejected and shows the required reason in the same discoverable surfaces.
8. Submitted artifact and retrieval feedback appears at the top of Review Center Feedback without a full-page reload.
9. Review Center has Queue, Feedback, and Decision history tabs with the specified filters and local evidence paths.
10. Inventory counts and filters support all seven visible statuses.
11. Existing `status: published` and legacy `status: reviewed` knowledge display as Published rather than Processed.
12. Retrieval returns exactly Published and Draft knowledge and excludes the other five statuses.
13. The current-state index can be deleted and rebuilt deterministically from the valid journal.
14. A stale-digest action writes nothing and requires review of the new digest.
15. Repeating the same request is idempotent; reusing its ID with a different payload is a conflict.
16. Every dashboard banner has an accessible Close control; dismissal changes no underlying state.
17. The separately invoked workflow selects only Needs process entries, verifies exact staging digests, writes Published knowledge, and marks each source Processed only after durable success.
18. External partial failure leaves the source Needs process and can be retried without duplicate content or events.
19. Desktop, tablet, and mobile browser checks cover Review Center, all action dialogs, validation, success, error, stale, banner dismissal, and feedback discovery in dark and light themes.
20. Focused unit/integration tests, dashboard browser tests, accessibility checks, `git diff --check`, and the repository quality gates pass before completion.
21. Feedback submitted after Approve, Request changes, Reject, or Processed does not alter the accumulated status.
22. A draft promotion event records the exact reviewed pre-write digest and resulting post-write digest, and interruption recovery reconciles failures before the file write, after the file write, and before/after the event append.
23. Artifact feedback and selected-result retrieval feedback each reconcile one canonical feedback event and one stable journal reference after interruption at every persistence boundary.
24. Concurrent conflicting transitions for one digest produce exactly one winning transition and one typed conflict with no second event.
25. A new artifact digest drops the old current-state overlay, restores Draft or Needs review as appropriate, and retains the old event in history as stale.
26. A truncated/corrupt journal and an unsupported/corrupt review-state index fail closed with explicit diagnostics; a valid journal rebuilds the projection byte-deterministically.
27. The external workflow prevents concurrent processors, freezes deterministic inputs and proposed outputs, and resumes correctly after interruption before each output, after each output, and before/after completion-event append.
28. Browser accessibility checks prove focus entry/trap/return for every action dialog, keyboard activation of each banner Close control, one live-region announcement for dynamic status/banner/feedback updates, and 44-by-44-pixel primary targets at 1440px, 1024px, and 390px widths.
29. Concurrent Promote versus Request changes or Reject on one draft produces one durable reservation/winner; competing requests cannot append while the reservation is active, and crash recovery completes or safely blocks the reserved transition before new actions.
30. A successful promotion is current while the repository digest equals its `resulting_digest` and becomes stale only after a later digest replaces that result.
31. Human governance events require comments; machine Processed acknowledgements require complete run/output evidence and no human comment.
32. Torn-tail repair preserves the full original and invalid suffix in quarantine, restores only the validated prefix, reconciles durable requests, and loses no valid review reason. Mid-log corruption remains blocked until a validated replacement is supplied and verified.
