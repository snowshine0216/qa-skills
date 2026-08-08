# Final review fix report: Knowledge Inventory Review Center

## Outcome

All 3 Critical, 7 Important, and 4 Minor findings from `final-whole-branch-review.md`, plus every finding from the subsequent independent durability audits, are addressed in this fix wave. The final independent pass returned no findings. Focused unit/integration, headed browser, accessibility, evidence-integrity, and diff checks pass. The final commit containing this report is identified in the handoff message and repository history.

## Root causes

The findings reduced to six shared causes:

1. New historical fields were imposed on already-emitted schema-v1 events instead of introducing a compatible schema-v2 boundary.
2. Request claims recorded intent but not enough recoverable progress to reconcile crashes between claim, effect, journal, projection, and completion boundaries.
3. Prepared processor work lacked durable batch ownership and authoritative journal/current-state revalidation.
4. Review Center history derived event-time context from mutable current inventory instead of persisting immutable context.
5. Client requests, dialogs, and focus did not have explicit ownership across redraws, navigation, and stale refreshes.
6. Evidence gates counted artifacts without proving exact identities, freshness, accessibility completeness, or content-addressed command results.

## Finding dispositions

### Critical

- **C1 - Fixed.** New events default to schema v2 while schema v1 retains its original compatibility contract. A production-format v1 fixture proves read, deterministic projection rebuild, append, and byte-prefix preservation. Stable event replay now also compares query/result/feedback context. See `reviewEventSchema.mjs`, `journeyJournal.mjs`, `reviewDecisionService.mjs`, and `test/fixtures/review-center/journal-v1-production.jsonl`.
- **C2 - Fixed.** Review requests use durable atomic reservations with explicit `reserved`, `effect-applied`, `completed`, and `failed` states. Preconditions run before new claims, transition IDs derive from request IDs, retries reconcile journal/projection boundaries, and promotion records pre/post digests with durable file and directory fsync. Crash coverage includes claim, file write, append, projection, and completion boundaries. See `reviewReservationStore.mjs`, `reviewTransitionService.mjs`, `draftPromotion.mjs`, and `durableAtomic.mjs`.
- **C3 - Fixed.** Processor prepare durably reserves the logical batch; competing run IDs conflict. Apply revalidates the authoritative journal digest, exact Needs-process inputs, staging bytes, and expected prior output state before compare-and-write publication. Completion IDs are stable, output directory durability precedes completion evidence, and successful completion refreshes `review-state/current.json` to Processed before the batch reservation completes. See `processingWorkflow.mjs`, `processingManifest.mjs`, `processingJournal.mjs`, and `cmd-process-approved.mjs`.

### Important

- **I1 - Fixed.** Non-system Draft and Published knowledge are retrieval eligible; the other five visible statuses remain excluded. Positive and negative retrieval tests cover the full rule.
- **I2 - Fixed.** Draft rows expose Promote, Request changes, Reject, Feedback, and Open. Lifecycle/server tests cover Draft change requests and rejection, and the browser acceptance assertion now names all four governance/feedback actions.
- **I3 - Fixed.** Promotion applicability uses `resulting_digest`; `reviewed_digest` remains the immutable reviewed input. Reader/projection tests prove the new publication is current until a later digest replaces it.
- **I4 - Fixed.** Queue, Feedback, and Decision history implement distinct source/actor/text/author/type/action/query/time filters, stable newest-within-priority ordering, and immutable before/after status, path, submission status, digests, query, result, and feedback type. Route tests prove the per-view schemas.
- **I5 - Fixed.** `repair-review-journal` supports torn-tail recovery and separately validated committed-corruption replacement, reconciles reservations and feedback claims, rebuilds projection, appends a deterministic recovery event, and durably writes quarantine files and the repair report. A prepared operation hash-binds its immutable candidate and original quarantine before the live journal changes. Resume preserves valid candidate-prefixed reconciliation events, restores only hash-bound original bytes, and fails closed for any other live state. Invalid replacements, tampered evidence, and operation-persistence failures leave live bytes unchanged.
- **I6 - Fixed.** Typed stale responses, including `REVIEW_PROMOTION_CONFLICT`, retain the dialog and require Refresh, which fetches the new digest, clears the comment, and creates a new request identity. Refresh work is owned by the active dialog, closing or replacing the dialog invalidates in-flight work, and refresh errors stay visible in the owning dialog. Success focuses the stable Queue tab, keyboard navigation focuses freshly rendered tabs, every banner has a working accessible Close control, and Review Center startup degrades independently.
- **I7 - Fixed.** The verifier requires the exact 78 unique viewport/theme/state identities, zero axe violations at every severity, zero overflow, valid focus/banner interactions, six nonempty contact sheets, complete browser results, and executable acceptance mappings. Every unit proof must match a passed Vitest result by exact source path and title. A schema-v2 content-addressed receipt binds an exact 15-file evidence manifest, command, counts, timestamp, and reviewed commit supplied through `--commit`.

