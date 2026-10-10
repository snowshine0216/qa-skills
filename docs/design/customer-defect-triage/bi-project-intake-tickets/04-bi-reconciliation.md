## Parent

[Spec #915 — Include BI customer issues in triage and add Others scope verdicts](https://github.com/xuyin_mstr/qa-skills/issues/915).

## What to build

Make successive BI customer refreshes behave consistently as ownership evidence,
customer membership, status and delivery outcomes change. For both Defects and
enhancement Stories, move records between Others and normal lifecycle handling,
reconcile closed/no-longer-customer issues, and retry failed Teams delivery without
duplicating successful announcements or publishing incomplete data.

This is the stateful customer journey slice, not a separate QA-only phase. Earlier
slices retain existing basic cursor/deduplication/failure guarantees; this slice
implements and verifies the combined multi-refresh behavior through real durable
projection/outbox state, the dashboard and final Teams delivery boundaries.

## Acceptance criteria

- [ ] Replay the same multi-refresh customer journey with both a Defect and an enhancement Story using real temporary persistence and substitutes only at existing Jira/model/clock/Teams boundaries.
- [ ] New explicit evidence moves an unclear issue to confirmed in-scope normal lifecycle evaluation or confirmed out-of-scope Others. A later ownership change can also move an in-scope issue to Others without duplicate rows or stale tagged proposals.
- [ ] Retain original issue type/key/project, assignee, processing history, customer evidence and source/version identity across transitions. An enhancement does not acquire a defect/regression claim through a grouping change.
- [ ] Re-evaluate normal lifecycle and actual-project roster restrictions after a scope change. No managed-domain alias or changed verdict grants QE authorization; a roster mismatch is not a reason to place an in-scope issue in Others.
- [ ] Recently closed tracked BI records and records whose qualifying customer evidence is removed are reconciled using existing lifecycle/retention conventions. They stop appearing as incorrectly active customer triage or open Others; no closed historical backfill is introduced.
- [ ] In-scope scheduling or processing changes use existing inactive/reconciliation handling rather than an ownership-based Others verdict, and refresh/cosmetic updates do not create meaningful-progress evidence.
- [ ] Unchanged repeated runs, repeated identical verdicts with a new evaluation timestamp, and refresh retries do not create duplicate announcements. Meaningful scope changes use stable existing delta/outbox identities and the correct updated verdict.
- [ ] Inject a Teams failure after durable projection publication, then retry/resume using persisted delivery state. Pending work remains retryable, successful delivery receipts suppress already delivered notices, and one transient failure does not restart discovery or create a new logical announcement.
- [ ] Missing/partial fetch or hydration, incomplete ingest, or a failed durable write cannot advance an unsafe cursor, overwrite the last known good projection with an empty/partial result, or send new notices from incomplete data. Existing health/freshness/reuse behavior remains visible.
- [ ] Every Others notice throughout the multi-refresh/retry journey remains free of people tags and mention entities, including when populated QE/assignee/CSS-lead data existed on the previous in-scope revision. Normal eligible mention behavior is retained only where already authorized.
- [ ] The connected workflow executes the full parent acceptance matrix, including initial current-open discovery, mixed legacy/BI projects, internal Story exclusion, zero-authorized-QE BI cases, both Others verdicts, closure/membership removal, unchanged refresh, ownership transitions and partial-failure preservation.
- [ ] Browser journeys on representative desktop/mobile states prove grouping changes after refresh, readable current verdicts, absence of Others assignment controls, correct normal counts, closure reconciliation and existing health information. Retain canonical output evidence without sending live campaign notices.
- [ ] Run integrated relevant tests/typechecks, historical-source and Trends population regression checks, and changed skill validation/self-tests. Record the exact candidate and acceptance-to-evidence mapping; complete independent Standards and Spec review and retain executed browser evidence before claiming the feature complete.
- [ ] Refresh operator guidance and the durable handoff with the final discovered-source scope, enhancement semantics, Others behavior, eligibility limitations, executed checks and declared gaps. Keep production activation, live notifications, Jira writes outside approved individual flows, protected-branch merge and release outside this slice.
