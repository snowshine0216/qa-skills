---
name: monthly-scorecard
disable-model-invocation: true
description: Prepare and freeze source-bound six-goal monthly Markdown scorecards with exact review and correction history.
version: 0.1.0
command: bash skills/monthly-scorecard/scripts/run.sh
---

# Monthly scorecard

Use when explicitly invoked. Read [the manual contract](references/contracts/manual.md)
before preparing, resuming, reviewing, correcting or importing a monthly report.

1. Invoke `bin/qa-skills run monthly-scorecard start --input /absolute/request.json`.
   Retain the awaiting-authoring checkpoint and `SPAWN_MANIFEST` pointer. Present
   source gaps, period/as-of and partial/frozen status. Preparation completes when
   its exact projection/request binding is saved; the document remains pending.
2. Read the manifest's `requests[].dispatch.args.task`. Author complete monthly
   scorecard and shared Outcome and Evidence Record Markdown, or dispatch through
   the calling orchestrator's authorized role. Retain every six-goal row, census,
   source/review binding, trend/milestone fact and inherited claim gate. Six rows
   have no three-result quota. Supply exact document bytes/digests and honest
   supplied or agent-authored origin; a fixture establishes no actual dispatch.
3. Invoke `resume --input <bundle>` to adopt the documents verbatim. Completion
   requires saved source-bound draft readback. Missing, malformed, drifted or
   cross-kind output remains pending/reconcile. Resume from retained artifacts
   after interruption; source records remain the results store.
4. Show one material-change batch, reusing unchanged weekly reviewed facts.
   Offer accept/correct/reject/defer for the exact report/document/source binding.
   Bare Later is valid; supplied reasons must be meaningful, reject/correct need
   reasons. Actual monthly review effort is retained with no monthly target/cap;
   weekly effort/allocation and ten-minute proof-preserving target stay owning facts.
5. Correct source facts at their owner before preparing a new pending report.
   Use explicit authored wording correction or labeled addendum/new snapshot.
   Retain historical accepted bytes and actual correction/review times.

Asia/Shanghai calendar month is half-open day-one 00:00 to next-month day-one
00:00. Freeze at that end evidence cutoff; retain actual later preparation,
extraction/adoption/review separately. Midmonth/Friday is partial. Late review
cannot earn reviewed-at-asOf credit; late extraction cannot invent event time.
Month-end establishes neither mature Q4 nor completed evaluation follow-up.

The manifest carries complete negative/unknown population and owning customer,
AI/retrieval/access/revocation/prevention/training/CI/collaboration protocols.
Imported declarations/rendering establish no attainment, bill, causal saving,
customer recovery, send/ack/usefulness or operational access. Keep raw all-actor
resources once by owning identity across week/month/detail views.

Use primary-checkout output for durable artifacts; tests inject temporary roots.
Failed persistence returns an unsaved same-contract export, followed by explicit
identity-safe import/readback. Exit status describes workflow phase, not attainment.
