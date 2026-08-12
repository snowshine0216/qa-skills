# Stage 6 — Unauthenticated Triage Page, Jira Commands, and Delivery Contract

> **Status:** Pending. The former authenticated review-server and three-stream Teams plan is superseded.

**Goal:** Serve the approved table-first operational page on the internal host, execute roster-constrained assignment/comment commands through a durable Jira state machine, preserve recent follow-through, and deliver hourly Teams deltas plus the daily dual-channel story with independently reconciled receipts.

**Entry gate:** Stage 5 is green after Stage 4 A1–A5 and E1–E2. Stage 5 remains the required sequential predecessor and its plan is unchanged by this revision.

## Runtime and Page Boundary

- `serve` listens on plain HTTP at `0.0.0.0:4319` and is reachable by every client that can route to the host. There is no application authentication, bearer token, Entra integration, TLS termination, source-IP allowlist, or wildcard CORS.
- Browser mutations require bounded JSON (`<=16 KiB`), `Content-Type: application/json`, and same-origin `Origin` when supplied by a browser. CSP and no-sniff headers apply. These are defense in depth, not authentication.
- Read routes serve atomic projections and never call Jira, a model, Teams, or Feishu. Runtime startup reports the current reachable host address rather than hard-coding an IP.
- The three top-level views are **Live triage**, **End-of-day summary**, and **Audit journal**, all titled **Customer Defect Triage**. There is no separate issue workspace, modal editor, `In queue`, or “Customer Attention” label.

## Table-First Live View

The page shows Jira freshness, the exact four active summaries, URL-addressable AND-combined filters, Jira links, and one row/card view model containing:

- issue/company, sanitized summary, and operational category;
- priority/Jira workflow status and current Jira assignee/team;
- latest bounded sanitized comment excerpt with author/time, or `No comments yet` plus creation date;
- localized last update with exact timestamp available;
- rostered AI proposal with calibrated confidence or explicit no-proposal reason;
- issue-eligible QE selector, conditional structured override reason, and the policy-appropriate assignment/reassignment/recovery action.

Sort priority descending, then oldest meaningful progress, then Jira key. State differences use text/iconography as well as color. Stage 3 reconciliation/recent rows remain in the same searchable table, preserve their proposal comparison/provenance, and obey the 24-hour plus Teams+Feishu inclusion-receipt exit rule.

## Recorded Operator

Before assignment, reassignment, or audit-comment recovery, the global header requires **Recorded operator** from a reviewed versioned operator directory. It is separate from the narrower assignee roster.

