# Customer Defect Triage Page Design

**Date:** 2026-08-09

**Status:** Approved through the 2026-08-10 Stage 2 processing/provenance amendment

**Wayfinder:** [#675](https://github.com/xuyin_mstr/qa-skills/issues/675)

**Prototype decision:** [#683](https://github.com/xuyin_mstr/qa-skills/issues/683)

**Observability decision:** [#685](https://github.com/xuyin_mstr/qa-skills/issues/685)

## Purpose

Build one operational page named **Customer Defect Triage** for scanning customer-impacting Jira defects, assigning a rostered QE when action is required, and understanding the day's ticket movement and proposal quality.

The page replaces the earlier split queue/workspace concept. It is a single table-first view with inline actions, a detailed end-of-day view, and an audit journal. The live table contains active triage rows plus a bounded recent-assignment follow-through state so a successful action does not disappear immediately. Jira remains the authoritative issue store. Every local artifact is a rebuildable projection or append-only operational record persisted on the host's local disk.

## Approved direction

Three layout approaches were compared visually:

1. maximum-density queue scanner;
2. balanced queue plus issue workspace;
3. narrative control room.

The approved design retains the scanability of the maximum-density approach while adding the complete Jira context and operational reporting requested during review. It does not retain a separate issue workspace or an `In queue` summary.

The final browser prototype is the table-first `table-ops-v3` screen created during the #683 design session.

## Superseded decisions

This approval intentionally supersedes two earlier Wayfinder assumptions:

- The page is not authenticated. It is an internal HTTP service reachable by any client that can route to the host.
- **Assign & comment changes Jira's assignee.** The selected rostered QE becomes the Jira assignee and the service adds a structured, idempotent Jira comment. This replaces the earlier proposal-only rule that forbade Jira reassignment.

The naming remains useful after assignment:

- `proposedQePOC` is the recommendation made before a person acts;
- `proposalConfidence` is its persisted calibrated probability;
- `currentAssignee` is the current Jira assignee observed after a complete Jira reread; it is the field changed and displayed after **Assign & comment**;
- `processedBy` is the deduplicated array of every rostered QE established from qualifying Jira processing evidence, independent of current assignment and active-triage membership;
- `processingEvidenceStatus` is `complete` or `unresolved`, allowing an empty `processedBy` array to mean “no rostered QE observed” only when the evidence is complete;
- `proposalCorrectness` is `true` when the accepted `proposedQePOC.accountId` appears anywhere in `processedBy`, `false` when complete terminal processing evidence names other QEs but not the proposal, and `null` while no QE processing is established or evidence is unresolved.

Jira account IDs, never display names, determine identity equality.

## Scope

### Included

- Open customer defects from `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`.
- Escalated open defects.
- Open untouched defects whose release is `Unscheduled` and whose comment history satisfies the approved support-only predicate.
- AI proposals, confidence gating, human review, assignment, Jira comment writeback, reread reconciliation, and correctness evaluation.
- Versioned run, model, prompt, rule, confidence, cost, mutation, completeness, retention, and redaction evidence.
- Cross-cutting no-progress detection at 14 elapsed calendar days.
- Jira links, filtering, responsive layouts, an end-of-day story, and an append-only audit journal.
- Hourly operation, 24 hours a day and seven days a week.
- Delta-based Teams notifications plus an 18:00 Asia/Shanghai end-of-day summary every calendar day, including weekends.
- Local persistence below `/Users/xuyin/.qa-skills/output/customer-defect-triage/`.

### Excluded

- `BCEN` and `BHDE` Jira projects.
- Microsoft Entra, application authentication, TLS termination, source-IP allowlisting, and wildcard CORS.
- A separate issue-detail workspace, modal editor, or Teams tab.
- Automatic assignment below the confidence gate.
- Assigning an identity outside the eligible subset of the 12-person researched QE candidate universe.
- Treating Jira's sparse historical `QA Owner` field as ground truth.
- Online learning or automatically changing prompts/rules from unreviewed outcomes.

## Information architecture

The page has three routes or top-level views under the same service:

1. **Live triage** — the default table and action surface.
2. **End-of-day summary** — the current reporting window's movement, outcomes, operators, and health.
3. **Audit journal** — append-only operational events and Jira write receipts, with filtering by issue, event type, operator, and time.

All views use the title **Customer Defect Triage** and show Jira freshness. The header also contains the required **Recorded operator** control described below. The UI never labels the product or a category “Customer Attention,” “Escalated Customer Defects,” or “In queue.”

## Live triage view

### Versioned classification policy

One reviewed policy version owns every membership decision. It uses Jira field IDs for logic and validates their catalog names at startup:

```text
customer defect :=
  issuetype = Defect
  AND status.statusCategory.key != "done"
  AND affectedCustomers (customfield_10355) is not empty
  AND project.key IN (BCFR, BCED, BCDA, BCVE, BCIN)

escalated := executiveEscalation (customfield_10126).value == "Yes"

unscheduled :=
  release (customfield_10422) is null
  OR release.name == "Unscheduled"

supportOnly :=
  comments.length > 0
  AND every comment.author.accountId belongs to the policy's approved,
      active supportActorAccountIds allowlist

in triage := customer defect AND (escalated OR (unscheduled AND supportOnly))
```

`open` therefore means `status.statusCategory.key != "done"`, not a display-name allowlist. A zero-comment defect does not satisfy `supportOnly`. Escalation bypasses `supportOnly`. The approved support identity is configured by Jira account ID; an empty, ambiguous, or inactive allowlist fails the unscheduled branch closed. Tests use sanitized fixtures for every predicate branch and startup rejects a field catalog mismatch.

### Jira source record contract

The versioned source contract uses stable field IDs for logic and catalog names only for startup validation. It is grounded by the sanitized read-only research artifact at [`fcb5bf13:docs/research/customer-defect-jira-contracts.md`](https://github.com/xuyin_mstr/qa-skills/blob/fcb5bf13d01d9a1ba41ef10f9b196d77b19304ea/docs/research/customer-defect-jira-contracts.md).

| Domain value | Catalog name | Field ID | Required normalized shape |
|---|---|---|---|
| Project | Project | `project` | `{id, key, name, projectTypeKey}` |
| Jira assignee | Assignee | `assignee` | User object or `null`; account ID is identity and display name is presentation only |
| Affected customers | Affected Customers | `customfield_10355` | ADF document or `null`; sanitize before model or disk use |
| Priority | Priority | `priority` | `{id, name}` plus bounded presentation metadata |
| ServiceNow case | ServiceNow Case | `customfield_10454` | ADF document or `null`; case identifiers are sensitive |
| ServiceNow-status candidate | Case Status | `customfield_10128` | Single-select `{id, value}` or `null`; do not label it ServiceNow status until the pending semantic approval is recorded |
| Release | Release | `customfield_10422` | Version object or `null`; preserve `id`, `name`, `released`, and `archived` |
| Latest status | Latest Status | `customfield_10050` | ADF document or `null`; sanitize before persistence |
| Jira status | Status | `status` | `{id, name, statusCategory}`; lifecycle logic uses `statusCategory.key` |
| Escalation | Executive Escalation | `customfield_10126` | Single-select `{id, value}` or `null`; escalated means `value === "Yes"` |

The broad Jira query is intentionally wider than final triage because JQL cannot prove comment-author provenance:

```jql
issuetype = Defect
AND statusCategory != Done
AND cf[10355] IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
AND (
  cf[10126] = "Yes"
  OR cf[10422] = "Unscheduled"
  OR cf[10422] IS EMPTY
)
ORDER BY updated ASC, key ASC
```

The pure `supportOnly` reduction is applied only after every comment page is hydrated. `BCEN` and `BHDE` are intentionally absent from this revised query. The runtime contract stores its own version and field-catalog validation evidence; the point-in-time counts in the research artifact are reconciliation evidence, not production thresholds.

Every source-record v2 comment is also a body-free identity fact: issue key, comment ID, author `accountId` or explicit missing-identity state, created/updated timestamp, Jira/source revision, source-policy version, as-of cutoff, and lifecycle generation. Stage 2 carries those facts through observation manifest/result/resume and consolidation without adding comment bodies, display names, or email addresses. Stage 4 joins them to the separately approved roster version/hash and records the matched roster identity and derivation reason `roster_comment`. Bounded sanitized excerpts needed by other observation or presentation contracts remain separate artifacts and cannot be used as QE identity evidence.

### Status summaries

The top strip contains exactly four summaries:

| Summary | Definition |
|---|---|
| Escalated | Open defects with the approved escalation field/value. |
| Unscheduled · AI proposed | Open untouched-unscheduled defects, excluding escalated defects, with an accepted proposal at or above the calibrated gate. |
| Unscheduled · Needs human review | Open untouched-unscheduled defects, excluding escalated defects, without an accepted proposal. This includes below-gate, invalid, conflicting, missing-roster, and budget-limited outcomes. |
| No progress ≥14 days | Cross-cutting count whose `lastMeaningfulProgressAt` is at least 14×24 hours old; it may overlap any prior category. |

An issue that is both escalated and untouched-unscheduled appears under **Escalated**, remains visible in the table, and has no AI proposal or ordinary assignment action. Its policy state is `qe_poc_not_applicable_policy_exception`.

### Filters

The live view provides:

- free-text search across Jira key, company, summary, current assignee, and latest sanitized comment;
- project filter;
- priority filter;
- Jira status filter;
- last-update date filter.
- Processing filter with `Live rows`, `Processed by QE`, `No QE processing observed`, and `Unresolved` states.

Filters combine with logical AND. Selection is encoded in the URL query string so the view can be bookmarked and linked. Jira links open the issue in a new browser tab using the configured Jira base URL and issue key.

The default `Live rows` scope remains active triage plus retained recent/reconciliation rows. Selecting a processing state searches the complete current five-project source projection, including source-valid issues that are not active triage, and labels those rows `Not active triage`. `Processed by QE` is derived as `processedBy.length > 0`; `No QE processing observed` requires `processedBy.length === 0 && processingEvidenceStatus === "complete"`; unresolved rows enter neither result. A separate processing aggregate reports processed, no-processing-observed, unresolved, and multi-QE counts and is not a fifth active-triage summary.

### Table columns

Every visible row contains:

| Column | Content |
|---|---|
| Issue / company | Jira key link, affected company name, sanitized summary, and operational category. |
| Priority / status | Jira priority, current Jira workflow status, processing-evidence status, and body-free `processedBy` identities/reasons with evidence detail available. |
| Current assignee | Jira assignee display name and owning team when known. After a confirmed page action, also show the human-action provenance described below. |
| Latest comment | Latest sanitized comment excerpt, author display name, and timestamp; otherwise `No comments yet` plus creation date. |
| Last update | Jira `updated` timestamp rendered in the viewer's locale with an exact timestamp available to assistive text or hover. |
| AI proposal | Rostered QE display name and calibrated confidence, or an explicit no-proposal reason. |
| Action | Roster-constrained QE selector, conditional structured override-reason selector, and **Assign & comment** button when policy permits. |

The default sort is priority descending, then oldest meaningful progress, then Jira key. The UI must visually distinguish escalated, accepted-proposal, needs-human-review, and no-progress states without relying on color alone.

### Recent-assignment retention

A service-authored assignment comment is not a support comment. An unscheduled-only issue therefore stops satisfying `supportOnly` after a successful dashboard assignment and exits active triage membership. It does not disappear from the operator's table.

The same table retains it as **Recently human assigned** or **Recently human reassigned** until both conditions are true:

1. at least 24 hours have elapsed since the latest confirmed assignment/reassignment; and
2. both a successful Teams summary and a successful Feishu summary have included that logical action, proven by per-channel inclusion receipts.

For an unscheduled-only issue, presentation precedence changes as soon as Jira reread observes either remote write—the selected assignee or the service comment—or whenever an unresolved command otherwise causes the source predicate to exit. `Assignment reconciliation` or the completed recent-assignment state then supersedes its source-predicate category. The row is excluded from all four active-triage summaries, including **No progress ≥14 days**, and is not notification-eligible as a new attention item. Only while neither write is observed and the source predicate still holds does it remain in its prior active category. An unresolved assignment/comment reconciliation state remains visible regardless of age. Escalated rows remain active during either partial-write state.

Retained rows remain searchable; the status filter includes **Assignment reconciliation** and **Recently assigned**. Their row keeps the Jira state, assignee, latest comment, original proposal comparison, provenance, and correction action. After retention ends, the issue remains available in the end-of-day history and audit journal. If it later satisfies the triage predicate again, a new lifecycle generation returns it to an active category.

An escalated issue remains an active **Escalated** row after assignment because escalation bypasses `supportOnly`; it gains the assignment provenance without moving into the recent-only category.

### Latest comment boundary

The browser receives only the sanitized excerpt needed for the table, not the complete raw Jira comment body. The excerpt is capped in the projection and truncated visually without losing the author or timestamp. Description and comment sanitization occurs before persistence or rendering.

## Assignment and comment workflow

### Recorded operator on an unauthenticated page

Read-only browsing does not require an operator. Before any assignment, reassignment, or audit-comment recovery action, the page requires a **Recorded operator** selection in the global header.

The selector is populated from a reviewed, versioned operator directory. It may contain the approved QE identities plus explicitly approved triage leads; it is separate from the narrower issue-eligible assignee roster. Options use Jira account ID as the stable value and server-derived display name for presentation. Arbitrary free text is not accepted.

The browser stores only the selected operator account ID and operator-directory version under a namespaced local-storage key such as `customer-defect-triage.recorded-operator.v1`. On load it resolves the current display name from the server. If the account is removed, disabled, or absent from the current directory version, the browser clears the selection for new commands and requires a new one. The server never trusts a browser-supplied display name.

Before mutation, the row shows `Recording this action as <display name>`. The mutation button remains disabled until an operator is selected. The operator may deliberately change the global selection before submitting an action.

Every command and resulting Jira comment records:

```json
{
  "recordedOperatorAccountId": "jira-account-id",
  "recordedOperatorName": "server-derived display name",
  "operatorDirectoryVersion": "version-id",
  "operatorSource": "self_selected",
  "operatorVerified": false
}
```

The Jira comment renders this as `Recorded operator: <name> (self-selected; unauthenticated)`. The page, audit journal, and summary use **Recorded operator** consistently. They never say `performed by`, `assigned by`, or `authenticated user`.

The selected operator is attribution metadata only. It cannot establish `processedBy`, change proposal correctness, grant assignee eligibility, or authorize an otherwise prohibited action. Any routable client can select another directory member, so this design provides constrained, honest attribution—not identity proof.

Current enabled-directory membership is validated only when creating a new command. At creation, the server persists an immutable operator snapshot containing account ID, server-derived display name, directory version, source, and `verified: false`. A retry/resume of the same command loads that snapshot, preserves the originally bound operator, and rejects substitution under the same command ID even if the directory later removes or disables the person. This lets reconciliation finish without treating historical attribution as current authorization. The retry control remains available from the command state and does not require the browser's current global selector to match. A reassignment or explicit recovery is a new command and must bind an enabled operator from the current directory version.

An audit-comment recovery preserves two distinct roles. The original command's operator snapshot remains the assignment provenance shown in the badge and logical movement. The recovery command records a separate `repairRecordedOperator` snapshot. Its Jira recovery comment includes both `Original recorded operator` and `Repair recorded operator`; the browser audit detail shows the repair as child evidence beneath the original movement. Recovery, a late original marker, and receipt reconciliation never replace the original attribution or create another assignment movement. A reassignment remains a separate movement attributed to its own newly selected operator.

Recorded operator names appear in browser end-of-day detail, the audit journal, and structured Jira evidence. Routine Teams and Feishu summaries remain aggregate/source-only and omit individual operator names, consistent with the no-mentions/no-individuals notification policy.

### Eligibility

The 12 user-supplied identities are a researched candidate universe, not automatically an assignment roster: `yaolli`, `xuyin`, `pchen`, `sxiong`, `lizhu`, `shuanwang`, `xuezhang`, `bxu`, `yatong`, `yihu`, `miyan`, and `bizhu`. Their exact active Jira identities and mapping caveats are grounded by [`ec9ac8ec:docs/research/customer-defect-qe-history.md`](https://github.com/xuyin_mstr/qa-skills/blob/ec9ac8ec660de17cfac3455635e16e3ff577aa6b/docs/research/customer-defect-qe-history.md). The runtime roster registry records a content-derived version and each approved Jira account ID; the canonical page spec does not duplicate those opaque IDs.

A reviewed, versioned roster policy separately records each account's `eligible` flag, effective interval, team/domain, manager restriction, and availability restriction. The selector and proposal engine contain only candidates eligible for the issue under the active policy version. The server revalidates the submitted account ID and policy version; browser options are not a security boundary. The workflow fails closed until the roster policy is explicitly approved, so an active Jira account alone never proves assignability.

Assignment is available for:

- an accepted AI proposal;
- a needs-human-review row after a human selects a rostered QE;
- an escalated-only row after a human selects a rostered QE;
- a retained recent-assignment row when a different eligible QE is deliberately selected for reassignment.

Assignment is disabled for the escalated-plus-unscheduled policy exception and for closed or stale projections that no longer match Jira.

### Command contract

Clicking **Assign & comment** sends a same-origin command containing:

- issue key;
- selected QE Jira account ID;
- expected source revision or Jira `updated` value;
- the proposal-decision fingerprint rendered by the page, including for a no-proposal decision;
- `overrideReason` when the selected QE differs from the accepted origin proposal; otherwise `null`;
- recorded operator Jira account ID and operator-directory version selected by the local workflow;
- a client-generated command ID used as the idempotency key.

Because application authentication was explicitly removed, the operator selection is audit metadata, not a verified identity. For a new command, the server validates the account ID and directory version, derives and freezes the operator snapshot, and rejects an absent/ineligible selection. A resume validates the immutable command binding rather than current directory eligibility. For an initial assignment, the server derives `proposedQePOC`, `proposalSource`, and `proposalConfidence` from the persisted decision artifact matching the submitted proposal-decision fingerprint and current issue fingerprint. A no-proposal or policy-exception artifact also has a fingerprint. The server rejects a missing or mismatched fingerprint and never trusts client-supplied proposal or operator display values for Jira comments or correctness data.

When the selected QE differs from an accepted origin proposal, the page requires one of `domain_mismatch`, `availability`, `capacity`, `incorrect_team`, or `other` before enabling the command. The server independently derives whether the command is an override and enforces the enum. A matching selection or a human selection with no accepted proposal must submit `overrideReason: null`; a non-null reason in either case is invalid. V1 has no free-text override field.

A reassignment uses `actionKind: "reassign"`, a fresh expected Jira revision, the prior completed assignment command ID, its immutable `originProposalDecisionRef`, and the same conditional override-reason rule against that origin proposal. The server verifies the command chain and derives the original proposal from that retained artifact; it does not require the historical proposal fingerprint to equal the post-assignment issue fingerprint. All corrections for the lifecycle generation continue to evaluate correctness against that one original proposal. A reassignment cannot replace or rewrite the origin proposal artifact.

### Durable command identity and serialization

Before any Jira call, the service creates a durable command record keyed by the globally unique command ID. The immutable request payload hash binds issue key, action kind, selected account ID, expected source revision, active roster-policy version, recorded operator account ID/operator-directory version, normalized `overrideReason`, and either the initial proposal-decision fingerprint or the reassignment's prior-command/origin-proposal references. Reuse of the ID with a different hash returns `409 Conflict`; reuse with the same hash resumes the existing command.

Commands acquire an exclusive per-issue lease before reconciliation or mutation. Lease acquisition uses an atomic create operation and records a fencing token, process identity, process start time, and renewable heartbeat. A live owner renews the lease; elapsed time alone never permits takeover. A new writer may normally take ownership only after the host proves the recorded process instance is dead and the command has no unresolved remote write. It must validate its fence immediately before each write. Different command IDs for the same issue therefore serialize. The command ledger is flushed to disk before each remote write.

If the prior process died after persisting `remote_write_started` but before a definitive receipt, no new writer receives automatic mutation authority for that step. A recovery worker performs read-only Jira reconciliation. An assignment update is an idempotent set-to-account operation and may be resumed only after the dead process is proven unable to continue and Jira reads establish the selected account is absent. An uncertain comment-create is never automatically attempted a second time.

The comment command becomes terminal-partial `assigned_comment_unconfirmed` after the request deadline has elapsed and two complete comment hydrations, separated by one normal reconciliation interval, observe no marker. This is the sole exception to the normal no-takeover invariant: the transition durably marks the original command non-resumable, revokes its local mutation authority and fence, records the accepted risk that Jira may still deliver its already-sent comment late, releases the per-issue lease, and preserves the original immutable payload, payload hash, and command ID. No retry or unrelated command may inherit the revoked authority. It does not count as a completed assignment comment.

The page may then offer **Repair audit comment**, an explicit human-triggered recovery—not an automatic retry. Only this linked recovery operation may cross the terminal-partial exception. It creates a new recovery command ID bound to the original command ID/payload hash, records the unverified operator label, acquires a fresh per-issue lease with a new fence, rereads Jira, and refuses to proceed if the selected assignee or original payload no longer matches. If the original marker is now present, it completes by recognition without a write. Otherwise the configured Jira service account makes one at-most-once comment using marker `customer-defect-triage/assignment-recovery/v1`, `supersedesCommandId`, and the preserved original assignment facts; the recovery command itself has no permission to change Jira assignee.

If the original comment appears after a recovery comment, the reducer groups both markers under the original command ID, reports one logical assignment/comment completion, and emits `late_original_after_recovery` health evidence with both Jira comment IDs. It never counts the proposal, assignment, processedBy outcome, or operator action twice. The UI discloses that two physical audit comments exist. A recovery write with an uncertain response is not recoverable by another comment write and remains terminal-partial for manual Jira inspection.

### Jira mutation sequence

For a new command, the server-side handler performs one bounded orchestration:

1. validate the request, roster membership, policy eligibility, and source revision;
2. persist `requested` with the immutable payload hash;
3. acquire the per-issue lease and reread Jira;
4. reject an unrelated stale source revision with `409 Conflict` before the first mutation;
5. persist the pre-write Jira revision and observed assignee/comment-marker state;
6. update Jira assignee only when the selected account is not already observed, then persist the resulting receipt/revision or uncertainty before continuing;
7. search all hydrated Jira comments for the command marker; add the structured comment only when no valid marker exists, then persist its receipt or uncertainty;
8. reread Jira until the selected assignee and exactly one valid comment marker are observed or the reconciliation deadline expires;
9. persist the terminal or uncertain state, release the lease, and publish projections from the new journal high-water mark.

The normal structured comment uses marker `customer-defect-triage/assignment/v1` and records the command ID, action kind, recorded operator, prior assignee account ID, selected QE account ID, origin proposal identity/source/confidence derived by the server, normalized override reason or `human_selected_no_proposal`, origin proposal-decision reference, prior completed command ID when reassigned, roster-policy version, page timestamp, and a human-readable explanation. It contains no credentials or local paths. A valid normal or recovery marker must be authored by the configured Jira service account and match its durable local command payload; arbitrary lookalike comments are ignored.

### Partial failure and retry

Jira assignment and Jira comment are separate remote writes and cannot be treated as a transaction.

- Every retry first loads the command by ID and reconciles Jira before applying a generic source-revision check. Jira revisions recorded after this command's own write do not make that command stale; any unrelated intervening change does.
- If neither write is observed, the command is retryable with the same command ID after reconciliation.
- If assignment succeeds and comment creation returns a definitive no-write failure, the page shows **Assigned · comment retry required**. A retry uses the same command ID, recognizes the recorded/observed assignee write, checks for the marker, and performs only the missing comment write.
- If the comment succeeds but the assignee is not the selected QE, the page shows **Commented · assignment reconciliation required** and does not mark the action complete.
- If both are observed, the action is complete exactly once even if the browser retries.
- If Jira changed since the row was loaded, return `409`, refresh the row, and require the operator to review the new state.
- Timeouts and uncertain responses are recorded as `outcome_uncertain`; the service releases no second write until Jira has been reconciled. The marker search always precedes comment creation, including after process restart. A comment write with an uncertain outcome is at-most-once and has no automatic retry, even when the marker is still absent. Only the separately identified, human-triggered recovery command above may create a repair marker.

Buttons disable while a command is pending. Success is not optimistic: the row changes only after Jira reread confirms the authoritative state.

### Post-action dashboard state

The row exposes the action lifecycle rather than disappearing or silently looking like an ordinary Jira assignment:

| Reconciled state | Dashboard presentation |
|---|---|
| No operator selected | Disable mutation buttons and show `Select a recorded operator to continue`. |
| Request submitted | Disable operator, assignee selector, and button for that command; show `Assigning in Jira…`. |
| Assignee observed, comment pending | Show the new current assignee plus `Human action pending · comment not confirmed`. |
| Assignee and comment observed | Show a **Human assigned** workflow-provenance badge beneath the current assignee, followed by `Recorded operator: <label> · <time>`. |
| Comment outcome uncertain | Show `Human assigned · audit comment unconfirmed` and the reconciliation/repair action; never show full success. |
| Stale/conflict/failure before assignment | Keep the prior assignee and show the row-level error with **Refresh**. |

Because the page has no authentication, **Human assigned** is a workflow-intent label: it means the service processed an assignment command designed for a human-operated dashboard. It does not prove that a human initiated the HTTP request. The operator name remains an unverified recorded label. The page must not say `Assigned by <person>` or imply authenticated attribution.

The AI proposal remains visible after assignment so the outcome is explainable:

- selected QE equals the proposal: `AI proposed · Human assigned`; correctness remains pending until qualifying evidence adds that account ID to `processedBy`;
- selected QE differs from the proposal: `Human assigned a different QE`; the original proposal and confidence remain visible, while correctness remains pending until terminal processing evidence is complete;
- no accepted proposal existed: `Human selected · No AI proposal`; proposal correctness remains null.

After success, the primary button reads **Assigned** and is disabled for the current selection. Choosing a different eligible QE changes the explicit action to **Reassign & comment**. A confirmed reassignment replaces the badge with **Human reassigned**, keeps the latest recorded operator/time visible, and creates a new auditable command/comment rather than editing the prior event.

## Proposal, processedBy, and correctness

### Proposal states

The proposal pipeline produces one of:

- `accepted` — calibrated confidence is at least `0.90` and the accepted set's one-sided 95% lower precision bound is at least `0.85`;
- `human_review_required` — no accepted proposal because of low confidence, conflict, invalid output, non-roster output, missing evidence, or run budget;
- `qe_poc_not_applicable_policy_exception` — escalated-plus-unscheduled overlap;
- `pending` — the scheduled orchestrator has not produced an outcome for the current issue fingerprint.

Only `accepted` has a non-null `proposedQePOC`. Confidence remains visible for a rejected below-gate ranking when it exists, with wording such as `No proposal · 62% < 90% gate`.

### Jira-derived processors and assignment

Jira is the single source of truth for both `currentAssignee` and `processedBy`, but they answer different questions. `currentAssignee` is one Jira user or `null`; `processedBy` is an array of zero or more distinct rostered QE identities with qualifying processing evidence.

Qualifying evidence includes an ordinary comment authored by an account eligible under the approved QE roster at the comment timestamp, plus roster-authored meaningful Jira work or closure events defined by the versioned processor policy. Passive assignment, a dashboard selection, and the service-authored assignment/audit marker do not establish processing. After **Assign & comment**, the selected QE appears as `assignmentCommand.selectedAccountId` while pending and as `currentAssignee` only after Jira reread confirms the assignee write. The QE enters `processedBy` only after later qualifying evidence.

Each `processedBy` member records exact `accountId`, first/last processed timestamps, sorted unique reasons, roster-policy version/hash, and body-free evidence references. Repeated evidence from one QE updates that member's evidence range without adding another member. Evidence from multiple QEs preserves every identity; it is not a conflict. Ordering is deterministic by first processed timestamp and then account ID.

Roster eligibility uses exact Jira `accountId`, the approved policy's half-open interval `[effectiveFrom, effectiveTo)`, and issue restrictions at the evidence timestamp. Complete body-free evidence with no valid match produces `processedBy: []` and `processingEvidenceStatus: complete`. A stale or missing roster approval, identity-less evidence that prevents a complete negative conclusion, or incomplete hydration produces `processingEvidenceStatus: unresolved`; an unresolved empty list is not interpreted as “not processed.”

`BCDA-10700` is the acceptance example: its 16 body-free comment facts and `membershipReason: not_triage_eligible` remain unchanged. Once Stage 4 proves one or more comment authors were roster-eligible at their timestamps, those distinct identities appear in `processedBy` with reason `roster_comment`; the issue contributes once to the overall processed count, once per distinct QE to per-QE statistics, and appears through the processing dashboard filter without entering an active-triage summary.

Three designs were compared. The approved `processedBy[]` model removes the redundant stored boolean while preserving all contributing QEs. A single winning processor was rejected because it discards collaboration; retaining both a processed flag and `processedBy[]` was rejected because the flag is derivable. Assignment remains separate because assigning someone is not evidence that they processed the issue.

Reviewed proposal/outcome records feed offline, versioned improvement of deterministic rules, prompts, calibration, and ranking. Production never self-trains from an unreviewed event.

## Observability, audit, and improvement contract

### Linked independent evidence streams

The workflow uses linked, independently written evidence streams rather than one universal audit log:

- `trace.jsonl` records invocation, stage, step, declared input/output, model-dispatch/resume, and gate evidence using the shared repository trace contract;
- `cost_events.jsonl` independently records lifecycle and resource measurements and remains the completeness gate's execution oracle;
- writer-owned domain journals record proposal decisions, `processedBy` measurements, human overrides, Jira commands and receipts, delivery evidence, and retention actions;
- immutable run reports join the streams and state the exact journal high-water marks used to build each projection and metric.

The common join identifiers are `runId`, `modelCallId`, `proposalDecisionId`, `issueFingerprint`, `lifecycleGeneration`, `commandId`, and `versionBundleId`. Every durable record has a schema version, checksum, writer identity, and timestamp. A missing stream cannot be inferred from another stream, and no report treats the trace as evidence that the trace itself was complete.

### Version bundle

Every run and proposal decision references an immutable version bundle containing:

```json
{
  "codeRevision": "git-commit",
  "phaseManifestVersion": "version-id",
  "traceContractVersion": "version-id-or-content-hash",
  "costEventContractVersion": "version-id-or-content-hash",
  "domainJournalContractVersions": { "journal-name": "version-id-or-content-hash" },
  "runReportSchemaVersion": "version-id",
  "sourcePolicyVersion": "version-id",
  "classificationRuleVersion": "version-id",
  "deterministicAssignmentRuleVersion": "version-id",
  "rosterPolicyVersion": "version-id",
  "operatorDirectoryVersion": "version-id",
  "promptTemplate": { "id": "template-id", "sha256": "sha256" },
  "outputSchemaVersion": "version-id",
  "modelPolicy": {
    "version": "version-id",
    "provider": "codex",
    "requestedModel": "gpt-5.6-terra",
    "observedModel": "model-reported-or-null",
    "reasoningLevel": "medium"
  },
  "calibrationDatasetVersion": "version-id",
  "confidenceTransformVersion": "version-id",
  "thresholdPolicyVersion": "version-id",
  "budgetPolicyVersion": "version-id",
  "groundTruthReducerVersion": "version-id",
  "redactionProfileVersion": "version-id",
  "rateCardVersion": "version-id"
}
```

The canonical bytes are hashed to produce `versionBundleId`; individual records may reference that ID rather than duplicate the bundle. Requested and observed model identity are never collapsed. A behavior-affecting provider, model, reasoning, prompt, output-schema, rule, calibration, threshold, or budget change creates a new evaluation cohort. Trace/cost/journal/report contract versions remain bound to every record even when their change is representational rather than behavioral. Codex and Claude Code remain separately versioned and calibrated, with no automatic cross-provider fallback.

### Time, token, and estimated cost evidence

Each dispatch attempt records:

- `queuedMs` from manifest publication to outer-orchestrator dispatch;
- `executionElapsedMs` from dispatch to model receipt when observable;
- `resumeElapsedMs` from receipt to successful workflow resume;
- `totalElapsedMs` across the complete classification boundary;
- measured `inputTokens`, `cachedInputTokens`, `outputTokens`, and `reasoningTokens` when the execution receipt reports them;
- `tokenMeasurementSource`, with an explicit unmeasurable reason instead of an invented zero;
- `estimatedInputCostUsd`, `estimatedOutputCostUsd`, and `estimatedApiEquivalentUsd` only when the required measured token classes and a matching rate card exist;
- rate-card provider/model/version, currency, effective date, and calculation timestamp;
- `billedCostUsd`, which remains `null` unless an authoritative billed amount exists.

The versioned rate card declares `tokensPerUnit`, non-cached input, cached-input, output, and separately billed reasoning rates plus `inputTokenSemantics` and `reasoningTokenSemantics`. When the provider receipt defines cached input as a subset of total input:

```text
uncachedInputTokens := inputTokens - cachedInputTokens
estimatedInputCostUsd :=
  (uncachedInputTokens * inputUsdPerUnit
   + cachedInputTokens * cachedInputUsdPerUnit) / tokensPerUnit

estimatedOutputCostUsd :=
  (outputTokens * outputUsdPerUnit
   + separatelyBillableReasoningTokens * reasoningUsdPerUnit) / tokensPerUnit

estimatedApiEquivalentUsd := estimatedInputCostUsd + estimatedOutputCostUsd
```

`separatelyBillableReasoningTokens` is zero when the provider contract says reasoning is already included in `outputTokens`; it equals the reported reasoning count only when the provider and rate card both define a separate class. Missing class semantics, missing required counts/rates, negative normalized counts, or a provider/model mismatch makes the affected estimate `null` with a reason. The workflow never guesses a discount or double-counts cached/reasoning tokens.

Retries are separate attempts with separate time, token, and estimate records. Reports also total them per logical proposal decision, run, day, and month. Measured usage, API-equivalent estimates, authoritative billed amounts, and unavailable values remain visibly distinct. Subscription-backed execution is never presented as per-request API spend.

Sanitized prompt inputs and validated structured model outputs are detailed 90-day artifacts. Longer-lived proposal records retain hashes, the version bundle, and the resulting decision rather than prompt or Jira text.

### Versioned execution budgets

The approved production budget policy is:

| Limit | Contract |
|---|---|
| Approximate prompt ceiling | 12,000 tokens before dispatch |
| Structured response ceiling | 2,000 tokens |
| Attempts | One initial dispatch plus at most one transient-failure retry per material issue fingerprint and version bundle |
| Timeout | 120 seconds per attempt and 250 seconds total across the logical classification |
| Classification caps | 25 per run, 100 per Asia/Shanghai calendar day, and 2,000 per Asia/Shanghai calendar month |
| Historical backfill/training | Separate explicitly launched budget and counters; never consumes or borrows the production caps |

One logical classification reserves one run/day/month slot before its first dispatch. Its one permitted retry does not consume another classification slot, but it has a separate attempt, time, and token/cost record. A reused decision for the same issue fingerprint and version bundle consumes no new slot. Failed or abandoned reservations are not silently returned; reconciliation must either associate them with the durable decision or record a terminal budget-accounting failure. Crossing any prompt, response, attempt, timeout, run, day, or month boundary produces `human_review_required` with the exact limit reason. Boundary checks and counters are deterministic, versioned, and persisted before dispatch.

### Proposal, confidence, abstention, and override evidence

Every proposal-applicable material issue fingerprint produces exactly one terminal proposal-decision record for a version bundle. A policy-version change may produce a new decision even when the Jira fingerprint is unchanged; an unchanged fingerprint and version bundle reuses the existing decision.

The record contains the issue key, lifecycle generation, sanitized evidence references and hashes, deterministic rule results, ranked eligible candidate account IDs and raw ranking scores, calibrated confidence, the `0.90` threshold comparison, accepted-set lower-bound evidence, and terminal disposition. Raw ranking scores are never labeled as calibrated probabilities.

Terminal abstention reasons are enumerated, including deterministic conflict, below threshold, invalid structured output, non-roster output, missing evidence, provider/model mismatch, timeout, transient failure exhausted, and run/day/month budget exhaustion. The escalated-plus-unscheduled exception remains a separate non-applicable disposition rather than an abstention.

When a completed human command selects a QE different from an accepted proposal, it links the immutable origin proposal and records one required structured override reason: `domain_mismatch`, `availability`, `capacity`, `incorrect_team`, or `other`. V1 does not require or persist a free-text override explanation. A human selection when no accepted proposal exists is recorded as `human_selected_no_proposal`, not as an override. The immutable recorded-operator snapshot remains attribution evidence only and does not establish the override's truth.

### Jira mutation receipts

Every assignment, reassignment, and repair command owns append-only receipts linked to its command and origin proposal. Receipts record:

- immutable request hash, action kind, attempt, fence, and timing;
- pre-write Jira revision and observed assignee/comment state;
- assignee-write started/definitive/uncertain status and selected versus observed account IDs;
- comment-write started/definitive/uncertain status, marker, payload hash, observed Jira comment ID, and service-author account ID;
- bounded Jira status metadata, reread revisions, reconciliation attempts, recovery linkage, and late-original evidence;
- terminal state and the exact evidence that permits or forbids another write.

Receipts never contain raw HTTP headers, credentials, auth tokens, or Jira response bodies. A request acceptance or HTTP success alone is not a completion receipt. The command becomes complete only after Jira reread confirms the selected assignee and the valid normal or linked recovery marker under the approved partial-write state machine.

### `processedBy` and proposal-correctness measurement

Every ground-truth reduction appends an as-of processing measurement rather than rewriting a prior one. It contains issue key, lifecycle generation, the complete `processedBy` array, `processingEvidenceStatus`, reducer and roster-policy versions, Jira/source revision, as-of cutoff, body-free evidence references, and decision timestamp. A later Jira correction appends a new measurement. Reports name the exact as-of cutoff they use.

The ledger never stores comment bodies. Overall statistics count a processed issue once per `(issueKey, lifecycleGeneration, asOfCutoff)` when `processedBy.length > 0`; per-QE statistics count that issue once for each distinct account in the array. Repeated evidence never double-counts an issue/QE pair. `multiQeProcessedCount` reports lifecycle generations with more than one processor, and unresolved empty arrays enter neither the processed nor no-processing-observed denominator.

For one accepted origin proposal within a lifecycle generation:

```text
proposalCorrectness :=
  true   when proposedQePOC.accountId appears in processedBy
  false  when terminal processing evidence is complete, processedBy is non-empty,
         and proposedQePOC.accountId does not appear in processedBy
  null   while processedBy is empty or processingEvidenceStatus is unresolved
```

Abstained, policy-exception, and human-selected-with-no-proposal cases are not part of the correctness denominator. Reports publish these explicit measurements:

- `proposalAccuracy = correct accepted proposals / correctness-decided accepted proposals`;
- `pendingCorrectnessCount = accepted proposals without a terminal non-empty processedBy result`;
- `acceptedProposalCoverage = accepted decisions / proposal-applicable terminal decisions`;
- `abstentionRate = human-review-required decisions / proposal-applicable terminal decisions`;
- `overrideRate = completed commands that changed an accepted proposal / completed commands with an accepted proposal`;
- `assignmentProcessorCoverage = completed logical assignment commands whose selected QE later appears in processedBy / completed logical assignment commands`;
- `processedIssueCount = distinct lifecycle generations with processedBy.length > 0`, `processingUnresolvedCount = distinct lifecycle generations with processingEvidenceStatus === "unresolved"`, and `multiQeProcessedCount = distinct lifecycle generations with processedBy.length > 1`;
- empirical correctness and the one-sided 95% lower precision bound by calibrated confidence band.

A zero denominator produces `null`, never zero percent. Metrics expose sample size and are grouped by version bundle, provider/model, project, team, confidence band, and evaluation cohort. Materially different version bundles are never silently pooled. Headline accuracy excludes incomplete runs and reports pending/conflict counts beside the decided denominator.

### Non-circular completeness gate

A finished run passes observability completeness only when an independent gate reconciles the fixed phase manifest and `cost_events.jsonl` against the trace and domain journals. It verifies:

1. every started phase has a terminal lifecycle record;
2. every declared artifact exists and matches its recorded hash;
3. every model dispatch has a manifest, receipt or explicit terminal failure, validated-output status, and time/token evidence or an explicit unmeasurable reason;
4. every proposal-applicable material fingerprint has one terminal proposal or abstention decision;
5. every Jira mutation has durable phase receipts and a reconciled terminal or uncertain state;
6. every published projection and report identifies exact journal high-water marks.

The gate never derives expectations from `trace.jsonl`. An in-progress run is `not_yet_evaluated`, not failed. Abandoned and finalized runs are evaluable. An incomplete run cannot contribute to headline accuracy/calibration metrics or replace the last-known-good projection; its missing evidence appears as degraded operational health.

### Retention and deletion evidence

Retention is tiered from the time an artifact becomes eligible:

| Artifact class | Retention |
|---|---|
| Sanitized detailed trace/cost events, prompt inputs, and structured model outputs | 90 days |
| Proposal/outcome records, human overrides, `processedBy` revisions, Jira receipts, and linked audit evidence | 400 days after lifecycle closure |
| Aggregate reports, version registries, calibration summaries, and deletion manifests | 24 months |
| Unresolved commands, uncertain writes, open lifecycle evidence, and active investigation holds | Until resolved; no time-based deletion |

Policy-driven deletion writes an append-only manifest containing artifact class, eligible date range, counts, and hashes, never deleted content. A hold or unresolved receipt wins over the normal horizon. Disk pressure raises degraded health and may stop new unsafe work, but cannot silently shorten retention or delete the evidence required to reconcile a remote write.

### Redaction boundary

Redaction is allowlist-first, recursive, and applied before persistence. Trace, cost, and evaluation artifacts contain only required Jira keys, stable account IDs where equality or linkage requires them, hashes, counts, enums, timestamps, versions, and measurements. They exclude raw descriptions/comments, affected-customer names, ServiceNow case identifiers, model reasoning text, credentials, authentication files, headers, cookies, and URL query secrets.

Display names remain only in the already approved local operator, Jira-comment, browser-detail, and audit-journal surfaces. They are omitted from cost and evaluation exports and from routine Teams/Feishu summaries. Prompt artifacts contain only the sanitized bounded feature set required by the approved prompt version; review and browser-test evidence uses sanitized fixtures rather than live customer data.

Every persisted artifact records its redaction-profile version. Residual-secret scanning runs before a generation, report, or export is published. A finding quarantines the artifact and fails the relevant completeness gate. Redaction findings retain only category and JSON path, never the removed value.

## End-of-day operational story

The primary summary covers `00:00` through `18:00` Asia/Shanghai every calendar day. The current page may show a live partial window before 18:00; Teams and Feishu summaries freeze the same primary window at delivery time.

An append-only `unsummarizedActions` ledger carries every logical assignment, reassignment, progress movement, and other required delta that completed after 18:00 or missed a prior successful delivery. The next successful summary includes these in a separately labeled **Carried forward since prior summary** section without pretending they occurred in the current `00:00–18:00` window. Teams and Feishu independently write an inclusion receipt for each logical action ID only after confirmed delivery. An action remains eligible for carry-forward on a channel until that channel's receipt exists. Daily aggregates keep primary-window and carried-forward counts separate, while the movement table includes both with exact timestamps.

### Movement cards

Show:

- tickets assigned;
- tickets with meaningful progress updates;
- AI proposals correct as numerator/decided denominator;
- tickets processed by humans;
- source issues with QE processing, plus a separately labeled unresolved count;
- tickets entered and left triage.

Accuracy excludes pending actual outcomes and below-gate cases with no proposal. Every metric includes a tooltip or adjacent definition and reconciles to the detail rows.

### Ticket movement and operator table

Each material movement row contains:

- Jira issue link and company;
- movement type;
- recorded operator or source (`Jira sync`, `scheduled orchestrator`, or a supplied operator label);
- current Jira assignee;
- latest sanitized comment excerpt and author when relevant;
- prior and resulting value for assignments/status/progress transitions;
- event time;
- reconciliation/delivery state when incomplete.

A completed dashboard assignment or reassignment creates one movement row whose source is `Human assigned` or `Human reassigned`. It records the selected QE, prior/current assignee, recorded operator label, origin-proposal comparison, and Jira comment receipt. Retries, late receipts, and recovery markers update the same logical movement rather than creating another movement.

The **Tickets assigned** card counts distinct Jira issue keys with at least one completed assignment or reassignment in the reporting window. Its detail states the number of assignment actions separately, so two valid commands for one issue produce `1 ticket · 2 assignment actions`. The movement table retains one row per completed logical command.

The overall **Human processed** card counts each distinct issue/lifecycle once when `processedBy` is non-empty. The QE matrix counts that issue once in every distinct processor's row, so collaboration is preserved without inflating the overall issue count; repeated comments by one QE do not add another count. Proposal correctness is a separate any-match decision metric keyed by `(issueKey, lifecycleGeneration, originProposalDecisionId)`. Multiple lifecycle generations or origin proposals for the same issue remain separate correctness rows and denominators rather than collapsing to the latest issue state.

### QE proposal and processing matrix

The matrix contains one row per rostered QE with activity plus a total row. Columns are:

- AI proposed;
- correctness decided;
- correct;
- incorrect;
- human processed;
- progress updates.

The view also states pending-correctness, multi-QE processing, and unresolved-evidence counts so a high apparent accuracy or processed total cannot hide collaboration or incomplete evidence. Clicking a count filters the movement table to its contributing issues. Aggregate processed counts include source-valid non-triage issues; per-QE rows include every distinct identity in `processedBy`.

### Operational health

The end-of-day view also reports:

- successful/failed hourly runs and Jira freshness;
- opening/closing totals and category movement;
- 14-day warnings, repeats, acknowledgements, and recoveries;
- Teams and Feishu delivery success, retryable failure, and uncertain delivery, reported separately by channel;
- model dispatch and retry counts, queued/execution/resume/total elapsed time, measured token classes and source, `billedCostUsd` when authoritative, and separately labeled per-proposal/run/day/month API-equivalent estimates with rate-card provenance;
- local artifact root, disk usage, and persistence failures.

When there are no primary-window or carried-forward material deltas, both Teams and Feishu receive their compact 18:00 health summary rather than a zero-content omission.

## Meaningful progress and 14-day state

Each continuous period in which the issue satisfies the triage predicate is a `lifecycleGeneration`. Its `enteredAt` is reconstructed from Jira changelog transitions of status category, affected customers, project, escalation, release, and comment-author membership. For an already-qualifying backfill with no reconstructable entry transition, use the later of issue creation and the earliest retained qualifying Jira event—never the current fetch time. Persist the generation ID and `enteredAt` so rebuilds and restarts cannot reset age. Exiting triage closes the generation; a later re-entry starts a new generation and new baseline.

`lastMeaningfulProgressAt` is the latest of that generation's `enteredAt` or a qualifying event within the generation:

- Jira status or resolution transition;
- Jira assignee or processedBy selection/change;
- reproduction, information-request, or blocker-state transition;
- a concrete human/QE progress comment;
- an accepted automated Jira comment that records concrete progress, reproduction, blocker, or precise information request.

Jira `updated` alone, formatting changes, unchanged model reruns, scheduler fetches, Teams delivery, and warning acknowledgements do not reset the clock.

An issue becomes **No progress ≥14 days** at the first successful hourly run where `now >= lastMeaningfulProgressAt + 14×24h`. Weekend time counts. A qualifying progress event, closure, or triage exit recovers the state.

## Teams entry flow

Teams notifications use `Action.OpenUrl` to open the live page. Delta cards link to a filtered page or Jira issue. The end-of-day Teams card and Feishu message link to the matching summary window.

Ordinary Teams cards are sent only for material deltas; ordinary deltas are not duplicated to Feishu. The scheduled skill runs hourly, all day, every day. The end-of-day summary is sent independently to both Teams and Feishu at 18:00 Asia/Shanghai on weekdays and weekends. Each channel has its own outbox item, dedupe key, delivery attempts, uncertainty state, and retry history; exactly-once logical delivery is enforced per `(summary date, channel)`. Routine summaries do not mention individual users.

## Service and persistence architecture

### Runtime boundary

- `run-once` performs deterministic Jira ingestion, projection work, delta computation, and notification delivery. When a model ranking is required, it writes a versioned spawn manifest and exits at a resumable boundary. The authenticated outer Codex or Claude Code orchestrator dispatches the native agent, writes the strict structured artifact to the manifest's declared output path, and invokes `run-once --resume`. Production Node/shell code validates and consumes the returned artifact but never shells out to `codex`/`claude`, invokes a hosted model API, or automatically switches provider/model.
- `serve` hosts the HTML/CSS/JavaScript, reads projections, exposes health/read endpoints, and performs the approved Jira assignment/comment command.
- Both processes use the same `QA_SKILLS_HOME` on `HANM8031-B.local`.
- `launchd` keeps `serve` alive.
- The server listens on `0.0.0.0:4319`, uses plain HTTP, and permits all routable clients.
- Same-origin browser mutations are required; wildcard CORS is not enabled.
- Runtime startup discovers and reports the current reachable machine address instead of treating `10.197.104.237` or `172.20.0.118` as permanent.

### Stage 1 to Stage 2 promotion trust

Stage 2 does not require the Stage 1 gate commit to equal its current `HEAD`, because the required squash merge and handoff/planning commits legitimately create different descendants. It also never accepts a Stage 1 gate merely because its commit appears somewhere in Git history.

Three promotion approaches were compared. Recapturing Stage 1 at the post-handoff `HEAD` was rejected because it would replace the already approved exact candidate with later time-dependent Jira evidence. Accepting any reachable historical green gate was rejected because it does not bind the reviewed bytes to the promoted integration history. The selected content-addressed seal preserves the original closure while proving exact tree equivalence and every permitted successor commit.

Before any Stage 2 observation or consolidation work, one trust-bootstrap task implements and independently reviews a content-addressed promotion verifier. The resulting promotion seal binds all of the following as one closure:

1. the complete Stage 1 gate result and every schema-declared A1–A5/E1–E2 artifact hash at reviewed candidate `f50a8cc1fa902eff083e6cc6723b79bc869414d3`;
2. candidate tree `cb9f971e2cdeff2732c7da5f1bba7d3b10d7b1af` and squash commit `031023039a9c321b83117abe76f615861ca794cd`, whose tree must be exactly equal;
3. the exact first-parent closeout chain from that squash through handoff `6788cb5f50264d980506e67d6400ed8d5adbbcbe` and the approved docs-only amendment, with every changed path and resulting blob hash recorded and restricted to the handoff, canonical design, and implementation plan;
4. the exact reviewed trust-bootstrap commit/tree, which must be the next first-parent commit and may change only the named promotion verifier, gate wiring, and tests; and
5. the independent approval artifact, seal content hash, protected owner/mode, and exactly-one-seal cardinality.

Seal capture occurs only at the exact trust-bootstrap `HEAD`. Later Stage 2 commits are accepted only when that sealed bootstrap remains on the current first-parent chain, the bound verifier/gate blobs and Stage 1 evidence closure are unchanged, and the approval still hashes to the same seal. Tree mismatch, unexpected closeout path, rewritten ancestry, missing/duplicate/replaced seal, dirty bound path, symlink/out-of-root path, artifact drift, or unapproved seal fails closed. This bootstraps the tested verifier before using the replacement Stage 2 domain-entry gate while preserving an exact, transitive binding to the reviewed Stage 1 bytes.

### Local artifact contract

Everything is stored below:

```text
/Users/xuyin/.qa-skills/output/customer-defect-triage/
```

This includes sanitized source snapshots, normalized and processed records, append-only events, projections, proposal/outcome feedback, Jira mutation receipts, notification outbox and delivery state, run traces, token/cost records, reports, cursors, leases, and stage gates.

The browser never reads partially written files. Authoritative events are immutable writer-owned segment files, so `run-once` and `serve` never append to the same file. `serve` owns command segments; each `run-once` invocation owns its run segment; notification delivery owns per-attempt segments.

One projection publisher at a time holds a global lease with fencing token. It snapshots all segment high-water marks, builds to a temporary generation directory, verifies that no consumed segment changed, atomically publishes a manifest pointing to the new generation, then releases the lease. A competing publisher retries from the new manifest. Expired-lease recovery verifies the recorded process and rebuilds rather than trusting partial output. This prevents an hourly run from overwriting a just-reconciled browser mutation.

Append-only segments use one JSON object per line, schema versioning, command/event IDs, checksums, and flush-before-success semantics. Projection rebuild from Jira plus all committed segments must reproduce the displayed state.

## API surface

The exact path names may follow existing server conventions, but the behavior is fixed:

| Method | Purpose | Result |
|---|---|---|
| `GET /health` | Process, Jira freshness, projection revision, disk status | JSON, no Jira/model/Teams call |
| `GET /api/operators` | Current reviewed operator directory version and enabled options | JSON projection; no arbitrary names |
| `GET /api/triage` | Filtered active plus retained-recent rows and four active-only summary counts | JSON projection |
| `GET /api/summary` | Reporting-window metrics, movement rows, matrix, health | JSON projection |
| `GET /api/journal` | Bounded/filterable audit entries | JSON projection |
| `POST /api/issues/:key/assign` | Assign rostered QE and add structured Jira comment | `200` confirmed, `202` reconciling, `409` stale, validated 4xx, or bounded 5xx |
| `POST /api/issues/:key/repair-assignment-comment` | Explicitly repair one terminal-partial assignment audit comment without changing assignee | Same reconciliation/status contract, with a new recovery command ID |

Read endpoints never invoke Jira, a model, or Teams. Assignment and explicit assignment-comment recovery are the only browser-triggered Jira mutations in this design; recovery cannot change assignee.

Request bodies are JSON, bounded to 16 KiB, and require `Content-Type: application/json` plus a same-origin `Origin` when browsers send it. These checks are defense in depth, not authentication.

## Responsive behavior and accessibility

### Desktop

At 1280 px and wider, all seven table columns are simultaneously visible without horizontal clipping in the representative view. Long comment excerpts truncate within their cell. The end-of-day movement table and QE matrix render side by side when space permits.

### Medium width

Between 621 and 1279 px, rows reorganize into a compact two-line grid. Jira identity, status, current assignee, latest comment, proposal, and action remain visible. The operational panels stack vertically.

### Narrow width

At 620 px and below, each issue becomes a labeled card derived from the same row view model. The latest comment and proposal span the card width; selector and action remain adjacent when they fit and stack otherwise. No required value is hidden merely to fit the screen.

All interactive controls have visible focus states, semantic labels, keyboard operation, and non-color state text. Status and mutation feedback use an ARIA live region. Jira external links are announced as opening a new tab.

## Error presentation

- Stale data shows the last successful Jira sync time and disables mutation when the source revision cannot be trusted.
- Projection/persistence failure keeps the last known good page readable and displays a prominent health banner.
- A row-level Jira action error remains attached to that issue and includes a retry or refresh action appropriate to its reconciled state.
- Model or budget failure never blocks the page; it becomes **Needs human review**.
- Empty filters show a clear zero-result state without changing the four global counts unless the UI explicitly labels them as filtered counts.
- Raw stack traces, credentials, Jira tokens, and unsanitized bodies never reach the browser or journal.

## Testing and acceptance

### Automated

1. Pure classification tests cover all status-summary memberships, including escalated-plus-unscheduled suppression and cross-cutting 14-day overlap.
2. View-model tests prove every required table field, no-comment fallback, Jira URL construction, confidence wording, human-assigned/reassigned provenance, self-selected unauthenticated operator wording, and redaction boundary.
3. Assignment tests prove required operator selection, server-derived immutable operator snapshots, disabled/unknown/directory-version rejection for new commands, successful same-command reconciliation after later directory removal, original-versus-repair operator separation, omission of names from Teams/Feishu summaries, separation from assignee eligibility and processedBy, roster validation, conditional override-reason requiredness/enum/hash/comment binding, rejection of reasons for matching/no-proposal selections, stale-revision rejection, idempotent retries, partial-write reconciliation, no success from HTTP status before Jira reread, terminal-partial uncertainty, explicit recovery, one logical completion when the original marker arrives late, and reassignment against the immutable origin proposal with a fresh Jira revision.
4. Reducer tests prove append-only `processedBy[]` revisions, deterministic account-ID ordering and deduplication, deterministic as-of cutoffs, `processingEvidenceStatus`, separation from `currentAssignee`, and any-match correctness values `true`, `false`, and `null`.
5. Processing-evidence tests prove no roster comment, one roster comment, repeated comments from one QE, comments from multiple QEs, non-roster comments, half-open effective-interval boundaries, issue restrictions, missing account IDs, stale approval, assignment without processing, comment/assignee differences, and a 16-comment `BCDA-10700`-shaped non-triage record. They prove body-free evidence, preserve every distinct qualifying processor, and distinguish complete empty evidence from unresolved evidence.
6. Summary tests reconcile every card/matrix count to contributing events, count distinct assigned issue keys separately from assignment actions, count an issue once overall and once per distinct QE in `processedBy[]`, preserve multi-QE and unresolved denominators, key correctness by `(issueKey, lifecycleGeneration, originProposalDecisionId)`, preserve multiple generations, enforce exact decided/pending/coverage/abstention/override/processor denominators and zero-denominator `null`, exclude pending outcomes from accuracy, and carry post-18:00 or failed-delivery actions until each channel records its own inclusion receipt.
7. HTTP tests cover routes, 16 KiB limit, JSON content type, same-origin mutation, no wildcard CORS, CSP/no-sniff headers, and explicit absence of an authentication requirement.
8. Persistence tests kill/restart between each Jira mutation phase and prove journal replay yields the same safe retry state.
9. Notification tests prove hourly Teams delta dedupe and exactly one 18:00 Asia/Shanghai summary per calendar day and channel (Teams and Feishu), including weekends, with independent retry/uncertainty state.
10. Concurrency tests prove per-issue command serialization, same-ID payload conflict rejection, one comment under concurrent retries, writer-owned event segments, fenced projection publication, and expired-lease recovery.
11. Retention tests prove unscheduled-only rows stay active while neither Jira write is observed, move to the reconciliation/recent overlay when either write is observed or the unresolved command causes predicate exit, are excluded from all four summaries while overlaid, survive until the 24-hour and per-channel inclusion conditions pass, and return only under a new qualifying lifecycle generation. Escalated rows remain active throughout.
12. Observability tests prove stable cross-stream joins, trace/cost/journal/report contract version binding, complete version bundles, requested-versus-observed model identity, calibrated-versus-raw score separation, immutable proposal/abstention reuse by fingerprint and bundle, per-attempt and rolled-up time/token estimates, known-vector class-aware rate-card calculations without cached/reasoning double counting, null estimates on missing semantics, null authoritative billing when unavailable, exact 12,000/2,000 token and 120/250-second boundaries, one-retry and 25/run/100/day/2,000/month counters, isolated backfill budgets, append-only `processedBy[]`/processing-status/as-of evidence, reread-confirmed assignment receipts, and no cross-version metric pooling.
13. Completeness tests prove expectations come from the phase manifest and independent cost lifecycle, detect missing trace/decision/receipt/artifact evidence, keep in-progress runs unevaluated, and prevent incomplete runs from replacing last-known-good projections or entering headline metrics.
14. Redaction and retention tests prove recursive allowlisting, quarantine on residual findings, absence of raw Jira/customer/auth/model-reasoning data, exact 90-day/400-day/24-month horizons, unresolved-evidence holds, and append-only deletion manifests.
15. Promotion tests prove the Stage 1 candidate/squash tree equality, exact closeout/bootstrap first-parent path and allowed-path bindings, complete evidence closure, independently approved protected seal, descendant validation, and fail-closed missing/duplicate/replaced/drifted/rewritten/unbound cases.

### Browser evidence

Use the repository Playwright output directory `output/playwright/customer-defect-triage/` to capture:

- desktop live triage at 1440×1000;
- medium live triage at 900×1000;
- narrow live triage at 390×844;
- desktop end-of-day summary;
- needs-human-review assignment flow;
- stale-revision error;
- assignment-confirmed state after Jira reread;
- human-corrected proposal and human-selected/no-proposal states;
- processing source filter showing a `BCDA-10700`-shaped `Not active triage` row, its complete `processedBy[]` identities and body-free `roster_comment` evidence, and reconciled processed/no-processing-observed/unresolved/multi-QE aggregates.

Acceptance requires no clipping of required content, readable long-comment behavior, keyboard-accessible actions, exact status copy, visible post-action human provenance, retained AI proposal comparison, and reconciled displayed counts.

## Wayfinder decision coverage

| Issue | Approved decision represented here | Primary sections |
|---|---|---|
| [#676](https://github.com/xuyin_mstr/qa-skills/issues/676) | Jira field types/value shapes, broad JQL, and exact escalation/untouched-unscheduled predicate | Jira source record contract; Versioned classification policy; Latest comment boundary |
| [#677](https://github.com/xuyin_mstr/qa-skills/issues/677) | Exact researched QE candidate universe, registry provenance, comment-derived multi-QE `processedBy[]` evidence, and Jira-derived assignment evidence | Eligibility; Jira-derived processors and assignment; Observability measurement |
| [#678](https://github.com/xuyin_mstr/qa-skills/issues/678) | Exact five-project source scope; `BCEN` and `BHDE` excluded | Scope; Versioned classification policy |
| [#679](https://github.com/xuyin_mstr/qa-skills/issues/679) | Escalation/unscheduled overlap and QE-proposal eligibility states | Status summaries; Eligibility; Proposal states |
| [#680](https://github.com/xuyin_mstr/qa-skills/issues/680) | `proposedQePOC`, calibrated confidence, comment-derived `processedBy[]`, Jira-derived `currentAssignee`, and any-match correctness | Superseded decisions; Proposal, processors, assignment, and correctness; Observability measurement |
| [#681](https://github.com/xuyin_mstr/qa-skills/issues/681) | Orchestrator-only model execution, calibration threshold, exact time/token/retry/period budgets, and separate backfill budget | Proposal states; Version bundle; Time, token, and estimated cost evidence; Versioned execution budgets; Runtime boundary |
| [#682](https://github.com/xuyin_mstr/qa-skills/issues/682) | Unauthenticated internal host and local persistence | Recorded operator; Service and persistence architecture; API surface |
| [#683](https://github.com/xuyin_mstr/qa-skills/issues/683) | Table-first page, assignment/comment action, reconciliation, operator, and responsive behavior | Information architecture through Error presentation |
| [#684](https://github.com/xuyin_mstr/qa-skills/issues/684) | Hourly delta notifications, daily dual-channel summary, and no-progress lifecycle | End-of-day operational story; Meaningful progress; Teams entry flow |
| [#685](https://github.com/xuyin_mstr/qa-skills/issues/685) | Linked observability streams, versions, confidence/abstention/override evidence, receipts, metrics, completeness, retention, and redaction | Observability, audit, and improvement contract |

## Decisions likely to change

| Decision | Chosen | Alternative rejected | Reversal cost |
|---|---|---|---|
| Primary interaction | One table with inline actions | Split queue and issue workspace | Medium: changes route/view models and browser tests. |
| Jira action | Assign selected QE and add structured comment | Proposal-only confirmation | High: changes safety invariants, write orchestration, audit semantics, and earlier Wayfinder text. |
| Authentication | None on routable internal HTTP | Entra or bearer token | Medium: route middleware and operator identity semantics change. |
| Persistence | Host-local append-only journals and atomic projections | Managed database/shared store | High: adapters, operations, recovery, and deployment change. |
| Observability | Linked independent trace, cost, domain-journal, and report streams | One universal audit journal or report-only evidence | High: completeness independence, replay, and audit joins change. |
| Retention | 90-day detail, 400-day closed-lifecycle audit, 24-month aggregates, unresolved holds | One uniform horizon or indefinite retention | Medium: disk sizing, deletion manifests, and historical evaluation depth change. |
| Status categories | Escalated; unscheduled accepted/review; cross-cutting 14-day | Generic `In queue` count | Low: projection labels and summaries change. |
| Actual QE truth | Jira-derived `processedBy[]` preserves every distinct rostered QE with qualifying processing evidence | One winning processor, a redundant processed boolean, or local confirmation as sole truth | High: Stage 2 provenance, Stage 4 labels/statistics, and Stage 6 projection/filter/count contracts change. |
| Assignment truth | `currentAssignee` comes from the latest trusted Jira reread; a pending command uses `assignmentCommand.selectedAccountId`; assignment alone never populates `processedBy[]` | Reuse `processedBy` for selected or assigned QE | High: command reconciliation, dashboard wording, and evaluation semantics change. |
| Stage 1→2 promotion | Content-addressed candidate/squash/closeout/bootstrap seal with independent approval | Exact-current-HEAD gate or unbound historical-ancestor acceptance | High: stage authority, review evidence, and all downstream gate provenance change. |
| Non-triage processed visibility | Default live scope stays compact; explicit processing filters query the complete source projection | Add every source issue to the default queue or hide non-triage processing in reports only | Medium: API/view-model scope, aggregate definitions, and browser evidence change. |

## Acceptance summary

The design is complete when an operator can scan all required Jira context without opening a separate workspace, open any issue in Jira, assign only an approved QE through a reconciled idempotent Jira mutation, and understand daily movement, operators, proposal correctness, body-free comment-derived QE processing (including source-valid non-triage issues), progress, delivery, runtime, time/token/cost evidence, completeness, retention, and disk health from one coherent page. Every assignment must remain traceable from `assignmentCommand.selectedAccountId` through Jira receipts to the reread-confirmed `currentAssignee`, while every distinct `processedBy[]` member must trace to exact roster/comment/source/as-of evidence without retaining comment bodies or raw customer evidence. Processed state is derived only as `processedBy.length > 0`; `processingEvidenceStatus` preserves whether an empty array means no qualifying evidence was observed or the evidence remains unresolved.
