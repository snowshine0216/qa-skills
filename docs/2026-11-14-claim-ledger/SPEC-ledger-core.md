# Spec: `ledger-core` (harness-scorecard, Stage 1)

Status: **approved 2026-11-14**. Module of [CAPABILITY-MAP-stage-1.md](CAPABILITY-MAP-stage-1.md).
Authoritative metric definitions: [METRICS-CATALOG.md](METRICS-CATALOG.md). This spec defines
how they are stored, computed and checked. It does not redefine them.

## Objective

Give every other module one trustworthy core:

1. **A claim-row format** that readers emit and nothing else interprets differently.
2. **An append-only local store** for rows, source receipts, the seen-key registry and corrections.
3. **Pure metric functions**, one per catalog id, that return a `Result` with an explicit
   state (`ok`, `partial`, `unavailable`, `error`, `later-stage`) and never a silent 0.
4. **Checks that make wrong numbers visible**: runtime invariants, `--trace` to source, and
   corrections with an audit trail.

User stories:
- As the owner, I can ask "how was `defect.precision` computed for 2026-11-01 → 11-14,
  project BCIN?" and get the value, k/n, CI, pending count, corrected count, state, and every
  contributing row with its source.
- As the owner, I can correct a row's verdict with a reason. The correction survives a
  rebuild of the ledger and is exported and imported as JSON.
- As a reader author, I emit rows that pass `validateRow` or I get a precise rejection reason.
  I never compute metrics.

## Tech stack

- Node 22.13+ / 23.4+ (repo `.nvmrc`), ESM, no new npm dependencies.
- `node:sqlite` through `lib/nodeSqlite.mjs` (`loadNodeSqlite`).
- Data root through `lib/run-trace/paths.mjs` `resolveMainRepoRoot` (`QA_SKILLS_MAIN_ROOT` overrides).
- Wilson CI: `lib/stats/wilson.mjs`, moved from qa-progress in the retirement step with the
  same tests and behavior.
- Tests: vitest.

## Commands

```bash
# Unit + integration tests for this module
npx vitest run skills/harness-scorecard/scripts/test/ledger skills/harness-scorecard/scripts/test/metrics lib/stats

# Full suite before any commit
npm test

# CLI provided by this module (collector adds `collect`, scorecard-ui adds `serve`)
bash skills/harness-scorecard/scripts/run.sh status [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--project K] [--view V] [--job J] [--model M]
bash skills/harness-scorecard/scripts/run.sh status --metric defect.precision --trace
bash skills/harness-scorecard/scripts/run.sh corrections add --row <rowId> --set verdict=not-real --reason "<text>"
bash skills/harness-scorecard/scripts/run.sh corrections export --out <file.json>
bash skills/harness-scorecard/scripts/run.sh corrections import --in <file.json>
bash skills/harness-scorecard/scripts/run.sh --self-test
```

The CLI prints JSON to stdout (`{ apiVersion: "harness-scorecard/v1", exitCode, ... }`).
Exit codes: 0 ok · 1 invariant or validation failure · 2 environment (Node, store path).

## Project structure

```
skills/harness-scorecard/
  SKILL.md                         name, description, command: scripts/run.sh
  scripts/run.sh                   loads the Node runtime (lib/bash/nodeRuntime.sh), execs run.mjs
  scripts/run.mjs                  CLI boundary: parse args → call pure core → print JSON
  scripts/lib/ledger/
    schema.mjs                     ROW_SCHEMA, LANES, validateRow(row) → {ok, errors}     (pure)
    rowId.mjs                      stable ids: `${lane}:${naturalKey}`                     (pure)
    latest.mjs                     latest revision per row id; apply corrections          (pure)
    corrections.mjs                correction record, validate, export/import format      (pure)
    seenKeys.mjs                   presence transitions listed → gone → archived           (pure)
    store.mjs                      sqlite open/migrate/append/read                         (I/O)
  scripts/lib/metrics/
    catalog.mjs                    one entry per catalog id: dims, requiredSources, stage
    result.mjs                     buildResult(...) → Result with state rules              (pure)
    genuineness.mjs                catalog §6 rules → real | not-real | unconfirmed | pending (pure)
    pipeline.mjs  defect.mjs  fix.mjs  skills.mjs   metric functions by family           (pure)
    invariants.mjs                 runtime checks over rows + results                      (pure)
    filters.mjs  aggregate.mjs     time span, dimension filters, breakdown (from the prototype)
    trace.mjs                      rows behind a Result, with source refs                  (pure)
  scripts/test/ledger/*.test.mjs   mirrors scripts/lib/ledger
  scripts/test/metrics/*.test.mjs  mirrors scripts/lib/metrics
lib/stats/wilson.mjs + lib/stats/tests/wilson.test.mjs
```

Data (not in git): `<primary>/output/harness-scorecard/ledger.sqlite` and
`corrections.jsonl` (catalog §8).

## Data contracts

