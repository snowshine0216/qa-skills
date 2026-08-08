export const reviewCenterCriteria = Object.freeze([
  'A Draft row exposes Promote, Request changes, Reject, and Submit feedback.',
  'A Needs review row exposes Approve, Request changes, Reject, and Submit feedback.',
  'Every governance and feedback action opens a confirmation dialog and rejects an empty comment in both client and server layers.',
  'Promote changes the selected Markdown frontmatter to `status: published`, records one durable decision, and displays Published.',
  'Approve records one durable decision, displays Needs process, and leaves the staging file byte-identical.',
  'Request changes displays Changes requested and shows the required reason on the row, details, Feedback where applicable, Decision history, and Activity.',
  'Reject displays Rejected and shows the required reason in the same discoverable surfaces.',
  'Submitted artifact and retrieval feedback appears at the top of Review Center Feedback without a full-page reload.',
  'Review Center has Queue, Feedback, and Decision history tabs with the specified filters and local evidence paths.',
  'Inventory counts and filters support all seven visible statuses.',
  'Existing `status: published` and legacy `status: reviewed` knowledge display as Published rather than Processed.',
  'Retrieval returns exactly Published and Draft knowledge and excludes the other five statuses.',
  'The current-state index can be deleted and rebuilt deterministically from the valid journal.',
  'A stale-digest action writes nothing and requires review of the new digest.',
  'Repeating the same request is idempotent; reusing its ID with a different payload is a conflict.',
  'Every dashboard banner has an accessible Close control; dismissal changes no underlying state.',
  'The separately invoked workflow selects only Needs process entries, verifies exact staging digests, writes Published knowledge, and marks each source Processed only after durable success.',
  'External partial failure leaves the source Needs process and can be retried without duplicate content or events.',
  'Desktop, tablet, and mobile browser checks cover Review Center, all action dialogs, validation, success, error, stale, banner dismissal, and feedback discovery in dark and light themes.',
  'Focused unit/integration tests, dashboard browser tests, accessibility checks, `git diff --check`, and the repository quality gates pass before completion.',
  'Feedback submitted after Approve, Request changes, Reject, or Processed does not alter the accumulated status.',
  'A draft promotion event records the exact reviewed pre-write digest and resulting post-write digest, and interruption recovery reconciles failures before the file write, after the file write, and before/after the event append.',
  'Artifact feedback and selected-result retrieval feedback each reconcile one canonical feedback event and one stable journal reference after interruption at every persistence boundary.',
  'Concurrent conflicting transitions for one digest produce exactly one winning transition and one typed conflict with no second event.',
  'A new artifact digest drops the old current-state overlay, restores Draft or Needs review as appropriate, and retains the old event in history as stale.',
  'A truncated/corrupt journal and an unsupported/corrupt review-state index fail closed with explicit diagnostics; a valid journal rebuilds the projection byte-deterministically.',
  'The external workflow prevents concurrent processors, freezes deterministic inputs and proposed outputs, and resumes correctly after interruption before each output, after each output, and before/after completion-event append.',
  'Browser accessibility checks prove focus entry/trap/return for every action dialog, keyboard activation of each banner Close control, one live-region announcement for dynamic status/banner/feedback updates, and 44-by-44-pixel primary targets at 1440px, 1024px, and 390px widths.',
  'Concurrent Promote versus Request changes or Reject on one draft produces one durable reservation/winner; competing requests cannot append while the reservation is active, and crash recovery completes or safely blocks the reserved transition before new actions.',
  'A successful promotion is current while the repository digest equals its `resulting_digest` and becomes stale only after a later digest replaces that result.',
  'Human governance events require comments; machine Processed acknowledgements require complete run/output evidence and no human comment.',
  'Torn-tail repair preserves the full original and invalid suffix in quarantine, restores only the validated prefix, reconciles durable requests, and loses no valid review reason. Mid-log corruption remains blocked until a validated replacement is supplied and verified.',
])

const source = 'tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs'
const browser = (testTitle, assertion) => ({ source_file: source, test_title: testTitle, assertion })
const unit = (file, testTitle, assertion) => ({ source_file: file.startsWith('../../') ? file.slice(6) : `tools/knowledge-dashboard/test/${file}`, test_title: testTitle, assertion })

