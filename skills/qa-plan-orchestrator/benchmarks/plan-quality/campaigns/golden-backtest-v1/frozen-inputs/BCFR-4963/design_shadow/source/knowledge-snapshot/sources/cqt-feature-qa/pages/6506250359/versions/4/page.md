## 📊 QA Summary

### 1. Feature Overview

| Field | Value |
| --- | --- |
| Feature | BCIN-8038 |
| Release | 26.08 (release date 2026-08-14) |
| QA Owner | |
| SE Design | |
| UX Design | https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4448-4492&p=f&t=a6StqsNOpgAHt22u-0 |

### 2. Background & Solution

- **Background** — BCIN-8038 "Support to create snapshots with multiple selections" extends snapshot creation in MicroStrategy Library from a single object to a multi-selection of objects, reusing logic already built for the predecessor feature BCIN-721 / F43903 ("Allow users to manually add content to snapshot without opening it"). Target release is 26.08; the customer driver is Bundesagentur für Arbeit (CS1013988).
- **Problem** — Today a user can select only one dashboard, report, or RSD at a time and must repeat the whole create-snapshot action once per object, which is slow and tedious. F43903 removed the need to open the object first but still handled one snapshot per invocation, so there is no batch path, no batched prompting, and no batched notification.
- **Problem — server constraint** — The server-side working set has an instance-count limit. Creating too many instance IDs simultaneously can cause the server to drop some of them and fail snapshot creation, so the design must bound how many objects a single batch may contain.
- **Solution — entry points** — "Create Snapshot" is added to the multi-selection toolbar (Home, Favorites, Recents, My Groups, Default Groups) and to the context menu (those five tabs plus Browse Folders).
- **Solution — gating** — The entry is displayed only when all four conditions hold: the Snapshot tab is displayed in the custom app, Home is the library list, the user holds the "add to history list" privilege, and every selected type is report, dashboard, or RSD. Above 10 selected items the button is hidden.
- **Solution — workflow** — Clicking "Create Snapshot" exits multi-selection and shows a "Creating Snapshots" notification; an instance ID is created and added to the history list per item synchronously; snapshot info is fetched via `POST /api/v2/historyList/query`; a queue holds each snapshot with its prompt data so prompting happens one at a time; the query is polled every 300 ms for 10 seconds and then every 5 seconds for unfinished snapshots, with per-snapshot notifications suppressed; a single completion notification is sent per batch result.
- **Solution — scale and interfaces** — No API changes and no feature flag. The batch is capped at 10 items to stay within the working-set limit; exceeding it strands instance IDs and fails creation.
- **Out of Scope** — Mobile App.

### 3. Code Changes Summary

| Repository | PR | Type | Defects Fixed | Risk Level | Notes |
| --- | --- | --- | --- | --- | --- |
| mstr-kiai/web-dossier | #23694 | Feature PR | — | HIGH | Core multi-selection snapshot implementation. Adds the `handleCreateMultiSnapshots` orchestrator, two-phase status polling, a serial prompt queue, and multi-select entry points in the Library context menu and multi-selection toolbar with the 10-item cap. Blast radius extends past the feature: the shared `loadAndAnswerPrompts` changes `useProvidedInstanceId` default from `undefined` to `true`, `skipPromptView` moves from action root into payload (previously dead code), and the app-wide Notification component gains a `linkEntireNotification` flag that also drops `style`. Module-level mutable Maps, 10-minute timers, and a 300 ms polling loop are timing-sensitive and unit tests do not exercise them realistically. PR title references BCIN-8807 while the body links BCIN-8038 — an unresolved traceability discrepancy. |
| mstr-kiai/web-dossier | #23831 | Defect Fix | BCIN-9078 | LOW | Removes the hardcoded `duration: 0` from the four multi-snapshot notification configs (CREATING, READY, ERROR, PARTIAL) so they inherit `duration: 5` from the shared base and the persist-notification preference takes effect. Net 0 additions / 4 deletions in a single constants file; no logic or tests touched. Merged to `m2021` on 2026-07-14. Residual behavioral risk: bulk toasts now auto-dismiss, so long-running jobs lose the progress affordance and error/partial toasts may vanish before being read. |
| mstr-kiai/web-dossier | #23841 | Defect Fix | BCIN-9091 | LOW | **Closed without merge on 2026-07-15 — this code did not ship.** It added an `allInboxFull` check in `triggerMultiSnapshotsCompletionNotification` so an all-`ERR_INBOX_FULL` batch would surface the inbox-full notification. No reviews were recorded. Superseded by PR #23848, which touches the same single file with a larger diff and also folds in BCIN-9095. Exclusion from the release build still needs confirmation with the dev team. |
| mstr-kiai/web-dossier | #23848 | Defect Fix | BCIN-9091, BCIN-9095 | MEDIUM | The merged fix for both escaped defects and the shipping implementation for BCIN-9091. Removes the 10-minute `PROMPT_OUTCOME_TIMEOUT_MS` so prompt outcomes resolve only on a real answer, cancel, or error; makes `addInstanceIdToHistoryList` rethrow when `shouldNotify` is false so real server errors reach the aggregated result; adds the dedicated inbox-full notification when a batch fails with `ERR_INBOX_FULL`; dispatches `setErrorObject` so genuine errors raise the error dialog; and hardens the fast-polling loop to mark pending snapshots failed and stop on refresh failure. Merged to `m2021` on 2026-07-15, 1 file changed, +34/-4, two approvals. MEDIUM because `addInstanceIdToHistoryList` is shared with the single-snapshot History List path and the prompt-outcome promise is no longer time-bounded. |

