# Stage 3 Task 1 report — campaign state foundation

## Scope

Implemented the isolated plan-quality campaign contract: command parsing, immutable
campaign configuration and paths, append-only event replay/projection, and attempt
leases. The static cohort now contains only BCVE-6124, BCFR-4963, and BCED-5432;
trial and judge state is no longer stored in `cases.json`.

## RED evidence

Before production modules existed, ran:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
```

Result: six failed suites / zero tests executed. Each failed with `Cannot find
module '../../lib/campaign/<module>.mjs'`, covering `cliArgs`, `campaignConfig`,
`campaignPaths`, `eventStore`, `campaignProjection`, and `lease`.

## GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
Test Files  6 passed (6)
Tests  10 passed (10)
```

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --maxWorkers=1
Test Files  9 passed (9)
Tests  18 passed (18)
```

`git diff --check` completed with exit code 0. A repository-wide `npm test --
--maxWorkers=1` was started; its Vitest subprocess remained active after the
command harness returned without a terminal result, so it is not claimed as a
passing gate here.

## Files

- `lib/campaign/cliArgs.mjs`: explicit six-command parsing and identity rejection.
- `lib/campaign/campaignConfig.mjs`: immutable campaign and case-manifest validation.
- `lib/campaign/campaignPaths.mjs`: attempt-qualified owned paths.
- `lib/campaign/eventStore.mjs` and `campaignProjection.mjs`: append/replay,
  atomic projection replacement, drift reporting, terminal-attempt fencing.
- `lib/campaign/lease.mjs`: `wx` lease claim, stale-owner diagnostics, terminal-only release.
- `campaigns/golden-backtest-v1/campaign.json`: cohort, lanes, trial policy,
  model policy, stop gates, output root, answer-set references, and approved SE URLs.
- `cases.json` and focused tests.

## Self-review

- All state transforms return new objects and I/O/clock dependencies are injected.
- Every attempt path includes case, lane, trial, and attempt.
- No live retrieval, measured trial, sibling-plan option, or answer-set workspace
  behavior was added.
- The design document does not retain the approved Figma canonical URLs (only the
  required capture views); this task avoids inventing URLs and marks the two
  capture-required cases. A later source of truth is required to pin those URLs.

## Commit

`708f21b4eccbff842c4e133ba0b1f339c559491b` — `feat(qpo): add plan-quality campaign state foundation`

## Fix round 1/5 — review findings

### RED evidence

After adding the Critical/Important regression coverage, ran:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
```

Result: four failed files / seven failed tests. The failures demonstrated the
pre-fix behavior: CLI returned `caseId` and accepted trial 4; campaign config
was shallow-frozen and accepted an extra lane; projection accepted an incomplete
identity; lease release accepted caller-provided state rather than its durable
event dependency. The serialization test was then tightened to assert the
injected transaction lock is invoked for each append.

### GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign skills/qa-plan-orchestrator/benchmarks/plan-quality/test/cases.test.mjs --maxWorkers=1
Test Files  7 passed (7)
Tests  15 passed (15)
```

`git diff --check` completed with exit code 0.

### Changes and self-review

- `eventStore` now requires an injected projection transaction lock and executes
  durable append, replay, and atomic projection publication inside it.
- Lease release now asks an injected durable-terminal-event predicate; it no
  longer trusts a caller boolean.
- Projection validates full snake-case identities, deep-freezes its results,
  and snapshots drift values.
- Campaign validation freezes nested data, permits exactly the approved cohort
  and two lanes, and validates a supplied case-manifest binding. CLI emits the
  same snake-case identity and rejects trials beyond lane limits.
- Restored the three-case frozen input digest, cutoff, analysis identity, and
  Golden source/obligation digest assertions.
- Deferred by instruction: direct `campaignPaths` identity validation and
  non-contention lease-open error classification.
- Canonical Figma URLs remain unavailable in approved sources and were not
  invented.

### Commit

`8a54c02a8a61381dd8ae42eac553450e1cbb2f22` — `fix(qpo): harden campaign state safety`

## Fix round 2/5 — semantic projection drift

### RED evidence

Added an order-independence case and ran:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs --maxWorkers=1
Test Files  1 failed (1)
Tests  1 failed | 3 passed (4)
```

The new assertion expected `drift: false` for equivalent `attempts` maps with
reversed insertion order; the prior JSON serialization comparison returned
`drift: true`.

### GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs --maxWorkers=1
Test Files  1 passed (1)
Tests  4 passed (4)
```

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign skills/qa-plan-orchestrator/benchmarks/plan-quality/test/cases.test.mjs --maxWorkers=1
Test Files  7 passed (7)
Tests  16 passed (16)
```

`git diff --check` completed with exit code 0.

### Changes and self-review

`campaignProjectionDrift` now recursively canonicalizes object keys before
comparison and when exposing frozen snapshots. Arrays retain their original
order, inputs are not mutated, and semantically different values still compare
as drift. Deferred Minor findings and unavailable Figma URLs were not touched.

### Commit

`6cb9b9b3b8db5996c462d242993cc932d4ffb096` — `fix(qpo): compare campaign projections semantically`