export const reviewCenterProofs = Object.freeze([
  browser('review center exposes every lifecycle status and all action paths', 'Draft filter renders Promote, Request changes, Reject, and Feedback controls.'),
  browser('review center exposes every lifecycle status and all action paths', 'Needs review filter renders Approve, Request changes, Reject, and Feedback controls.'),
  browser('blank comments are rejected and close restores the action trigger', 'The blank confirmation button is disabled and the dialog preserves keyboard focus.'),
  unit('draftPromotion.test.mjs', 'changes only the draft frontmatter status and records both byte digests', 'Promotion changes only frontmatter to published and records reviewed/resulting byte digests.'),
  [
    unit('reviewTransitionService.test.mjs', 'serializes concurrent identical requests to one append and a completed replay', 'Approve records one durable transition result.'),
    unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'preserves the Review Center immutable staging baseline after processing', 'The real processor preserves the retained upload-recovery staging bytes after completion.'),
  ],
  unit('reviewTransitionService.test.mjs', 'writes durable human-readable summaries for change requests and retractions', 'Change-request summaries preserve the required operator reason.'),
  unit('reviewDecisions.test.mjs', 'appends digest-bound approve, reject, and feedback without applying content', 'Rejected decisions retain their digest-bound human reason.'),
  browser('shows submitted feedback first without reloading Review Center', 'Submitting feedback updates the Feedback tab in-place and places the submitted comment first.'),
  [
    unit('reviewCenterReader.test.mjs', 'filters each view by source actor text and event time while preserving newest queue order', 'The reader applies source, actor, text/query, action, and time semantics across all three views.'),
    unit('governanceRoutes.test.mjs', 'forwards Feedback-only author/type/query filters and Decision-only actor/action filters', 'The HTTP routes preserve the distinct Feedback and Decision-history filter schemas.'),
  ],
  [
    unit('inventoryStatusPresentation.test.mjs', 'declares the complete ordered status catalog', 'The shared browser presentation catalog defines the seven exact Inventory statuses.'),
    unit('projectedInventory.test.mjs', 'applies matching projected status and recomputes retrieval eligibility', 'Exact-digest projection updates Inventory status, reason, evidence, and retrieval eligibility together.'),
  ],
  [
    unit('knowledgeInventory.test.mjs', 'counts all seven visible statuses and never exposes Reviewed', 'Inventory normalizes legacy Reviewed knowledge to Published while retaining all seven visible statuses.'),
    unit('projectedInventory.test.mjs', 'does not overlay an old digest', 'A stale review digest cannot replace the current Inventory presentation.'),
  ],
  [
    unit('retrievalLab.test.mjs', 'derives retrieval eligibility from final Draft and Published status', 'Retrieval derives eligibility from the same final projected Inventory status.'),
    unit('retrievalLab.test.mjs', 'retrieves Draft and Published while excluding every other visible status', 'Retrieval excludes every non-Draft/non-Published projected status even when it scores better.'),
  ],
  unit('reviewStateProjection.test.mjs', 'writes deterministic projection bytes', 'A valid journal rebuild serializes byte-deterministically.'),
  [
    browser('keeps a real stale draft action dialog open for correction', 'A real prior digest leaves the dialog open and shows the stale diagnostic.'),
    unit('reviewCenterController.test.mjs', 'refreshes a typed stale dialog to a new digest and request before another decision', 'Refresh clears the prior comment and creates a new digest-bound request identity.'),
  ],
  unit('reviewReservationStore.test.mjs', 'deduplicates an identical request and rejects a different payload', 'Same payload replays while changed payload returns a conflict.'),
  [
    browser('submits Promote and dismisses the durable success banner', 'Dismiss message removes only the visible success notice.'),
    unit('appStartup.test.mjs', 'keeps inventory usable when Review Center startup is degraded', 'The degraded Review Center banner has a working Close control while Inventory remains available.'),
  ],
  unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'publishes only frozen Needs process sources, then appends one completion event', 'Processor selects frozen Needs process records and only acknowledges completion after output evidence.'),
  unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'resume verifies matching outputs and never duplicates completion events after interruption', 'Partial external processing resumes without duplicate output or completion events.'),
  [
    browser('production-length layout stays collision-free across responsive themes', 'Production-length filename, ID, path, evidence, time, actions, and dialog heading remain contained and disjoint at 1440px, 1024px, and 390px in both themes.'),
    { artifact: 'contact-sheets/review-center-desktop-dark.png', assertion: 'The 1440px dark Review Center capture includes queue, dialog, validation, success, stale, and feedback states.' },
  ],
  [
    { artifact: 'results.json', assertion: 'Per-test result records report every browser flow status and no failed result.' },
    unit('verificationReceipt.test.mjs', 'binds every required evidence artifact and command result to the reviewed commit', 'A content-addressed receipt binds command, counts, timestamp, the exact evidence manifest, and reviewed commit.'),
  ],
  unit('reviewTransitionService.test.mjs', 'keeps feedback status-neutral while emitting one canonical human event and projecting once', 'Feedback is status-neutral after terminal governance actions.'),
  [
    unit('draftPromotion.test.mjs', 'recovers exactly once after before-write interruption', 'Promotion recovery resumes exactly once after interruption before the file write.'),
    unit('draftPromotion.test.mjs', 'recovers exactly once after after-write-before-event interruption', 'Promotion recovery resumes exactly once after the file write and before the event append.'),
    unit('draftPromotion.test.mjs', 'recovers exactly once after after-event-before-complete interruption', 'Promotion recovery resumes exactly once after the event append and before completion.'),
    unit('draftPromotion.test.mjs', 'recovers exactly once after after-projection-before-complete interruption', 'Promotion recovery resumes exactly once after projection and before completion.'),
  ],
  [
    unit('feedbackStore.test.mjs', 'retries after feedback persistence with one feedback and one stable Activity event', 'Artifact feedback retries to one canonical feedback event and one stable Activity entry.'),
    unit('syncFeedback.test.mjs', 'preserves arbitrary retrieval query and result context in append-only feedback', 'Selected-result retrieval feedback retains canonical append-only context.'),
  ],
  unit('reviewTransitionService.test.mjs', 'lets one same-version terminal action win and returns a typed stale conflict to the other', 'Concurrent terminal transitions yield exactly one winner and one typed conflict.'),
  unit('reviewStateProjection.test.mjs', 'reduces transitions only and ignores stale digests', 'A changed artifact digest removes the old current overlay while stale history remains.'),
  [
    unit('reviewJournalRepair.test.mjs', 'fails closed for a malformed committed record', 'Malformed committed rows fail closed with explicit diagnostics.'),
    unit('reviewJournalRepair.test.mjs', 'rejects an invalid replacement before changing the live corrupted journal', 'An invalid replacement cannot modify the live corrupted journal bytes.'),
  ],
  [
    unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'lock blocks a concurrent global processor', 'The processor lock prevents concurrent processing and resumes from persisted deterministic inputs.'),
    unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'binds CLI manifests to the validated authoritative journal digest', 'The CLI rejects a stale projection and freezes the validated journal digest into the manifest.'),
    unit('../../skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs', 'fsyncs the output directory before completion evidence', 'Published output and its directory are durable before completion evidence is appended.'),
  ],
  [
    unit('a11yValidation.test.mjs', 'rejects overlap and overflow geometry evidence', 'The accessibility report validator rejects any row overflow or heading and Close collision.'),
    unit('a11yValidation.test.mjs', 'requires one collision-free geometry result for every viewport and theme', 'All six viewport and theme geometry identities are required exactly once.'),
    { artifact: 'a11y.json', assertion: 'A11y report contains focus, live-region, target-size, row containment, and dialog collision evidence at 1440px, 1024px, and 390px.' },
  ],
  [
    unit('draftPromotion.test.mjs', 'serializes same-request callers through a deterministic write barrier', 'Promotion callers serialize through one deterministic write barrier.'),
    unit('reviewReservationStore.test.mjs', 'serializes an active duplicate request and conflicts a different payload after the held transaction', 'The active reservation blocks a competing request with a typed conflict.'),
  ],
  unit('draftPromotion.test.mjs', 'changes only the draft frontmatter status and records both byte digests', 'The completed promotion exposes a resulting digest used to decide whether it remains current.'),
  unit('reviewEventSchema.test.mjs', 'distinguishes machine processing completion from human comments', 'Human transitions require reasons while machine completion requires evidence.'),
  [
    unit('reviewJournalRepair.test.mjs', 'quarantines a torn JSONL suffix and restores committed rows', 'Torn-tail recovery preserves the original and invalid suffix while restoring committed records.'),
    unit('reviewJournalRepair.test.mjs', 'accepts only a separately validated replacement for committed corruption', 'Committed corruption is replaced only by a separately validated journal.'),
    unit('reviewJournalRepair.test.mjs', 'reconciles durable effects, rebuilds projection, appends recovery, and writes a durable report', 'Repair reconciles reservations and feedback, rebuilds projection, records recovery, and writes its report.'),
    unit('cmdRepairReviewJournal.test.mjs', 'derives one deterministic recovery event ID from the repair and validated journal', 'Recovery event identity is stable across retries at the append boundary.'),
  ],
])

export const reviewCenterAcceptanceEvidence = Object.freeze(reviewCenterCriteria.map((criterion, index) => Object.freeze({
  id: index + 1,
  criterion,
  proof: reviewCenterProofs[index],
})))