### 4. Overall QA Status

- **Test Status:** `Pass with Conditions — NO TESTS EXECUTED; status derived from defect triage and code analysis only`
- **Test Status justification** — This status is derived from Jira defect triage state and code-change analysis only. No test execution data exists for this feature in this run: no QA run results, no pass/fail counts, no regression suite output, and no regression CI or e2e run recorded on any of the four pull requests. The "Pass" component reflects that all 3 filed defects are closed with zero open; the "with Conditions" component reflects that nothing has been verified by executed testing.
- **Defect position** — 3 defects were filed against BCIN-8038, all with status `Done`: BCIN-9095 (P1), BCIN-9091 (P3), and BCIN-9078 (P3). 0 are open. No P0/Critical and no P2/Medium defects were identified.
- **Code-change position** — 4 pull requests in `mstr-kiai/web-dossier` were analysed. PR #23694 is HIGH risk, PR #23848 is MEDIUM risk, and PRs #23831 and #23841 are LOW risk. PR #23841 was closed without merge, so BCIN-9091's fix ships via PR #23848.
- **Condition 1 — shared prompt infrastructure** — PR #23694 flipped the `useProvidedInstanceId` default in the shared `loadAndAnswerPrompts` and activated the previously-dead `skipPromptView`, changing prompt behaviour for callers outside the snapshot feature. Prompted dossier execution from the Library tab, the Recents tab, and a shared link must be regression-tested before sign-off.
- **Condition 2 — app-wide notification component** — PR #23694 changed the shared `misc/Notification` component, where the `linkEntireNotification: false` branch drops `style` as well as `onClick`. Unrelated toasts using `descriptionLinkInfo` or `linkInfo` (share, export, subscription, error) must be regression-tested for click behaviour, keyboard activation, and styling.
- **Condition 3 — unbounded prompt outcome** — PR #23848 removed the 10-minute prompt-outcome timeout, so a batch with unanswered prompts may never reach a terminal state, leaving a permanent "creating" row and no completion notification. The unanswered-prompt path, navigate-away, and session-expiry mid-prompt must each be shown to reach a terminal state.
- **Condition 4 — false-failure path** — The PR #23848 `addInstanceIdToHistoryList` rethrow can downgrade snapshots that were created successfully server-side to `failed` in the UI on any transient history-list error, leaving a stale `snapshotIconCreatedSnapshots` entry. UI state must be reconciled against the server-side History List after a forced mid-batch error.
- **Condition 5 — release-build composition** — PR #23841's exclusion from the release build must be confirmed with the dev team, and the PR #23694 traceability discrepancy (title references BCIN-8807, body links BCIN-8038) resolved.
- **Condition 6 — a P1 scenario encodes a contradicted expected result** — The QA plan's over-limit scenario expects the Create Snapshot control to be **disabled** above ten selections, while the live SE design specifies it is **hidden**. Executing that scenario as written will produce either a false defect or a wrong pass. The expected result must be reconciled with the dev team and corrected **before execution begins**. See section 11 for the full discrepancy set.
- **Alignment with defect analysis** — The QA risk and defect analysis for this feature reaches a verdict of **CONDITIONAL GO** on the same basis: no open High or Critical defect blocks release, but the HIGH-risk foundation PR and the MEDIUM-risk fix PR carry unverified residual risk.

#### Open Defects