- The registry is `skills/customer-defect-triage/config/operator-directory.json`. Its blocking approval artifact is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json`; it records `decision: "approved"`, the exact content-derived registry version/hash, enabled account IDs, allowed roles, reviewer `xuyin`, and approval timestamp. Missing, stale, ambiguous, or unapproved approval fails all new commands closed.
- The browser stores only account ID and directory version in namespaced local storage; the server resolves the display name and rejects arbitrary text, disabled/unknown identities, and stale versions for new commands.
- The server freezes an immutable `{accountId, displayName, directoryVersion, source: "self_selected", verified: false}` snapshot. Same-command resume preserves it after later directory removal and rejects substitution. New reassignment/recovery uses a new currently enabled snapshot.
- Attribution copy says `Recorded operator: <name> (self-selected; unauthenticated)`. It never implies `assigned by`, `performed by`, or authenticated identity.
- Operator selection is metadata only: it grants no authorization, assignee eligibility, `processedBy`, or correctness evidence.
- Recovery records a separate repair operator beneath the original immutable movement; it never replaces original attribution or creates a second logical assignment movement.

Routine Teams/Feishu summaries omit individual operator names. Browser summary/audit detail and the structured Jira evidence may show the approved display fields.

## Same-Origin Assignment and Comment State Machine

`POST /api/issues/:key/assign` accepts issue key, selected eligible QE account ID, expected source revision, proposal-decision fingerprint (including no-proposal/non-applicable artifacts), conditional enum `overrideReason`, recorded-operator account ID/directory version, and globally unique client command ID. The server derives proposal/operator display facts and validates roster/policy/fingerprint/revision; it never trusts browser display values.

- Selecting a QE different from an accepted origin proposal requires exactly one of `domain_mismatch`, `availability`, `capacity`, `incorrect_team`, or `other`. Matching and no-accepted-proposal selections require `null`; v1 has no free text.
- Reassignment uses a new command, fresh Jira revision, prior completed command ID, and immutable origin-proposal reference. All corrections in a lifecycle generation retain that origin proposal.
- Before Jira I/O, persist a payload-hashed command and acquire an exclusive per-issue renewable lease with fencing token and process identity. Same ID/same hash resumes; same ID/different hash returns `409`; different IDs serialize.
- Flush the command ledger before each remote write. Reread Jira and search all comments for the service-authored marker before writing. Assignment is idempotent set-to-account; comment create is at-most-once.
- Completion requires Jira reread to confirm both selected assignee and a valid normal or linked recovery marker. HTTP acceptance/success alone is not completion, and the UI is not optimistic.
- Uncertain comment creation forbids automatic second write. After the bounded two-hydration terminal-partial rule, only explicit human-triggered **Repair audit comment** may create one linked recovery marker and cannot change assignee. A late original marker plus recovery remains one logical movement with health evidence.
- Retries reconcile their own writes before a generic stale check. Unrelated Jira change returns `409` and requires refresh.

The row exposes request pending, assignee-observed/comment-pending, confirmed **Human assigned/reassigned**, audit-comment-unconfirmed/recovery, and stale/failure states. It retains the original proposal so confirmed, corrected, and human-selected/no-proposal outcomes remain explainable.

## End-of-Day and Audit Views

- The end-of-day view reconciles the `00:00–18:00` Asia/Shanghai primary window plus a separately labeled carried-forward section. Cards cover distinct tickets assigned, meaningful progress, proposal correctness numerator/decided denominator, human processing, and entries/exits.
- Movement rows preserve source/recorded operator, current assignee, sanitized evidence, before/after values, exact event time, reconciliation/delivery state, origin proposal, and Jira receipts. Retries/recovery update one logical movement.
- The QE matrix reports AI proposed, correctness decided/correct/incorrect, human processed, and progress updates, plus total and pending correctness. Counts drill into contributing events.
- The audit journal is append-only and filterable by issue, event type, recorded operator, and time. It links commands, receipts, proposal/outcome evidence, delivery, and recovery without exposing raw secrets/customer text.
- Health reports run/freshness, category movement, 14-day warnings/recovery, channel state, model attempts/timing/measured tokens/estimates, artifact root/disk, persistence, and incomplete-run status.

## Hourly Teams and Daily Dual-Channel Delivery

- Hourly runs send Teams only for material deltas. Ordinary deltas are not duplicated to Feishu and routine cards mention no individuals.
- At 18:00 Asia/Shanghai every calendar day, including weekends, Teams and Feishu independently receive the same frozen daily story. A no-delta day still sends a compact health summary.
- Each `(summary date, channel)` owns an outbox item, dedupe key, attempts, definitive/uncertain state, retry history, and one inclusion receipt per logical action after confirmed delivery.
- Post-18:00 or previously missed actions remain in `unsummarizedActions` and are carried forward independently until each channel has a receipt. Primary and carried-forward counts remain separate.

## Responsive and Accessibility Evidence

- Desktop `>=1280px`: all seven columns visible in the representative view without horizontal clipping.
- Medium `621–1279px`: compact two-line grid retaining Jira identity/status, assignee, comment, proposal, and action.
- Narrow `<=620px`: labeled cards from the same row model; required values remain visible and actions stack only when needed.
- Keyboard operation, visible focus, semantic labels, non-color state text, ARIA live mutation feedback, and announced external links are mandatory.

Browser evidence is stored under `output/playwright/customer-defect-triage/` for 1440×1000, 900×1000, 390×844, desktop summary, needs-human-review assignment, stale revision, Jira-reread confirmation, human-corrected proposal, and human-selected/no-proposal.

Stage 6 A5 protects two top-level artifacts: raw Playwright `results.json` and `capture-accessibility-manifest.json`. The second document binds the exact candidate commit/tree, raw report hash, the eleven required capture hashes, and `accessibility.json`; the gate independently rereads those repository files and rejects missing/drifted captures, report drift, self-authored zero counts, or any serious/critical accessibility finding.

## Verification — Automated Checks (Blocking)

| Gate | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Live/summary/journal view models and count reconciliation | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/triage-view-model.test.mjs skills/customer-defect-triage/scripts/test/summary-view-model.test.mjs skills/customer-defect-triage/scripts/test/journal-view-model.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A1/vitest.json"` | Exit 0; zero failed tests; exact summaries/fields/filters/recent states/copy render; every card/matrix count reconciles; redaction fixtures expose no forbidden fields. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A1/vitest.json` |
| A2 | Unauthenticated HTTP and same-origin boundary | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/http-server.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A2/vitest.json"` | Exit 0; zero failed tests; bind is `0.0.0.0:4319`; reads perform no external call; 16 KiB/JSON/same-origin/CSP/no-sniff cases pass; no auth requirement or wildcard CORS exists. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A2/vitest.json` |
| A3 | Approved operator directory plus snapshot/resume/recovery semantics | `bash skills/customer-defect-triage/scripts/run.sh verify-operator-directory --directory skills/customer-defect-triage/config/operator-directory.json --approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --fixture skills/customer-defect-triage/scripts/test/fixtures/operator-directory-transitions.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A3"` | Exit 0; `result.json.directoryApproved === true`, `approvalHashMismatchCount === 0`, `newCommandBypassCount === 0`, `sameCommandSubstitutionCount === 0`, and operator identity never changes eligibility/`processedBy`; routine channel name count is zero. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A3/result.json` |
| A4 | Durable Jira command/recovery/reassignment state machine | `bash skills/customer-defect-triage/scripts/run.sh replay-assignment-commands --fixture skills/customer-defect-triage/scripts/test/fixtures/assignment-crash-concurrency-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A4"` | Exit 0; `result.json.duplicateLogicalMovementCount === 0`, `duplicateCommentWriteCount === 0`, `staleFenceWriteCount === 0`, `unreconciledSuccessCount === 0`, and every crash/partial/late/recovery/reassignment state matches expected. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A4/result.json` |
| A5 | Responsive, accessible real-service browser flows | `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-triage/results.json npx playwright test skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-triage && bash skills/customer-defect-triage/scripts/run.sh write-stage-6-browser-manifest --exact-commit "$(git rev-parse HEAD)" --exact-tree "$(git rev-parse 'HEAD^{tree}')" --playwright-report output/playwright/customer-defect-triage/results.json --accessibility-report output/playwright/customer-defect-triage/accessibility.json --capture-dir output/playwright/customer-defect-triage --output output/playwright/customer-defect-triage/capture-accessibility-manifest.json` | Exit 0; raw Playwright JSON has zero failed tests; the protected manifest matches the exact commit/tree and hashes the raw report, machine-readable accessibility report, and all eleven required captures; the gate independently rereads every file and requires zero serious/critical findings. | `output/playwright/customer-defect-triage/results.json`; `output/playwright/customer-defect-triage/capture-accessibility-manifest.json` |
| A6 | Hourly Teams and daily Teams/Feishu delivery | `bash skills/customer-defect-triage/scripts/run.sh replay-notifications --fixture skills/customer-defect-triage/scripts/test/fixtures/hourly-daily-delivery.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A6"` | Exit 0; `result.json.duplicateLogicalDeliveryCount === 0`, `missingWeekendSummaryCount === 0`, `crossChannelReceiptLeakCount === 0`, and every missed/post-18:00 action remains until each channel receipt exists. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A6/result.json` |

