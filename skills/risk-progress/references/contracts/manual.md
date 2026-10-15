# Manual risk/progress — q4-workflow/v1

## Public operations

`bin/qa-skills run risk-progress OPERATION` invokes the new manual entrypoint.
`concern`, `progress`, `review` and `correction` take `--input /absolute/input.json`.
`read` takes `--id ID` and optional `--revision HEAD` or `--cutoff OFFSET_INSTANT`.
`project` takes `--id CONCERN_ID --now OFFSET_INSTANT` and the same history selectors.
All operations accept `--fixture-root /absolute/temp` and `--evidence-root /absolute/allowed-evidence`.
The fixture store is `<fixture-root>/records`, compatible with FC/review commands.
Production uses the existing primary Q4 evidence store. The dispatcher prints its
own status text before the JSON operation response; the direct Node entrypoint
`skills/risk-progress/scripts/run.mjs` returns one JSON response.

Public JavaScript exports live in `lib/q4-workflow/risk/workflow.mjs`:
`recordConcern`, `recordProgress`, `reviewRiskEvidence`, `correctRiskEvidence`,
`readRiskEvidence`, `projectRisk`. Supply the existing store through dependencies;
project also takes explicit `now`, optional evidenceReader/cutoff/revision. Read and
review use T02 exact revision APIs. No network read, notification or source mutation
occurs. A projection does not append an event.

Exit 0 means operation completion, 1 invalid input/source/revision conflict,
2 missing dependency, 3 persistence/execution failure. Failed writes are not-saved.
Store replay/source uniqueness/CAS apply unchanged. Actual source acquisition and
entitlement remain separately permitted operational evidence. Self-test checks
module/entrypoint loading; fresh-process behavioral tests prove the fixture flow.

## Sourced record request

A record request has `id`, `expectedRevision` (null for first append), unique
`sourceKey`, `actor`, actual offset-bearing `recordedAt`, `facts` and `source`.
Concern IDs are independent of linked Jira/work IDs; progress IDs identify separate
event aggregates and facts name the owning `concernId`. Replays preserve the original
request including recording time. Changed bytes under the same sourceKey conflict.

`source` retains `sourceId`, `resource`, field-specific `authority`, actual `asOf`,
`status`, explicit supplied-input `permitted: true`, principal limits and `facts`.
Read statuses are complete/partial/denied/unavailable/failed/not-read/not-applicable/unknown.
The permission flag grants no actual principal entitlement. One `evidence` reference
must contain sanitized retained canonical JSON bytes of
`{sourceId,resource,authority,asOf,facts}`, with matching SHA-256. Use the existing
`canonicalJson`/`digestBytes` exports in `lib/q4-workflow/evidence/codec.mjs`.
This binds imported claims to retained source bytes. Source labels and classification
flags alone cannot qualify progress: source binding, substantive attributes, complete
qualified coverage, exact review and current integrity are all required. The default
reader observes local/embedded bytes; remote target/principal/source changes need an
authorized injected reader and remain limitations without it.

Concern facts contain:

- `jiraKeys`, `workIds`, `unresolved`, `consumption`, `scheduled`, `blockerId` (null or specific ID).
- `creation: {actualAt,authority}`. Jira creation origin requires authority jira-history.
- `coverage: {status,completeHistory,from,through,jiraKeys,progressIds,omissions}`.
  This explicit inventory must cover the entire relevant history from creation to
  projection as-of. A complete label alone is insufficient. Creation origin also
  requires reviewed `noAdvanceEstablished: true` plus no qualified advance.
- `impact`: null or supplied credible impact. Retain any `materialConflicts`.

Eligibility booleans or clocks may instead contain `{state:'unknown',reason:'...'}`.
Structural unknowns satisfy no proof gate. Coverage origin/through must be valid
instants to establish known aging. `through` and source as-of bound the projection;
older incomplete coverage produces unknown rather than extrapolated no-risk/stall.
The event inventory is explicitly supplied, never inferred from stored files.

