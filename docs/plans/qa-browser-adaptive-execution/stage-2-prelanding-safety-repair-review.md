# Stage 2 pre-landing safety repair — independent planning review

Reviewed on 2026-09-26, read-only, against the current Stage 2 source manifest digest `b2ad340871395bb3ef2931dbe8213d41eab1d97197630d29f1c1dbc0887cceda` and exact owned patch SHA-256 `942174618a34b9983d16683cc0902fccf37ea2ab69e2becca64b164f80d8f6c6`. Two independent reviewers inspected the [amendment](stage-2-prelanding-safety-repair-amendment.md) SHA-256 `fc92239f5196e2dce879e7e336e244105fd989305be9ac8d093d3e617ff54c1f` and additive [work-item index](stage-2-prelanding-safety-repair-work-items.json) SHA-256 `27a8cafdb3416149741be7abe7820d85f2af8a0ea2d4e08f26c3c1ae08cddbd0`. The parent reran the installed structural checker on that index: `ready:true`, `issues:[]`, `reviewItems:[]`; this is structural readiness, not semantic approval.

## Cold implementer review

| Issue | Material finding in first review | Final resolution |
|---|---|---|
| PL-COLD-1 | `checkpoint_receipt.current_decision_id` can lag the current response; an exact ID join would make a positive action impossible. | PL-S1 uses a fresh contiguous checkpoint sequence/digest, receipt/event cursor and current response/ack projection. Every consumed permit, including refused `await|stop_safe`, pins a nonnull checkpoint; an `await` checkpoint cannot authorize the next action. |
| PL-COLD-2 | Exclusive route claim before gateway could strand action-1 after a no-permit rejection; action-2 could invoke under permit 1 before mismatch rejection. | Exact same-byte no-permit claim retry; action filename/next-permit check before invocation; terminal no-permit sequence refusal stops the attempt. The route matrix fixes consumed refusal accounting and non-success CLI/receipt outcomes. |
| PL-COLD-3 | `commitScreenshotPhase.mjs` was the omitted copy intermediary and an in-memory pin would not survive a crash. | Exact prospective owner added. PL-S2 uses bounded exclusive attempt-local screenshot pins and a manifest written last; replay never refreshes from changed staging and passes pinned bytes through the normal copy seam. |
| PL-COLD-4 | Audit-only test paths did not gain G1 write authority merely by being named. | Amendment explicitly grants new prospective ownership to `controlTick.test.mjs`, `actionGatewayRoute.test.mjs`, Stage 8 authority/persistence tests and their shared fixture, plus the screenshot copy intermediary. |
| PL-COLD-5 | Four new work-item IDs lacked a structured RED/contract index. | Additive `implementation-plan/v1` index binds PL-S1–S4 named REDs, exact owners, identities, failure/compatibility rules, commands, evidence and rollback; checker passes. |
| PL-COLD-6 | Active exploration aux ID has no planned binding, so parent tick always said `continue` even after a parent blocker. | PL-S1 owns `controlTick.mjs` and its test, resolves pointer-valid frozen parent planned bindings and requires public after-booking blocker → parent `stop_safe` → no action RED. |
| PL-COLD-7 | Strict Stage 8 policy/manifest linkage would break old positive fixtures, and one invalid source could inherit a fingerprint-level confirmation. | PL-S4 grants fixture/test owners and migrates them to digest-valid authority. Exact-source append-only downgrade makes the whole fingerprint group inconclusive while any source is invalid, suppressing old confirmation until authority recovers and its receipt revalidates. |

Final cold disposition on the exact hashes above: **clean; no open material finding**. The reviewer checked the final review-status wording change without finding a contract change. No source file was edited by the reviewer.

## Cross-stage contract review

| Issue | Material finding in first review | Final resolution |
|---|---|---|
| CSR-1 | Checkpoint, response, ack and permit lacked one exact durable authority projection. | PL-S1 binds fresh contiguous checkpoint identity, event cursor, current response and ack to each consumed permit; the receipt's older decision ID is not equated to the current response. |
| CSR-2 | Route failure status would be rejected by existing terminal reader. | PL-S1 owns `auxiliaryUsage.mjs` and `usageTiming.mjs`, defines v2 route/permit outcome and terminal matrix, and preserves success-only reads of v1 completed receipts. |
| CSR-3 | Screenshot pin was not crash-stable and copy seam was unowned. | PL-S2 pins bounded bytes before promotion in an immutable manifest, owns `commitScreenshotPhase.mjs`, and defines partial-pin/replay retention. |
| CSR-4 | Current pointer lacks decision ID; two decisions can map to one aux ID. | New parent-published pointer binds exact `parent_decision_id`. Missing parent-receipt repair for legacy pointers requires unique pending proof; ordinary direct/legacy reads, live-lease replay, booking and terminal settlement remain compatible. |
| CSR-5 | Corrupt authority fix could leave pre-repair candidate records confirmable. | PL-S4 appends exact-source downgrade, projects latest fingerprint state, and blocks old fingerprint-level confirmation while any source is invalid. |
| PL-RR-1 | A refused `await|stop_safe` permit with null checkpoint could allow observation reuse. | All consumed refusals have nonnull fresh checkpoint/control identity; null is permitted only for no-permit protocol refusals. The named RED covers await reuse. |

Final cross-stage disposition on the exact hashes above: **clean; no open material finding or unowned required path**. The reviewer verified the final review-status wording change. No source file was edited by the reviewer.

## Decision boundary

The original Stage 2 G1 exception requires a separate approval for this material behavior/verification change and the newly writable paths. These reviews establish plan readiness; they do **not** approve implementation. No PL-S1–S4 code changes may begin until the user approves the exact amendment and index. The earlier Stage 2 evidence acceptance is historical for its old source digest and cannot authorize integration after a repair.
