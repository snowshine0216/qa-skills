# Live BI customer issue intake

The hourly driver composes the existing live seven child projects (BCFR, BCED,
BCDA, BCVE, BCIN, BCSA, QAC) with an independent BI customer lane. Historical
five-project source contracts and approvals remain frozen. Customer Defect
Trends was a separate population and has since been retired; see
[`../../../docs/retirements/customer-defect-trends.md`](../../../docs/retirements/customer-defect-trends.md).
The protected SKILL.md describes the earlier source contract; this companion
describes additive hourly discovery.

The customer-bi-live-v1 BI policy admits open Defects and enhancement Stories with
nonempty Affected Customers, mapping their kinds to defect and enhancement. The initial
scan has no escalation or release restriction: it discovers customer issues
before deciding ownership or lifecycle. After the first durable census, later
refreshes search changes since the committed cursor and hydrate those keys plus
the tracked keyset, retaining unchanged rows and reconciling closure or removed
customer membership without another broad open census. Closed historical issues and internal
work are excluded. Original Jira key, actual project, type and assignee are kept.
Stories retain original type and explicit enhancement wording in the normal dashboard
and eligible cards. Internal Stories without customer evidence remain excluded, and
child-project discovery remains Defect-only. BI-1420/BI-1421 are sanitized enhancement
examples, not confirmed ownership evidence. Individual investigation uses
[enhancement review](../../customer-defect-analysis/references/enhancements.md) and
retains all existing defect reproduction/proof and approve-to-post controls.

One versioned Scope Assessment follows each admitted BI record into its durable
snapshot, projection, dashboard and eligible attention card. Explicit managed
project identifiers in Owning Project metadata or mapped components establish
managed scope. Explicit owning-project identifiers outside the managed set establish outside
ownership. Team fields retain team provenance; existing mapped managed identifiers
are recognized, while named teams without a confirmed mapping remain Needs scope review
regardless of capitalization (including Library/LIBRARY and Integrations/INTEGRATIONS),
as do missing or conflicting evidence. Explicit owning-project declarations in
complaints/status/comments are retained as signals; wording alone is not a guess.
Text mentioning Google Sheets or the BI prefix alone does not decide ownership.
Conservative unknowns need source ownership metadata, not a guessed QE owner.

`config/notification.json` `includeEscalatedAndStories` defaults to false. The hourly refresh reads that file, so the launchd service keeps child-project search Defect-only and does not add Stories or escalated defects to the extra attention queue. Set the flag true to search both Defect and Story, whether or not Executive Escalation is Yes, and to queue one Teams attention card for an escalated in-triage defect or an in-scope Story with no human look-in. A lone supportsnow comment does not count, and neither does a pair of comments within 10 minutes. Others scope notices use the same look-in rule.

Only confirmed managed, operationally eligible BI records enter normal triage and
existing attention delivery. Out-of-scope and needs-scope-review records persist
but are hidden from normal views and proposals. Their Others presentation and
Teams notice share the stored assessment. A Story notice has no mention. A BI
Defect scope notice mentions only the assignee's CSS lead when the directory lists
that lead. The six mapped non-BI project leads apply to eligible individual defect
attention cards as described in [project-lead routing](project-lead-routing.md).
A lone supportsnow comment does not count as a look-in, and neither do exactly two comments whose timestamps are within 10 minutes. Any other human comment suppresses the notice. Lifecycle-inactive
managed records retain their in-scope assessment, independently of grouping.

Candidate restrictions apply to actual Jira project BI before ranking. The
current approved roster authorizes no BI candidates. Such a ticket still appears
in normal triage, with no QE proposal/tag and disabled assignment; a confirmed
managed domain never grants assignment permission. Existing eligible BI-lane
CSS-lead attention mentions still apply. Assignment/operator approval controls
remain.

Production snapshots use the canonical customer-defect-triage output root:
`bi-intake/runs/<hour-run-id>/source/snapshot.json`, with checksum-bound atomic
`bi-intake/current.json` containing its committed run ID. Snapshots contain
sanitized source identity/evidence and a type-preserving operational row; raw
Jira descriptions and comment bodies are not stored. Every admitted verdict is
included before the cursor advances. The lane's tracked keyset is separate from
legacy source pruning.

The served joined projection remains under `runtime/hours/<hour>/projection.json`.
It publishes only after both lanes are complete and durable. A Jira 404 while hydrating one BI key means that issue is gone or no longer
visible, so the BI lane drops it and continues. Changed issues that are not
admitted customer Defects or Stories are not required to carry the customer
field set. Either case still lets other customer notices go out. On any other
fetch/hydration or write failure, the last good rows remain available with
degraded health and no new announcements. Projection publication is atomic. An unchanged refresh does
not announce again. A missing initial prior projection is a silent baseline;
an existing empty prior projection allows normal attention entries. Normal and scope cards have durable queues at
`runtime/hours/attention-notices.json` and `runtime/hours/scope-notices.json`.
Both queues are prepared before joined publication; only then can delivery start.
Unchanged successful refreshes and same-hour resumes retry pending work and retain
successful receipts. Obsolete pending notices are dropped when current scope or
attention eligibility changes. A later meaningful transition has its own persistent
occurrence sequence, even when Jira source revision is unchanged.

