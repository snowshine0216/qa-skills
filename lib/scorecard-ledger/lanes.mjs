// The scorecard ledger's lanes (SPEC-ledger-core §Data contracts). rowId and the row schema share
// this list; it lives in lib/ because automation-review builds pipeline-tc row ids too.
// `clearance` (SPEC-scorecard-areview §2, T20): one row per clearance Outcome of automation-review,
// keyed by the row id of the call it names (Grok or areview); evidence the review.* / areview.*
// settlement joins, like the fix and defect lanes.
// `areview-schedule` (T21): one row per schedule-log.jsonl line; areview.on-schedule works out the
// due slots from them. `areview-run` (T21): one row per automation-review run.json (state, times,
// phases) for duration.per-run:areview.
export const LANES = Object.freeze(['pipeline-tc', 'fix', 'defect', 'verify', 'plan-scenario', 'run-finding', 'author-pr', 'escape', 'session-usage', 'feature', 'clearance', 'areview-schedule', 'areview-run'])
