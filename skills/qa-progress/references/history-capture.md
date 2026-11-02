# Historical evidence capture

Use `capture-history --input <request.json>` for isolated, read-only acquisition.
Read this reference before historical acquisition, replay, or period projection.
`daily-history` packages belong to #1139; `backfill` remains record import.

## Request and command

Save the request outside the capture directory, retaining the same `captureId`
and request for retries:

```json
{
  "captureId": "pilot-20261019-26",
  "from": "2026-10-19",
  "until": "2026-10-26",
  "timeZone": "Asia/Shanghai",
  "actor": "QA Progress Reporter",
  "principal": "qualified read principal",
  "sources": [
    { "sourceId": "automation-prs" },
    { "sourceId": "ai-closes" },
    { "sourceId": "ai-close-candidates" },
    { "sourceId": "ai-labels" },
    { "sourceId": "ai-label-candidates" },
    { "sourceId": "ai-verify-pass" },
    { "sourceId": "ai-verify-failed" },
    { "sourceId": "ai-verify-blocked" },
    { "sourceId": "qa-plans" }
  ]
}
```

```sh
bin/qa-skills run qa-progress capture-history --input /absolute/request.json
```

The example means `[2026-10-18T16:00:00Z,2026-10-25T16:00:00Z)`.
Dates are real calendar dates; start is inclusive and end is exclusive. Event
admission compares exact instants, including UTC offsets. `observedAt` comes from
the acquisition clock and cannot be supplied in the request. A projection's
`knowledgeCutoff` independently decides which retained observations were known.

Jira uses the shared environment loader; GitHub uses read-only `gh api` GETs.
Set `QA_PLANS_ROOT` to the local qa-plans checkout for read-only run acquisition.
Use `--source-package /absolute/package.json` for retained Jira/GitHub reads.
The existing source-package schema applies; qa-plans still reads its configured
local tree. A completed capture replay verifies retained evidence and reads no
provider, including local files.

`--main-root` uses the shared primary-checkout resolver. Production artifacts
are `<primary>/output/qa-progress/history/runs/<captureId>/`. For a copied-store
pilot, explicitly isolate artifacts:

```sh
QA_PLANS_ROOT=/absolute/qa-plans bin/qa-skills run qa-progress capture-history \
  --input /absolute/pilot-request.json \
  --fixture-root /absolute/pilot/history-artifacts
```

Fixture artifacts use `<fixture-root>/runs/<captureId>/`. Supply either root
option. The command does not enter collection/daily execution or the canonical
progress store and does not create candidates, confirmations, labels, bot
messages, deliveries, report packages, or latest-live pointers.

## Integrity and recovery

`context/request.json` binds interval, principal, source definitions and offline
package digest. A changed request under the same capture identity conflicts.
Sanitized page evidence and source receipts live beneath `source/<source-key>/`;
`ledger/<source-key>.json` binds every completed attempt by hash. A capture-wide preflight checks every source before any provider read,
including before the first capture manifest exists. Each ledger must name
exactly the published attempt receipts in numeric order, retaining every hash
and manifest-bound prefix. Missing, dropped, duplicate or reordered ledger
entries are integrity failures. A published receipt without its ledger fails
closed, including a receipt-written/ledger-not-written crash; investigate that
boundary rather than adopting the receipt or rereading the provider. Raw-page-only
attempt directories remain pending and retry with a fresh attempt number. A per-run writer
lock excludes competing captures. Read-only shared facts use stable provider
identity and revision under the history namespace's `facts/` tree.

Each acquisition attempt retains its own pages. Interrupted live traversals
restart with a new attempt; opaque cursors are never persisted. Complete and
unconfigured/unsupported source receipts are replayed. Failed, denied or partial
sources retry while completed sources are verified and skipped. New attempts
retain earlier bytes and never splice remote traversals into a complete page set.
Use a fresh capture identity for new evidence after a terminal unavailable result.

`ledger/capture.json` selects a hash-bound immutable
`reports/capture-<digest>.json`. `reports/capture.json` is a convenience status
copy. Missing or altered accepted evidence raises `INTEGRITY_FAILURE`; changed
immutable identity/revision records a failed source attempt with a keyed
`source-conflict` gap, excludes that attempt's conflicting observations, and
returns exit code 3 / `SOURCE_CONFLICT`. Other sources continue and the verifiable
capture remains consumable by the projector. Accepted global fact bytes stay
unchanged. Altered request bindings still refuse the capture before acquisition.
Preserve evidence and investigate these errors instead of replacing accepted bytes. An interrupted
manifest publication resumes from verified source receipts.

## Coverage and direct consumers

A source receipt separates `read` from `historicalCoverage`, retaining bounds,
actual observation span, query/version, required/present fields, page hashes,
terminal/cap/omission flags, keyed gaps, and normalized facts. Complete empty reads
and unavailable sources remain distinct. Current selection and mutable files
provide at most partial historical population coverage:

- Jira current labels/status cannot reconstruct removed labels, reopened issues,
  or old verification outcomes. Missing event times and truncated comments stay
  keyed gaps. Fetch time, updated time and file mtime never substitute for events.
- GitHub retains pages on later errors. Caps, short pages, incomplete results and
  missing pull detail remain gaps; merge time comes from pull detail.
- qa-plans requires coherent Summary All TC counts, retains source byte hashes
  and run/candidate identity, and records current snapshots. Deleted runs and
  earlier verdicts are unproven. Run-start selection does not establish monthly
  quality population.
- RTT inventory, script-fix, RCA and unsupported source kinds are unavailable.

For AI Validation Metrics, Run start bounds Feature execution evidence only; it
does not establish candidate cohort membership or candidate event time. Candidate
quality uses the native producer firstRecordedAt contract, independently of Run-start history; legacy without proof stays unknown. This does not turn old history snapshots into first-write proof. The selected-span native capture contract is
available. Historical report-ticket ownership and package orchestration are not
the current calendar dashboard delivery contract.

Import `readHistoryWindow` and `historyDailyCollection` from
`scripts/lib/history/index.mjs` for direct record consumption:

```js
const evidence = readHistoryWindow({
  captures: ['/absolute/history/runs/pilot-20261019-26'],
  window: { start: '2026-10-19T00:00:00+08:00', end: '2026-10-26T00:00:00+08:00' },
  knowledgeCutoff: '2026-10-29T00:00:00Z',
})
const collection = historyDailyCollection(evidence)
```

The verified interface returns observations, interval-aware coverage, source
states, receipts, gaps and exact fact provenance. It deduplicates overlapping
identity/revision references and selects the latest eligible mutable snapshot
per fact identity before event-window admission. Earlier observation time stays
retained. A cutoff before acquisition produces unavailable history rather than
zero. Wider day/week/month windows retain uncovered intervals. The daily adapter
feeds existing `dailyModel`/`featureStream` directly; it does not consume package
or daily totals. Full weekly/monthly reports, M12/M13 formulas, report refresh and
calendar-day package orchestration remain owned by their existing tickets.
