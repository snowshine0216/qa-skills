---
title: Snapshot Subscription Email-Delivery Facade and QA-Plan Validator Gates
type: operational
tags: [library, api, save, security, i18n, consumption, regression, report, authoring, environment]
source: qa-plan-orchestrator/BCIN-8194
source_files: []
source_history: [qa-plan-orchestrator/BCIN-8194, qa-plan-orchestrator/BCIN-9122]
created_at: 2026-07-18T12:41:33.501Z
updated_at: 2026-08-20T10:08:32.537Z
status: reviewed
---


BCIN-8194 (Library "Snapshot" subscription type with an optional Email Notification toggle) and BCIN-9122 (Library save-report-as-SQL-view planning) share recurring QA-plan-orchestrator recovery and validator-gate patterns. Snapshot is not a distinct delivery mode on the wire — it is a UI-only specialization of Email delivery — and SQL-view save planning depends on a provenance-valid coverage spine plus scenario wording framed around user-observable actions. Any later run against these design docs must collect Confluence correctly, recover from the specific halted artifact, and keep distinct journeys unmerged.

## Key Facts

### Snapshot subscription (BCIN-8194)

- **Snapshot is a UI façade over Email delivery, not a real delivery mode.** Per the design doc (§3.1.1): "treated as a UI-level specialization of Email delivery." On the wire a Snapshot subscription persists as `delivery.mode = "EMAIL"` with `delivery.email.sendContentAs = "library_snapshot"`. The `isSnapshotType` Redux flag is UI-only and is never sent to the server — this single decision drives most of the feature's edge-case behavior (list-column labeling, privilege gating, mobile parity).
- **Save endpoint:** `POST /MicroStrategyLibrary/api/subscriptions` is the wire call the subscription editor makes on save; this is the correct target reference for any "save fails / no server response" scenario for this feature.
- **Privilege gating:** a user without the "Subscribe to email" privilege sees no "Email" option in the type selector; "Snapshot" is still available but rendered with no Email Notification toggle, and the subscription remains configurable and savable for that user.
- **Toggle-driven field visibility:** turning Email Notification off hides the email subject and note fields in the editor; turning it on shows them and causes an actual email to be sent on trigger. This pairs with a Redux-level toggle rather than a server round-trip.
- **Mobile/server-version parity gate:** the Email Notification toggle only appears in the mobile snapshot editor against a server on 26.08+; against an older server the toggle is entirely absent. Re-pointing the same app at a 26.08+ server restores it on the next run.
- **i18n:** the "Snapshot" label is translated in both the subscription list Type column and the Type filter — treat this as a localization-key check, not just a string-presence check.
- **Acceptance criteria for this feature (AC1–AC8) span:** standalone Snapshot entry in the type selector, default-on Email Notification toggle, subject/note field visibility tied to the toggle, actual email delivery when on, privilege-based hiding of Email/toggle, subscription-list Type column label, and mobile parity for both the toggle and the list label — all eight were fully mapped with no coverage gaps in the reviewed round.

### Library SQL view save planning (BCIN-9122)

- UX preflight requires a readable, authenticated Figma session; after access is restored, resume the run, or explicitly allow provisional UX only when a provisional plan is acceptable.
- A coverage spine that fails capability provenance validation is reused by `--resume`; delete the invalid `coverage_spine.json` so the spine resolver can generate a corrected version.
- Cover the core Library contract separately: Save Report exposes Grid and SQL with Grid as the default; a saved SQL report reopens in edit mode with SQL View active; the top-right control returns it to editable Grid.
- Preserve distinct recovery and parity coverage when refactoring: cancellation, failed-save retry, client choice availability, Workstation persistence/dataset behavior, and Developer baseline have different triggers and oracles.
- Treat multi-environment smoke coverage as an evidence-backed execution matrix, with explicit outcomes for Grid-default save and SQL save/reopen rather than a generic statement that the editor remains usable.

### QA-plan validator and recovery gates

- **Confluence collection gotcha:** the default `confluence read <pageId>` text render collapses every code block into placeholder tokens (e.g. `typescriptwide1800`, `tsxwide1800`, `jswide1800`, `jsonwide1800`), losing all code content. Re-collect with `confluence read <pageId> --format markdown` to get the real code listings — that is the source-of-truth render for any design doc with embedded code samples.
- **Phase5a validator — context coverage audit:** every child Jira issue listed in `context/jira_related_issues_*.md` needs its own audit row, even if it looks tangential (e.g., BCDS-3814 "Add the flag to disable email notifications" was missed and failed the gate). Do not skip child-issue rows just because the parent ticket seems to cover the same ground.
- **Phase5a validator — executable steps:** action steps must describe user/UI-observable behavior, not test-harness mechanics. A step written as "drop the network connection so the save request ... receives no server response while the loading indicator is still showing" was flagged as implementation-heavy wording and must be rewritten in terms of an observable trigger/outcome, not the mechanism used to simulate it.
- Keep test steps implementation-neutral: describe the user action, visible state, and precise observable result rather than internal cache keys, refs, component names, or state flags.
- **Phase6 validator — quality delta:** a round that claims a rewrite was "accepted" but ships before/after drafts that are byte-identical fails the quality-delta check. The rewrite must actually be applied to the draft, not just asserted in the round summary.
- **Rejected-round archival convention:** a failed round's output file is archived with a `.rejected-<timestamp>Z` suffix (e.g. `phase5a_review_output_r1.md.rejected-20260718_084445Z`); `--resume` will re-spawn the phase from scratch, so every item in `validator_feedback_phase<N>_*.md` must be addressed before the next round or the same failure recurs.
- **Duplicate-candidate gate calibration:** near-duplicate scenario pairs at 0.6–0.8+ text-overlap are routinely false positives when they differ on platform (mobile/Android/Apple), server version (downlevel vs 26.08+), or privilege state — the correct disposition is "keep both," not merge, when any of those axes differ.
- Recovery must address the specific halted artifact rather than relying on a resume alone.

## Related

- [[capability-matrix-microstrategy-web-history-list-subscript-44e7bd64]]
- [[xf_validation_error_messages_localized_in_active_locale]]
- [[capability-matrix-cili-1-analysis-developer-parity-gaps-in-41423269]]
- [[capability-matrix-advanced-sort]]

## Evidence

- `halt_phase5a.md` — phase5a validation failure: missing context-audit row for BCDS-3814; implementation-heavy action-step wording flagged.
- `halt_phase6.md` — phase6 validation failure: quality-delta claims accept with identical before/after drafts.
- `phase1_confluence_output.md` — Confluence design-doc collection notes, wire-format facts (`delivery.mode`, `sendContentAs`, `isSnapshotType`), full duplicate-candidate disposition table, and the AC1–AC8 coverage audit.
- `context/runtime_setup_BCIN-8194.md` — approved source-family routing (jira-cli, confluence, browser/figma) and support-issue policy for this run.
- `context/validator_feedback_phase5a_BCIN-8194.md` / `context/validator_feedback_phase6_BCIN-8194.md` — per-check failure lists referenced by the halts above.
- `halt_phase0_5.md` — UX preflight halt and authenticated-Figma recovery paths.
- `halt_phase2_5.md` — invalid capability-provenance spine and required deletion before rerun.
- `halt_phase4a.md` and `context/validator_feedback_phase4a_BCIN-9122.md` — implementation-heavy wording and observable-result validation feedback.
- `context/validator_feedback_phase5a_BCIN-9122.md` — required preservation of prior journey and client-parity coverage.
- Raw review audit — acceptance criteria for Grid default, SQL reopen, and return to Grid; distinct-risk and environment-matrix guidance.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0