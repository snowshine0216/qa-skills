# Manual input and proof contract

Invoke `bin/qa-skills run risk-communication <operation> --input /absolute/input.json`.
`read` and `concern` use `--id` and optional `--revision` or `--cutoff`.
`timing` uses `--id`, `--input` and optional `--now`. An explicit temporary
`--fixture-root` and retained-byte `--evidence-root` are available for tests.

Draft/event/decision/review/correction inputs carry `apiVersion: q4-workflow/v1`,
`schema: q4-workflow-evidence/v1`, `permitted: true`, `id`, `expectedRevision`,
`sourceKey`, `actor`, and offset-bearing `recordedAt`. Selected `concern` names
`id`, exact result `revisionId`/`digest` and current head `expectedRevision`.
Reusing a source key with changed content is a conflict; stale heads require reread.

Draft fields are `recipients`, `owner`, `deadline` as known/proposed values or
unknown/not-applicable reasons, plus `action`. Text is projected from source
facts, includes review maturity, and remains a draft. `review` names exact
`revisionId`/`digest`, `reviewer`, actual `reviewedAt` and accept/correct/reject/defer.
Correction adds `actualAt`, `source`, `reason`, and `changes` to draft choices/action.
Changes append pending revisions; historical accepted bytes remain readable.

An imported `event` has `eventId`, type discovery/human-send/acknowledgment/
feedback/action/decision, `actor`, actual `actualAt` or an explicit unknown,
the concern reference, and `draftRevision: {id, revisionId, digest}`. Its `source`
contains sourceId/resource/authority/asOf/permitted/status/facts and sanitized
SHA-256 evidence of those exact facts. Recording time never substitutes for event
time. Send recipients must be evidenced for recipient-compatible timing.
Competing material events remain unknown. An explicit sourced correction can
name a same-type event in `supersedes` with a reason; earlier events remain in
history. Feedback judgment may be useful/partly-useful/not-useful/unknown and is
retained independently of delivery and acknowledgment.

Timing input contains type commitment/procedure, concern reference, owner,
recipients and deadline with a same-facts source. Commitment needs explicit true
and explicit-commitment authority; procedure needs verified true and
existing-procedure authority. Compatible discovery/deadline/send evidence alone
supports lag/met/late judgment. Overdue unverified delivery stays unknown.

Concern `decision` contains decisionId, type resolution/containment/residual-risk/
reopening, concern reference, actor, actualAt, description and its same-facts
source. Source authority is resolution-evidence, containment-evidence,
authorized-risk-decision or contradictory-evidence respectively. Residual risk
needs authorized true, owner and nonempty limitations. Reopening names the prior
decision revision in `contradicts`. Source-backed resolution/containment needs
exact `review-decision`: its `authority` source has user-review authority and facts
type user-review, concernId, revisionId, digest, reviewer and actualAt equal to the
review instant. Generic acceptance or an actor string cannot supply this proof.

`summary` takes scope/asOf/concernIds/membershipComplete/gaps with a checked-
concern-scope same-facts source. Only complete evidenced checked scope supports
bounded no-qualifying-risk wording. FC/customer gaps remain visible.

Save failure returns unsaved/pending-import with a same-contract `export` bundle.
`import` takes `{apiVersion, permitted, bundle}` and validates the domain before
owning recovery/reconciliation/readback. Pending concern decisions also retain
their predecessor and source authorities for explicit import. Imported wording
must match the source projection; exact review uses the review operations.
Exit 0 completes the requested workflow
with its actual states; 1 is invalid/conflicting input, 2 missing dependency/input,
3 persistence failure. No endpoint sends, posts Jira, signs off, activates a
schedule or releases code. Supplied snapshots prove only their retained scope;
actual source/principal entitlement and operational communication remain unverified.
