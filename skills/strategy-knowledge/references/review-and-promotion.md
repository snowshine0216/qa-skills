# Knowledge, XF, and golden review

## Status boundaries

- Source pages and attachments are immutable evidence.
- Generated domain/operational proposals enter `knowledge/staging/` and are not
  retrieved as live knowledge.
- Dashboard approval and feedback append pending events for the selected full
  SHA-256 digest; they do not publish.
- `apply-feedback` validates lineage, status, digest, reviewer, and shadow
  evaluation before domain/operational publication.
- Cross-functional promotion remains owned by `qa-plan-gap-miner`.
- Approved golden cases are governed benchmark references, not live articles.
  Candidates stay unscored until every terminal leaf is human-adjudicated.

## Review Center operations

Use the dashboard Review Center Queue to filter Draft, Needs review, Needs process,
Changes requested, Published, Processed, and Rejected artifacts by kind and
current/stale digest. Feedback is newest-first and decision history contains human
review transitions only. All actions require a non-empty operator comment. A stale
or conflict result remains visible in the confirmation dialog; refresh the exact
artifact before recording a new digest-bound decision.

`knowledge/staging/*.json` remains byte-immutable throughout review and processing.
The durable, recoverable sidecars live under `<mainRoot>/output/knowledge-dashboard/`
in `review-state/`, `feedback/`, `journal/`, and processor manifests. Do not repair
an interruption by editing staging evidence or by inventing a new run ID.

## Approved knowledge processing

`process-approved` is an explicit operator CLI, not a dashboard action. `prepare`
freezes a digest-bound `Needs process` snapshot and emits `processor-prompt.json`.
An external IDE/LLM creates a versioned processor-output JSON; `apply` persists its
proposed-output manifest before writing Published articles. `resume` uses the same
run ID to verify durable artifacts and finish an interrupted run. A source becomes
Processed only through its durable `processing.completed` event after every attributed
output has been fsynced, re-read, and digest-verified. New approvals are intentionally
deferred to a later run. Exit code `0` means Prepared or Completed, `1` is usage, and
`3` is invalid external output or durable processing failure.

The dashboard has no LLM capability or processor endpoint. Supply the generated
`processor-prompt.json` to an external IDE/LLM, persist its versioned output, and
run `apply` with the original state root and run ID. On interruption, run `resume`
with that same run ID; it re-verifies retained manifests before completing work.

## Review checklist

Preview exact content, artifact ID, source/semantic digests, source snapshot,
facets, classification, and lineage. Confirm server execution-plane coverage is
distinct from client surfaces and backend components; confirm MicroStrategy
`document` is distinct from an attached document file. Reject selectors,
customer data, hosts, credentials, or feature-specific detail presented as a
reusable pattern.

Run `evaluate-corpus --offline`. Approval requires no Phase 0 or Phase 4.5
regression, all leak mutations detected, zero network attempts, and no golden
safety-gate regression. Record the reviewer event ID and before/after digest.

## Baseline changes

Never use an accept-all path. A baseline update requires an adjudication that
names exactly the case set, reviewer, approval digest, and
`accept_all_supported: false`. Keep candidate status until the reviewed
reference plan conforms to the current QA-plan template and all leaves have a
terminal disposition.