There are no open defects for BCIN-8038: all 3 filed defects (BCIN-9095, BCIN-9091, BCIN-9078) carry status `Done` with resolution `Done`, so no defect blocks release on triage state. This closure reflects Jira triage only — none of the three has recorded QA execution evidence confirming the fix behaves as intended, so each still requires verification against a build containing #23694, #23831, and #23848.

**No open defects.**

| Issue Key | Issue Summary | Priority |
| --- | --- | --- |
| — | No open defects — all 3 defects filed against BCIN-8038 are status `Done`. | — |

### 5. Defect Status Summary

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 0 | 0 |
| Resolved | 0 | 1 | 0 | 2 | 3 |
| Total | 0 | 1 | 0 | 2 | 3 |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical or P2/Medium defects were identified in this batch. The single P1 is BCIN-9095; the two P3s are BCIN-9091 and BCIN-9078. All counts reflect Jira status, not verified test execution.

### 6. Test Coverage

Coverage below describes the **planned** scope of the BCIN-8038 QA plan (50 scenarios, reported by the planner summary as 26 P1 and 24 P2). No execution results are available for any scenario, so no scenario below is reported as passed, failed, or run.

- **EndToEnd (2 scenarios)** — Full batch snapshot journeys from selection to terminal notification, one started from the multi-select toolbar and one from the right-click context menu, including partial-failure recovery within the journey.
- **Core Functional Flows (18 scenarios)** — Action availability across the five toolbar tabs and six context-menu tabs, the entry-point asymmetry where the toolbar excludes Browse Folders, the four display conditions gating the action, selection type eligibility, the ten-item selection-count boundary, batch creation start/exit and sequential per-item processing, five-second status polling, single-snapshot notification suppression during a batch, sequential prompt dialogs, per-object-type snapshot correctness, and per-object naming correctness under multi-select.
- **Error Handling / Recovery (9 scenarios)** — Prompt-failure notification suppression, the server prompt-answer timeout path, all three batch terminal notification states (all ready, all failed, partial failure), the duplicate-submission guard, and session and auth recovery before and mid-batch.
- **Regression / Known Risks (4 scenarios)** — Snapshot retrieval without the Object ID error (AC2), single-object creation and the existing send-to-history-list path staying unchanged (AC3), History List landing for batch-created snapshots (AC5), and post-upgrade continuity of the default-on flow.
- **Compatibility (7 scenarios)** — Platform default-on behaviour with no feature flag, multi-select bar rendering at narrow widths, visual feedback during in-flight creation, tooltip and label positioning, mobile and Android parity, and the release version compatibility matrix.
- **Security (2 scenarios)** — Per-object privilege and cross-project enforcement (AC4) and a mixed selection where one object lacks the add-to-history-list privilege.
- **i18n (2 scenarios)** — Translation of exactly the ten newly added strings in German, and confirmation that no leftover English, raw key text, or unfilled count placeholder appears in the German rendering.
- **Accessibility (2 scenarios)** — Keyboard reachability and focus visibility of the selection checkboxes and batch trigger, and screen-reader announcement of selection count and the creating and done states.
- **Pendo (2 scenarios plus 1 analytics-tracking scenario)** — Toolbar and context-menu create actions each emitting their own multi-select analytics tag exactly once, with no cross-firing between entry points.

### 7. Performance

N/A

### 8. Security / Compliance

- **Scenarios planned — per-object privilege enforcement** — The QA plan carries a P1 scenario (AC4) verifying that a mixed cross-project selection enforces the add-to-history-list privilege per object, so no object from a project where the user lacks the privilege is snapshotted and no out-of-project object slips through the batch.
- **Scenarios planned — mixed privileged/unprivileged selection** — A second P1 scenario verifies that a selection mixing a privileged object with one the user cannot add to the history list produces a snapshot only for the permitted object, and that the ungated object is accounted for per object in the terminal notification rather than blocking or silently dropping the whole batch.
- **Scenarios planned — privilege gating of the entry point** — Within Core Functional Flows, the plan verifies that the Create Snapshot action is hidden in both the toolbar and the context menu for `USR_NoPrivilege`, and that the privilege is one of the four conditions that must all hold for the action to display.
- **Scenarios planned — session and auth boundaries** — Within Error Handling / Recovery, the plan verifies that a session expired before submit redirects to login with no snapshots created, and that a session expiring mid-batch redirects to login leaving no partial, duplicate, or orphaned snapshots.

### 9. Automation Coverage

- Will be automated in Q3

### 11. Known Limitations

N/A