A serialized publication journal at `runtime/hour-publication/` snapshots both
lanes' mutable source data, the current BI pointer/keyset, the hourly legacy state,
and both delivery queues. The atomic joined-projection rename is the commit point.
A failed attempt restores these before publishing degraded last-good health; a
process interruption is recovered before the next discovery starts. An incomplete
legacy run retains a failed-state audit with no unsafe cursor and is rebuilt on
retry. Legacy run cursors remain run-specific; they are not converted into a new
cross-hour discovery policy. Health status stays available from `/health`, while
the dashboard retains the last complete Jira freshness and rows.

Publication prepares a unique process-owner marker before atomically acquiring
the lock directory. A failed owner write leaves no acquired lock; an interrupted
preparation cannot block refresh. Empty older acquisition locks and abandoned
owner markers recover before discovery. Live owners still exclude other refreshes;
simultaneous recovery removes only observed abandoned markers, preserving a new
owner's unique marker and nonempty directory.

Human comment evidence and meaningful progress remain visible on BI issues.
The current actual-project roster restriction also governs roster-derived
processing membership: a comment alone does not synthesize BI authorization or
an approved QE-processing attribution.

Tests inject only boundary reads/transport/clock and use actual temporary storage.
Rollback to the earlier driver leaves additive BI snapshots and historical
contracts intact; it does not require deleting or amending evidence.

## Per-issue failures

One bad BI issue does not block the hour (`scripts/lib/biIntake/issueFailures.mjs`).

- `bi_issue_ingest_failed`: the issue was fetched but its capture or record failed
  (for example a required field is missing).
- `bi_issue_transport_failed`: fetching the issue failed with a 5xx or a timeout after
  `withHydrateRetry` gave up.
- `bi_issue_ingest_incomplete`: the hour published, but one or more issues failed. The
  hour result has `result.status: partial` and `failure: { code, issueKeys, issues }`;
  the projection has `health.status: partial`, `reason: bi_issue_ingest_incomplete` and
  `issueKeys`. The BI snapshot stores the same `issueFailures`.

A failed issue keeps its previous record, marked `stale: true` with `staleSince` (set
on the first failed hour, kept while it keeps failing, gone after the next success);
the row in the projection carries the same fields. The key stays in `trackedKeys`, even
when it had no previous record, so every hour retries it. Each failure records
`firstFailedAt` and `consecutiveHours`; the projection's `health.staleKeys` lists every
key served from a kept stale record, including one failing for the first time, and
`health.failedKeys` lists failing keys with no previous record (brand-new issues that
have no row yet).

When a key reaches `BI_ISSUE_ALERT_AFTER_HOURS` (3) failed hours in a row, a health alert
naming it is posted to the Teams webhook (`notification.healthAlert`). Its `alertedAt` is
stored per key in `runtime/hours/bi-issue-alerts.json`; while the key keeps failing it is
re-alerted at most every `BI_ISSUE_REALERT_MS` (24 hours). `alertedAt` is written only
after a successful post, so a failed post is retried the next hour and never fails the
hour; a key that recovers is dropped from the file. Without an injected client nothing
is posted under a test runner (`VITEST` or `NODE_ENV=test`).

Streaks are stored in the same file (`streaks`: `firstFailedAt`, `consecutiveHours` per
key) and updated every hour, published or degraded. A fully failed hour
(`hour_refresh_incomplete`) writes no BI snapshot but still extends the streak of each
key it names; a failed hour that names no issue (search down, auth) is streaked under
`(whole hour)`. So a sustained outage alerts at hour 3 and then every 24h, with the same
dedupe, retry and test-runner rules. A published hour without failures clears all
streaks.

The whole hour still degrades (`hour_refresh_incomplete`, with `issueKeys` where known)
when:
- every candidate issue fails;
- any issue needs quarantine (secrets in source metadata);
- a fetch fails with 401, 403 or 429 (after retries), a connection, DNS or TLS error,
  or any unclassified error;
- isolatable transport failures exceed `BI_TRANSPORT_FAILURE_MAX_KEYS` (3) keys, or at
  least 2 fail and they are more than `BI_TRANSPORT_FAILURE_MAX_RATIO` (20%) of the
  hour's keys (one failure in a small batch stays partial);
- a failure has no issue key (it could not be tracked or retried).
