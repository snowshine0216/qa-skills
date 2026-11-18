# Spec: `outcomes` (automation-review, V1)

Status: **draft for approval, 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`, `review-run`.

## Objective

Record, as append-only events, every later fact that tells whether an earlier call was right, so
the scorecard can settle it and the rules can use it. This is how a POSSIBLE PROD call later becomes
"genuine prod" or "not an issue" without anyone editing an old run.

## Who records what

| Truth | Recorded by | Where |
|---|---|---|
| Hand verdict (local executor) | `hand-check` | `outcomes.jsonl` `hand-verdict` + `hand/<slug>.json` |
| Hand verdict (done by a person) | `run.sh outcome add … --event hand-verdict` | `outcomes.jsonl` |
| **Clearance attribution** | every review run, for every open call of a TC seen passing | `outcomes.jsonl` `clearance` |
| Known issue promoted | `run.sh known add --from-case …` | registry + `outcomes.jsonl` `known-promoted` |
| Jira defect naming the TC, and its genuineness | the scorecard's Jira reader and settle step (already exists) | scorecard ledger. Not duplicated here |
| Script fix merged and green for 14 days | the scorecard's fix rows (already exists) | scorecard ledger |
| Your answer ("this call was wrong / right") | the scorecard's Needs-your-input queue | `corrections.jsonl`, the single owner-answer store |

`jira-linked` and `fix-green` stay reserved event kinds in the contract. V1 does not write them,
because the scorecard derives both from its own sources and one fact must not have two writers.

## Clearance attribution

- **Open calls** = earlier calls (any origin: this skill's, and Grok's from the scorecard ledger,
  read-only) on a TC that have not settled yet, at most 30 days old. If the ledger is missing or
  locked, only this skill's open calls are used, and the run notes `GROK_OPEN_CALLS_UNAVAILABLE`.
  It never fails the run.
- **Seeing a pass:** a TC counts as passing in this run only when its spec ran in a completed
  build and the TC is not in that build's failed list. For jobs with open calls, gather fetches the
  console even when the build is green (bounded by the open-call list). A job that didn't run the
  spec gives no evidence.
- **Attribution (pure):** `specChanged` = `git log <failCommit>..<passCommit> -- <spec> <helpers>`
  is non-empty; `productChanged` = the Library build differs. The attribution is
  `test-changed-only`, `product-changed-only`, `both` or `neither`.
- **Settling:** `test-changed-only` settles an open POSSIBLE PROD call as a false prod call, and an
  open SCRIPT call as a correct one (owner, 2026-11-18). This applies to Grok `review.*` rows too:
  the scorecard reads the event by TC. The other attributions are shown, not settling.
- One event per (open call, first passing run). A later pass doesn't add another event.

## History API (pure, used by `review-run` → `rule-engine`)

`historyFor(caseKey, { runs, outcomes, asOf })` → the last 5 calls with class, hand verdict and
clearance, the latest owner-confirmed decision (if any), and the open calls.

## Testing strategy

Pure tests: pass detection (spec didn't run → no evidence); each attribution case; one event per
open call; Grok open calls found by TC; the history window. An integration test over two
consecutive materialized runs: a POSSIBLE PROD call in run 1, a pass with only the spec changed in
run 2 → one `test-changed-only` event that settles the run-1 call.

## Success criteria

1. Recording a hand verdict, a clearance or a promotion never rewrites an earlier run's files (test:
   the run-1 folder's hashes are unchanged).
2. Each truth has exactly one writer (the table above). The scorecard spec reads, never re-derives,
   these events.
