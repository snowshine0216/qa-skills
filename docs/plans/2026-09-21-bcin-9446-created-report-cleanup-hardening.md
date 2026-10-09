# Plan: BCIN-9446 created-report cleanup hardening

## Context

The current Report Editor seamless-editing spec creates reports in cases 03, 04, 05, 06, and 07. Cases 05 and 07 already use `LibraryPage.cleanupExactNameReports` to delete both the original duplicate and the replacement produced by File > Save As. Cases 03, 04, and 06 retain only the identity returned after creation and delete that one ID in `afterEach`.

That leaves a failure window: `DossierPage.duplicateCurrentReport` and `ReportPage.saveAsNewReport` generate the unique name internally, create the report, and only then return its identity. If save succeeds but prompt handling, URL parsing, or the helper return fails, the spec never records an ID or name and teardown cannot find the created report. The 2026-09-21 folder inventory contains a `BCIN-9446_04_*` residual, which proves this is a real outcome rather than a theoretical edge case.

The parent implementation and ship plan remains `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.md`. This amendment reopens Stage S1 for one cleanup work item and preserves all eight product assertions.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| When cleanup becomes recoverable | Generate the exact report name and capture the folder baseline before any Duplicate or Save As action | Register cleanup only after a helper returns an identity | Medium: the alternative retains the observed leak window |
| Cleanup scope | Run exact-name discovery and deletion for every report-creating case, 03 through 07 | Keep direct single-ID deletion for 03/04/06 | Low: one teardown branch, but weaker failure coverage |
| Creation helper input | Pass the prepared exact `name` into `duplicateCurrentReport` and `saveAsNewReport` | Keep `caseId` and internal `Date.now()` generation | Medium: teardown cannot know the name before a partial creation failure |
| Receipt compatibility | Preserve `oldId` and `replacementId` for cases 05/07 while allowing either to be absent when creation fails before identity capture | Replace the receipt schema with a new generic ID array | Medium: existing parsers and evidence would need migration |
| Eventual consistency | With no returned ID, poll exact-name discovery every 500 ms for up to 30 seconds; after deletion require two consecutive zero-match/restored-count observations within 30 seconds | Read the folder once before and once after deletion | Medium: a one-shot read can miss a server-side save that becomes visible after the helper throws |
| Replacement attempt identity | Immediately before cases 05/07 start overwrite Save As, record `replacementExpectedFromId=oldId`; if the call throws, wait for an exact-name row with a distinct ID | Infer replacement intent from case ID or from a missing return value | Medium: inference either misses a partial overwrite or waits falsely when failure happened before overwrite |

## Assumptions & open questions

- The user's 2026-09-21 correction is authoritative: teardown must remove both the duplicated report and any same-name report created by the later Save As.
- The existing folder search and delete APIs remain the identity authority.
- The existing `LibraryPage.cleanupExactNameReports` seam is retained; no new service or backend API is required.
- The operator approved S1.3 implementation in the 2026-09-21 handoff-refresh turn. There are no unresolved product-behavior decisions.

## Out of scope

- Deleting historical residual reports from earlier runs.
- Changing any BCIN-9446 product assertion, object binding, XML selection, or Jenkins configuration.
- Fixing the product failures in cases 01 and 06.
- Shipping, pushing, opening a PR, or triggering Jenkins.

## Numbered work items

1. **S1.3 — Pre-register and exhaustively clean every report created by cases 03–07** — requirements: R7; packet: `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.work-items.json#S1.3`.

## Planning readiness reviews

### Cold implementer review

Review: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.cold-review.json`. The final re-review has no open material findings. It accepts bounded initial and distinct-replacement discovery, stable post-delete verification, receipt-only case 06 evidence, and the executable five-case parser.

### Cross-stage contract review

Review: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.cross-stage-review.json`. The final re-review has no open material findings. S1.3 is a blocking parent dependency, and S1.3/S2/S3 use the same full cleanup receipt validation contract.

## Steps

1. Add a RED regression at the existing page-object ownership/cleanup test seam. It must prove that cases 03–07 establish `reportCleanup` before creation, use the prepared exact name, and route teardown through exact-name cleanup. It must prove delayed initial-object discovery, delayed distinct-replacement discovery after overwrite starts, both timeout paths, no replacement wait before overwrite starts, and stable restored inventory.
2. Add `LibraryPage.prepareExactNameReportCleanup` to generate `${caseId}_${Date.now()}` and capture the pre-case folder count before creation.
3. Change `DossierPage.duplicateCurrentReport` and `ReportPage.saveAsNewReport` to accept the prepared exact name.
4. Replace `createdObject` versus `overwriteCleanup` teardown branching with one `reportCleanup` path for cases 03–07. Preserve known `oldId` and `replacementId` fields when available. Record `replacementExpectedFromId` immediately before 05/07 start overwrite; if replacement identity capture fails, poll for a distinct exact-name object. Always delete every exact-name report and verify two consecutive restored inventories.
5. Run the focused unit, lint, diff, and live green-case cleanup gates. Run case 06 separately for receipt-only evidence, retaining its WDIO exit code without treating the current product verdict as an S1.3 pass or waiver.
6. Parse exactly one cleanup receipt for each case 03–07 into a durable JSON artifact. Re-run the same five-receipt parser in the later all-green S2/S3 gate.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pre-registration and failure-window cleanup contract | `bash -o pipefail -lc 'mkdir -p /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9446/cleanup-hardening && cd tests/wdio && npx tsx --test utils/__tests__/reportSeamlessEditingPageObjectOwnership.test.js 2>&1 | tee /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9446/cleanup-hardening/created-report-cleanup.tap'` | exit 0; named S1.3 regression passes |
| A2 | Focused lint | `npx --offline --prefix /Users/xuyin/Documents/Repository/web-dossier/tests/wdio eslint tests/wdio/pageObjects/dossier/DossierPage.js tests/wdio/pageObjects/report/reportPage.js tests/wdio/pageObjects/library/LibraryPage.js tests/wdio/specs/regression/reportEditor/reportSeamlessEditing/ReportEditor_seamlessEditing.spec.js tests/wdio/utils/__tests__/reportSeamlessEditingPageObjectOwnership.test.js` | exit 0 |
| A3 | Green report-creating journeys and cleanup receipts | `bash -o pipefail -lc 'mkdir -p /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9446/cleanup-hardening && cd tests/wdio && HEADLESS=1 npx wdio wdio.conf.ts --baseUrl https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/ --specKind regression --tcList BCIN-9446_03,BCIN-9446_04,BCIN-9446_05,BCIN-9446_07 --params.credentials.username=tqmsuser --params.credentials.password= 2>&1 | tee /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9446/cleanup-hardening/cases-03-07-cleanup.log'` | exit 0; four cases pass and four receipts show zero exact-name matches and restored folder counts |
| A4 | Case 06 cleanup despite independent product verdict | exact receipt-only case 06 command in the structured index | command records the WDIO exit without waiving it; one case 06 cleanup receipt is present |
| A5 | Five-case receipt parser | exact parser command in the structured index | exit 0; exactly one row for cases 03–07; 05/07 delete both IDs; every row has stable zero matches and restored count; durable JSON is written |
| A6 | Diff hygiene | `git diff --check` | exit 0 |

### Eyeball checks (human, evidence pre-captured)

Eyeball: none — cleanup correctness is established by executable API receipts and folder counts.