Progress facts contain `concernId`, `jiraKeys`, actual offset-bearing `actualAt`,
`classification`, `description`, relevant substantive attributes, optional
`blockerAction`, optional `fcReference` and material conflicts. A finding requires
`reproducible:true`; workaround `usable:true`; engineering-action `concrete:true`
and owner; path-owner-decision `material:true` and owner. The retained description,
bound source and exact review establish what the attribute refers to. Routine-comment,
invocation, promise, built, no-change and defer are explicitly non-advancing.
Unsupported classification or unknown time remains unknown. A blocked concern needs
`blockerAction:{blockerId,type:'action'|'resolution',description}` addressing its blocker.

A behavioral-result additionally names
`fcReference:{id,resultRevisionId,digest}`. The referenced work must be linked by the
concern and match Jira scope; T02 current/as-of read must retain exact result/digest,
accepted review, complete lifecycle and valid evidence. Confirmed additionally needs
its existing confirmation policy. A behavioral-result must include an executed pass
or fail observation. A blocked/not-run conclusion alone cannot supply that advance;
substantive blocker action can instead enter under its qualified action/finding class.
Reviewed failed/blocked/inconclusive records retain
their own verdict, resources and limitations. Declared invalid/inaccessible evidence
can be acknowledged under a negative verdict but supplies no verified progress reset.
Observed FC drift makes aging unknown. No FC label establishes customer recovery.

## Review, correction and history

Review requests use T02 fields: `id`, `expectedRevision` (head), `revisionId` (result),
`digest`, unique sourceKey, reviewer, actual reviewedAt, action accept/correct/reject/defer.
Correct/reject require reason; optional defer revisit remains explicit or unknown.
Review binds exact source/result bytes and current evidence readback. Reusing unchanged
facts does not require another review.

Correction requests use T02 sourced lineage fields: `id`, expectedRevision, revisionId,
digest, sourceKey, actor, actual recordedAt, actualAt (correction event time), source,
reason, and `changes` containing only `facts` and/or `source`. Bind replacement facts
to new retained source bytes. Correcting progress event time uses `changes.facts.actualAt`;
recording/correction/review time never substitutes for it. Progress concern/Jira identity
changes require related work. Changed current result is pending; old acceptance/history
remains immutable. New exact acceptance recomputes aging.

`cutoff` reads a recording-history prefix across concern, progress and FC aggregates;
use it for a coherent historical projection. `revision` selects only the concern/read
aggregate's exact head; linked aggregates still use their current projections unless a
cutoff is supplied (the two selectors cannot be combined). Present historical status
and present evidence integrity separately. Recording-history selection never changes
the event-time clock. Concurrent stale revision/store lock/source conflicts need
explicit reread/reconciliation; automatic overwrite is unavailable.

## Risk projection and limits

Known aging uses actual reviewed substantive event time. More than fourteen elapsed
calendar days flags stalled-progress; exactly fourteen does not. Calendar days continue
through weekends, quiet hours and holidays. Only unresolved unscheduled consumption
cases use this rule. Qualified complete history establishing no advance may use Jira
creation; missing/partial/failed/stale/conflicting history or pending/rejected evidence
stays unknown. Imported record/review/as-of time is never an invented origin.

Impact facts retain `kind`, `description`, actualAt and `credible:true`, with bound
source proof. Kinds customer-impact/release-impact/regression can flag before RCA.
Commitment-threat additionally requires commitment owner/action/offset deadline.
Pending review alone requests review, without a fabricated risk trigger.
Projection returns aging, triggers, bounded risk, reviewRequested, linked FC evidence,
concern/progress public projections, coverage/sourceAsOf and explicit gaps. A
no-qualifying-risk result is bounded by its checked scope and as-of. Known capture
omissions and real principal/calendar/release-source coverage remain visible.

This ticket provides no check-in cadence/reminder/contact-window or communication/
closure engine. Those are later owning slices. No schedule, arbitrary-chat capture,
Jira sign-off, customer success, actual access enforcement or release is implied.