### Minor

- **M1 - Fixed.** Reader and route tests cover realistic Queue, Feedback, and Decision-history filters plus distinct reviewed/resulting promotion digests and current/stale history.
- **M2 - Fixed.** Promote and feedback API fixtures are server-valid, use valid UUIDs where required, and assert exact serialized/client request bodies rather than partial matches.
- **M3 - Fixed.** Review Center startup and DOM/key dispatch moved from `static/app.js` into focused `reviewCenterBindings.js`; controller ownership remains in `reviewCenterController.js`. The extracted modules are 54 and 109 lines. The shell remains above the soft 200-line target because it still owns the other established dashboard features, but Review Center ownership identified by the finding is removed.
- **M4 - Fixed.** `verificationReceipt.mjs` and `verification-receipt.schema.json` define a deterministic receipt binding commit, command, exit status, counts, timestamp, and every required unit, browser, accessibility, diagnostic, raw screenshot/snapshot, contact-sheet, acceptance, and summary artifact. The evidence gate rejects another commit, any altered evidence bytes, failed counts, malformed receipts, and missing receipts. A receipt for the final commit is generated outside git after commit creation.

## Follow-up audit dispositions

1. Post-claim promotion conflicts terminate the reservation as failed, so a new request can proceed.
2. CLI processor completion refreshes the durable current-state projection before marking its batch complete.
3. Journal repair persists a prepared operation and validated candidate before replacement, then resumes reconciliation, recovery, projection, and reporting after interruption.
4. Artifact feedback records the projected submission status from `transitions.artifactState()`; feedback after approval persists Needs process in both Feedback and Activity. Digest mismatch is typed `FEEDBACK_STALE` and maps to HTTP 409.
5. Stale dialog refresh owns its asynchronous work, invalidates it on close or replacement, retains refresh errors, and treats promotion conflicts as refreshable.
6. Acceptance criterion 1 explicitly requires Promote, Request changes, Reject, and Submit feedback. Unit proofs are accepted only when the exact test passed in the supplied raw Vitest result.
7. `verification-receipt.json` is mandatory, content-addressed against the exact 15-file evidence manifest, and bound to the verifier's explicit reviewed commit.

## Final durability audit dispositions

1. Processor resume classifies the post-prepare journal suffix without mutating projection state. Final projection classification and write run under the shared journey-journal mutex, so an unrelated event before or during completion fails closed without advancing the projection digest.
2. Promotion frontmatter validation enters the typed failure path after claim, terminalizing malformed/default-Draft reservations as `failed`.
3. Repair operations freeze one recovery-event ID plus candidate and original-quarantine digests before live replacement. Resume preserves valid reconciled extensions and rejects tampered candidate or quarantine bytes.
4. Replacement repair requires a nonempty valid chain that preserves every trusted row before the first corrupt committed record.
5. Feedback submitted after `processing.completed` persists `processed` in both Feedback and Activity while stale digests remain typed `FEEDBACK_STALE` conflicts.
6. The verification receipt binds all required evidence bytes; semantic-preserving tamper tests cover browser results, accessibility output, and contact sheets.
7. The final read-only independent pass reported no remaining findings.

## RED evidence

Earlier RED clusters in this same fix session:

```bash
npx vitest run \
  tools/knowledge-dashboard/test/journeyJournal.test.mjs \
  tools/knowledge-dashboard/test/reviewTransitionService.test.mjs \
  tools/knowledge-dashboard/test/draftPromotion.test.mjs \
  tools/knowledge-dashboard/test/reviewEventSchema.test.mjs \
  skills/strategy-knowledge/scripts/test/process/processingManifest.test.mjs \
  skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs
# 13 expected failures across C1-C3

npx vitest run \
  tools/knowledge-dashboard/test/knowledgeInventory.test.mjs \
  tools/knowledge-dashboard/test/retrievalLab.test.mjs \
  tools/knowledge-dashboard/test/renderReviewCenter.test.mjs \
  tools/knowledge-dashboard/test/reviewLifecycle.test.mjs \
  tools/knowledge-dashboard/test/reviewCenterReader.test.mjs \
  tools/knowledge-dashboard/test/reviewJournalRepair.test.mjs \
  tools/knowledge-dashboard/test/reviewCenterController.test.mjs \
  tools/knowledge-dashboard/test/appStartup.test.mjs \
  tools/knowledge-dashboard/test/verifyReviewCenterEvidence.test.mjs \
  tools/knowledge-dashboard/test/verificationReceipt.test.mjs \
  tools/knowledge-dashboard/test/api.test.mjs
# 19 expected failures across I1-I7 and M1-M4
```

Additional compatibility and boundary RED runs:

```bash
npx vitest run tools/knowledge-dashboard/test/journeyJournal.test.mjs tools/knowledge-dashboard/test/reviewDecisions.test.mjs
# 3 failures: feedback context ID conflict plus two legacy schema emitters

npx vitest run tools/knowledge-dashboard/test/feedbackStore.test.mjs
# 10 failures: older/non-enriched claims incorrectly entered strict schema v2

npx vitest run tools/knowledge-dashboard/test/cmdRepairReviewJournal.test.mjs tools/knowledge-dashboard/test/reviewJournalRepair.test.mjs
# 2 failures: missing help contract and deterministic recovery event identity

npx vitest run tools/knowledge-dashboard/test/draftPromotion.test.mjs
# 2 failures: missing post-projection crash hook and fsync-order evidence

node tools/knowledge-dashboard/test/run-a11y.mjs --output output/playwright/knowledge-review-center/stage-6/a11y.json
# first: contact-sheet stale/generic flow timed out on an intentionally replaced Confirm control
# second: refresh/fill race left Confirm disabled
# third: 78 states, 0 axe violations, 0 overflow, 1,158 undersized targets, valid=false
```

## GREEN evidence

```bash
npx vitest run <26 focused Review Center unit/integration files> --maxWorkers=1 --reporter=json \
  --outputFile=output/playwright/knowledge-review-center/stage-6/unit-results.json
# Test files 26 passed (26); Tests 270 passed (270)

npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1 --headed
# 9 passed

node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence output/playwright/knowledge-review-center/stage-6/a11y.json
# checked_states=78, total_violations=0, serious_or_critical=0,
# maximum_horizontal_overflow_px=0, undersized_target_count=0, valid=true

node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs \
  --root /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6 \
  --commit <final-commit>
# ok=true, acceptanceIds=1..32, errors=[]

git diff --check
# exit 0
```

Playwright CLI was also run headed against an isolated fixture server using fresh snapshots. It verified the Draft action set, opened the Promote dialog, enabled confirmation after input, and restored focus on cancel. Desktop-dark and mobile-light contact sheets were opened and inspected; no clipping, overlap, or responsive regression was found.

## Concerns and follow-up

- Full `npm test` and the full 783-case evidence matrix were intentionally not run, per scope. Verification is focused on the changed Review Center, processor, repair, and evidence paths.
- One unconstrained parallel focused run produced a load-sensitive child-process failure in the existing two-process feedback race. The exact test passed alone in 158ms; the complete evidence run was repeated with `--maxWorkers=1` and passed all 270 tests.
- Starting the dashboard against the user's pre-existing default state failed closed with `Journey event ID conflict`. No repair was attempted because that state predates and is outside this fix wave; the isolated fixture server and all repository tests passed.
- Generated screenshots, a11y reports, and the final verification receipt remain under ignored output locations and are not committed.
