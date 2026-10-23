# Optional QA benchmark

Run on demand; the planning and run skills do not depend on this script:

```sh
node skills/qa-test-run/scripts/benchmark.mjs --root /path/to/qa-plans
node skills/qa-test-run/scripts/benchmark.mjs --offline --root /path/to/qa-plans
```

Without `--root`, `QA_PLANS_ROOT` comes from the environment or the shared
`lib/env.mjs` .env configuration. A missing root fails clearly. `--now` accepts an
ISO timestamp for a reproducible generation time. `--help` prints usage.

The only generated document is `<root>/BENCHMARK.md`, atomically replaced after
all local runs validate. Every `<KEY>/runs/<run>/test-results.md` goes through
`lib/qa-plans/readRun.mjs`. Source plans, runs, human verdicts, full reasons and
Jira cells are never written. Missing or malformed local run documents are errors,
including old runs outside the metric window; they are never silently omitted.

## Calculation choices

- The last 30 days are the inclusive interval `[now − 30 × 24 hours, now]`.
  All local runs are read, and only runs in that interval enter the four summary
  tables, false-alarm reason counts, held-back and awaiting-verdict counts.
  The separate awaiting-verdict list includes every blank-verdict candidate in
  nonfuture history, including runs older than 30 days, with a link to its
  Defect candidates section in the source `test-results.md`. List order is by
  run timestamp, feature, run name, then candidate document order; identical
  candidate IDs in separate runs remain separate linked entries.
- Header timestamps determine history; filesystem mtime and run folder names do
  not supply dates. Explicit ISO offsets are honored. Offset-free prototype
  timestamps and existing `YYYYMMDD-HHMM` run headers use the owner's
  Asia/Shanghai `+08:00`, independent of host TZ. New run headers should use
  ISO-8601 timestamps with an explicit offset.
- The last 10 judged candidates span all nonfuture run history. Blank and
  `needs-info` verdicts are excluded before taking the final 10. Equal timestamps
  sort by feature name, then run name, then original candidate document order.
  These are run timestamps, since the documents have no per-verdict dates.
- The warning requires 10 judged candidates and precision strictly below 50%.
  With fewer than 10, the report shows the available denominator without warning.
  Top-reason frequency ties sort alphabetically. A blank false-alarm reason is
  counted as `unspecified`; other reasons use the reader's `reasonCategory`.
- Held-back rows are only Findings of kind `product (suspected)` with human
  verdict `real`; they do not enter candidate precision. Awaiting verdict counts
  only blank Defect candidate verdicts. No-data precision is `0 / 0 (no data)`.

## Jira boundary

The default adapter loads shared configuration through `lib/env.mjs` and invokes
`skills/jira-cli/scripts/jira-run.sh issue list --jql 'project IS NOT EMPTY AND parent = KEY AND type = Defect'
--raw --paginate OFFSET:100`. Authentication remains owned by that wrapper.
The explicit all-project scope avoids the CLI profile narrowing a feature query.
The installed CLI's `issue list --help` documents those arguments, and
`skills/jira-cli/references/strategyagile.md` defines the parent hierarchy.
Pages continue until their reported total or a short final page; repeated or
incomplete pages and missing required fields cause a visible skipped note.
Each external command has a 10-second timeout.

Jira sections cover all features with a nonfuture run, through generation time.
An escape is a distinct child defect created strictly after the feature's earliest
recorded run, without `qa-bot-found`. This counts it once when several runs precede
it. Disagreements list bot-found child defects with a done status category (or
Closed/Done/Resolved status) resolved as Not a Defect, Works as Designed, or Cannot
Reproduce. They ask for human re-marking without changing any verdict.

Any failed feature query skips both Jira sections with a visible note; local
metrics still render. `--offline` explicitly skips remote calls. The injectable
`jiraAdapter({ execute, config })` boundary and `generateBenchmark({ root, now,
jira })` support temporary directories, fake external processes and a fixed clock.
No real Jira or personal qa-plans tree is required by the tests.