## Verification — Eyeball Checks

| Gate | What to inspect | Literal generation/review command | Human pass criterion | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Required Playwright states plus one command/recovery/delivery dossier | `bash skills/customer-defect-triage/scripts/run.sh render-stage-6-review --playwright-dir output/playwright/customer-defect-triage --mutation-report "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A4/result.json" --delivery-report "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/automated/A6/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/eyeball/E1"` | Reviewer confirms no clipping, keyboard/focus/non-color/ARIA behavior, exact copy/counts/provenance, retained proposal comparison, reread-confirmed mutation, recovery linkage, and channel receipts. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/eyeball/E1/browser-command-delivery-review.md` |
| E2 | Actual versioned operator directory approval | `bash skills/customer-defect-triage/scripts/run.sh review-operator-directory --directory skills/customer-defect-triage/config/operator-directory.json --approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json" --approved-by xuyin` | Reviewer confirms every enabled identity/role, directory hash/version, separation from assignee roster, and honest unauthenticated copy; approval artifact says `approved`. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-6/approvals/operator-directory.json` |

Stage 7 remains blocked until A1–A6 and E1–E2 are green on the promoted Stage 6 commit.

## Coverage Map

| Decision | Stage 6 proof |
|---|---|
| #679 overlap/action suppression and explicit proposal state | A1, E1 |
| #680 retained origin proposal and Jira-derived correctness presentation | A1, A4, E1 |
| #682 unauthenticated internal host and approved honest attribution directory | A2, A3, E1, E2 |
| #683 table-first responsive page and reconciled Jira action | A1–A5, E1 |
| #684 material Teams deltas and daily dual-channel story | A6, E1 |
| #685 receipts, linked audit evidence, metrics, redaction, and health | A1, A3, A4, A6, E1, E2 |
