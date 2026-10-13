# Explicit manual check-ins

The supported manual route is:

```sh
bin/qa-skills run risk-progress checkin start --input request.json
bin/qa-skills run risk-progress checkin continue --input continuation.json
bin/qa-skills run risk-progress checkin read --id checkin-id
```

The executable run.mjs lazily imports only `./lib/checkins/cli.mjs` when the first argument is exactly `checkin`, forwarding the rest. Other invocations retain the existing runRiskProgressCli and every original argument. One JSON result and its typed exitCode are preserved. New operations are start/continue/read; unsupported or inherited object-key names are not dispatch targets. `--fixture-root` injects an isolated existing-store root under records, `--now` injects a clock for offline proof, and `--evidence-root` delegates evidence reading. Production persistence uses the existing primary-root resolver/store. No new concern store or background service exists.

## Request and saved-source binding

Public `runCheckin`, `continueCheckin` and `readCheckin` use q4-workflow/v1. A write supplies permitted:true, actor, sourceKey, expectedRevision (null at start), concernRef, triggers and answers. concernRef names the selected concern id, exact result revision/digest and head revision from the owning readRiskEvidence API. The workflow rereads/projectRisk through the owning risk/progress/review boundaries. No supplied summary promotes source truth. Changed current source or stale check-in revisions require explicit reread/reconciliation; no latest-read wins.

One deterministic kind-scoped stream ID is derived from the stable concern ID, so callers cannot create extra reminder streams under arbitrary IDs. Omit id at start; later reads use the returned ID. Continuing supplies resume.revisionId/digest plus expectedRevision and the freshly selected concernRef. If its source binding changed, reconciliation supplies previousConcernRefDigest, explicit source and reason. Source history, raw answers, corrections and immutable saved revisions remain available. Exact sourceKey/content replay is a no-op and returns newStandalone:false; changed content under the same key conflicts.

Input calendar and driver/source receipts are retained with their scope and gaps. Supplemental injected `source.read(concernRef)` returns a receipt (and optional explicit concernRef to reconcile), never auto-writes a new concern. Denied/unavailable/failed source or driver metadata supports the manually selected stored/supplied flow. It proves no principal entitlement, correct policy enforcement, real dot access or successfully empty source scope. Failed transport exposes a generic failure without credentials. A typed sourceRead projection retains the raw receipt; the canonical `sources` array reuses existing evidence/recovery receipt requirements.

The existing store owns append, source replay, CAS, exact snapshot/envelope hashes and readback. Save failure returns an unsaved pending-import q4-workflow-evidence/v1 bundle through exportEvidence/recoveryFailure; it is not durable success. Later explicit same-contract import remains governed by the owning recovery API. The check-in itself does not record authoritative progress, send a message, close a concern, change Jira or activate a driver.

## One material-gap batch

Prefill qualified source progress, impact, owner/action, decision and next-update commitment when present. Remaining questions ask only substantive change with evidence/source/actual time, impact/blocker, owner/action, needed decision and next-update owner/action/deadline. Unknown, not-applicable, no-change, known, correct and defer are valid typed answers. Known fields retain source and appropriate typed values; corrections additionally retain reason/source/actual time. No coercion substitutes a number, bare date, recording time or extraction instant for an actual historical instant.

Partial answers, unanswered questions, interruption and answer/source history persist. Fresh-process continue rereads the store and sources. No-change/defer reuse supported effective answers while retaining the new response in history. Silence remains awaiting-input; answered interaction never implies customer resolution or concern closure. Actual discovery is explicitly unknown unless independently supplied with time/source/provenance. Future purported actual times are refused. Recording/source-as-of remain separate.

Merge daily/event/weekly and owning risk reasons for the same concern/material evidence/commitment revision. Urgent information survives. A material source/commitment correction creates a new batch version; unchanged reads create no new standalone prompt. newStandalone describes an explicitly invoked presentation opportunity, not delivery, acknowledgment or usefulness. Communication fields remain unknown without their separate owning evidence.

## Calendar and reminders

Contact decisions use Asia/Shanghai: weekdays 09:00 inclusive–18:00 exclusive, daily intent eligible from 10:00, weekly intent Friday from 16:00. An explicitly invoked event can be eligible within the routine window. Verified, sourced holiday/leave exclusions with declared date coverage suppress routine contact; otherwise the weekday default remains with explicit calendar gaps. Outside-window prompts remain queued in saved state; no timer, watcher, schedule, rota or automatic urgent escalation is configured. Urgent handling remains the existing human procedure, not a connection or new SLA.

The reminder appears once per evidenced commitment revision, at the next eligible explicitly invoked daily check-in after its deadline is strictly overdue. Weekly/event alone does not emit it; equality is not overdue. Later digests retain unresolved follow-up without repeated standalone reminders. Explicit supplied commitments retain their source/provenance and value. Already reviewed complete, conflict-free owning source commitments may prefill and supply a deadline without inventing their actual creation time. Missing/unqualified/conflicting deadlines remain visible and cannot establish a reminder.

Deferral records only supplied reason/revisit information and preserves the original commitment, deadline, substantive progress age and reminder history. A sourced correction retains predecessor/history and creates a new commitment revision; it does not reset the owning progress clock. Promise, invocation, no-change, Built or prompt recording never becomes a substantive advance. Exactly fourteen elapsed calendar days versus more than fourteen and unknown historical coverage are delegated to the owning aging/classification implementation. Calendar aging continues during quiet periods; stale source coverage remains unknown rather than being extended to now.

## Software/operational boundary

These APIs are manually invoked against permitted selected records. They establish no actual calendar/source/principal access, send, acknowledgment, usefulness, customer recovery, historical effort/cost, billing or benefit. All eight governing decisions and A1–A17 source/population/review/quality/access/prevention/claim limits remain in force. Actual staffing/access and conditional October/release-calendar checkpoints remain unknown; fixtures and a passing local suite are not activation or attainment. The newLeaf checkin.mjs is an allowed future path, not required or created by this focused implementation; the supported dispatcher above is the public entry.
