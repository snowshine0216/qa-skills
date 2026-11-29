// The scorecard ledger's lanes (SPEC-ledger-core §Data contracts). rowId and the row schema share
// this list; it lives in lib/ because automation-review builds pipeline-tc row ids too.
// `clearance` (SPEC-scorecard-areview §2, T20): one row per clearance Outcome of automation-review,
// keyed by the row id of the call it names (Grok or areview); evidence the review.* / areview.*
// settlement joins, like the fix and defect lanes.
// `areview-schedule` (T21): one row per schedule-log.jsonl line; areview.on-schedule works out the
// due slots from them. `areview-run` (T21): one row per automation-review run.json (state, times,
// phases) for duration.per-run:areview. `areview-schedule-settings` (T23): one row per
// schedule-settings.jsonl line; areview.on-schedule rebuilds the weekday slots from them.
// `run-cost` (SPEC-verify-areview-cost §4.8): one row per (session, run folder) splitting the session's
// usage into that run's steps; the session-usage row keeps the session total.
// `formal` (SPEC-scorecard-formal-tab §1): one row per formal record (TLC run, coverage, result, PBT run,
// base surface, backlog item, plan folder); facts.kind names which.
// `delivery-feature` / `delivery-defect` / `delivery-pr` (SPEC-feature-delivery §4): one row per
// feature × release, defect × release and PR × defect key; the id carries the release (plan D3).
// `delivery-customer` (T6): one row per customer defect × release from the release's customer search
// (the "not mapped" denominator of customer.by-feature). `delivery-causation` (T6): one row per
// customer-defect-analysis causation.json that names a validated introducing PR (attribution method 1).
// `delivery-sample` (T7): one row per sampled attribution of a "Check a sample" draw, derived on read
// from delivery-samples.jsonl and never stored; the owner's right / wrong / can't tell is a correction on it.
// `delivery-blame` (T8): one row per customer defect × release: its merged fix PRs, the lines they changed and
// the changes that last touched those lines (attribution method 3, SPEC-feature-delivery § 15).
// `explore-run` (SPEC-nft-feature-stage §2): one row per qa-test-explore run folder, its state only (display).
// `task-metric` (SPEC-pipeline-scope D6): one row per qa-task-metrics/v1 file (output/**/metrics/*.json), from the
// `taskmetrics` collect source.
export const LANES = Object.freeze(['pipeline-tc', 'fix', 'defect', 'verify', 'plan-scenario', 'run-finding', 'author-pr', 'escape', 'session-usage', 'feature', 'clearance', 'areview-schedule', 'areview-run', 'areview-schedule-settings', 'run-cost', 'formal', 'delivery-feature', 'delivery-defect', 'delivery-pr', 'delivery-customer', 'delivery-causation', 'delivery-sample', 'delivery-blame', 'task-metric', 'explore-run'])