```js
// Claim row (append-only; a changed fact = a new revision of the same id)
{
  id: 'defect:BCIN-10526',               // `${lane}:${naturalKey}`, stable across refreshes
  revision: 3,                           // assigned by the store
  lane: 'defect',                        // pipeline-tc | defect | fix | verify | plan-scenario | run-finding | author-pr | escape
  date: '2026-10-30',                    // the AI action date (catalog §1)
  project: 'BCIN', view: null, job: null, model: null,  // null = unknown, never ''
  facts: { labels: ['ai-discovered','ai-filed'], resolution: 'Done', archived: false, mergedPrs: 2 },
  source: { kind: 'jira-search', ref: 'jira:BCIN-10526', hash: 'sha256:…', readAt: '2026-11-14T10:30:00Z' },
}

// Source receipt (one per source per refresh)
{ sourceId: 'grok-summary-json', startedAt, finishedAt, status: 'ok'|'partial'|'failed',
  itemsRead: 14, itemsExpected: 32, quarantined: [{ ref, reason }], error: null }

// Seen key
{ key: 'BCIN-10526', firstSeenAt, lastListedAt, presence: 'listed'|'gone'|'archived', lastCheckedAt }

// Correction (append-only; latest per rowId + field wins)
{ id, rowId, field: 'verdict', from: 'unconfirmed', to: 'not-real', reason: '…', actor: 'owner', at }

// Result (what every metric function returns)
{ metricId, state: 'ok'|'partial'|'unavailable'|'error'|'later-stage',
  kind: 'rate'|'count', k, n, pending, value, ci: { lower, upper } | null, count,
  coverage: { read, expected }, corrected, reason, lastGood: { value, at } | null }
```

State rules (`result.mjs`), applied in this order:
1. Catalog stage > 1 → `later-stage`.
2. Any required source with no receipt, or a `failed` receipt with zero usable rows → `error`.
3. n = 0 (rates) → `unavailable`.
4. Any required source `partial`/`failed`, or any quarantined item in scope → `partial`.
5. Otherwise → `ok`.

## Code style

Pure functions with explicit inputs, early returns, no mutation, at most ~20 lines each, and
modules under 200 lines. I/O only in `store.mjs` and `run.mjs`.

```js
// scripts/lib/metrics/defect.mjs
import { genuineness } from './genuineness.mjs'
import { buildResult } from './result.mjs'

const isAiClaim = (row) => row.facts.labels.some((l) => l === 'ai-discovered' || l === 'ai-filed')

const toUnit = (row) => {
  const verdict = genuineness(row)            // 'real' | 'not-real' | 'unconfirmed' | 'pending'
  if (verdict === 'pending' || verdict === 'unconfirmed') return { row, hit: null }
  return { row, hit: verdict === 'real' }
}

export const defectPrecision = (rows, ctx) =>
  buildResult('defect.precision', rows.filter((r) => r.lane === 'defect' && isAiClaim(r)).map(toUnit), ctx)
```

## Testing strategy

| Level | What | Where |
|---|---|---|
| Unit (pure, no mocks) | `validateRow` accepts and rejects; row ids are stable; latest revision plus corrections; seen-key transitions (a failed or partial search never marks anything gone or archived); every genuineness rule and its precedence, incl. the 2026-11-14 survey cases (verified + Will Not Fix → unconfirmed) | `scripts/test/ledger/`, `scripts/test/metrics/genuineness.test.mjs` |
| Unit, one file per metric family | Table-driven: one test per catalog row covering population, hit, pending, 0/0 → `unavailable`, all pending, a defect with both labels counted once, legacy verify label, unknown dimensions, and corrected rows counted | `scripts/test/metrics/*.test.mjs` |
| Unit | State precedence in `buildResult`; every invariant fires on a crafted violation and stays quiet on valid data | `result.test.mjs`, `invariants.test.mjs` |
| Integration (real temp dir, real sqlite) | append → read latest; schema migration from an empty file; corrections export → import round-trip is byte-stable; the store refuses to update rows in place | `scripts/test/ledger/store.test.mjs` with `mkdtempSync` |
| Subprocess smoke | `run.sh --self-test` exits 0; `run.sh status` on an empty store prints every metric as `error` with reason `SOURCE_NOT_COLLECTED` (state rule 2) and exits 0 | `scripts/test/cli.test.mjs` with `spawnSync` |

TDD for every function (RED first). The answer-key reconciliation over real data is owned
by `grok-pipeline-reader` (Milestone 1) and `collector`.

## Boundaries

- **Always:** TDD; pure metric code; validate every row at the store boundary; record a
  receipt for every source read; show n and the state; keep corrections append-only;
  explicit-path commits (`git add <paths>`).
- **Ask first:** changing the row or Result contract after Milestone 1; adding a dependency;
  touching another skill (except the approved qa-progress retirement and the two approved
  follow-ups); changing the catalog.
- **Never:** write to Jira, GitHub, Jenkins or `~/Work`; show 0 for missing data; delete or
  rewrite corrections; update a stored row in place; store credentials or PII beyond issue
  keys and project keys; use `git stash`.

## Success criteria

1. Every catalog id with stage 1 has a metric function and a table-driven test. A test
   fails if the catalog lists an id with no function, or a function exists that isn't in
   the catalog.
2. A metric whose required source is missing returns `error` with a reason; n = 0 returns
   `unavailable`. Neither ever returns `value: 0`.
3. `status --metric <id> --trace` lists exactly the rows counted in k, n and pending, each
   with its source ref.
4. A correction changes the metric on the next `status`, is shown as `corrected: 1`, and
   survives deleting `ledger.sqlite` and importing the exported corrections.
5. Each runtime invariant has a failing-case test, and a violation sets `state: 'error'`
   with the invariant name as the reason.
6. `npm test` is green, with no new red files.

## Open questions

None blocking. The Jira field for "QA owner" used by `verify.coverage` is confirmed while
writing `jira-github-reader`'s spec.
