# Stage 3 Task 4 report — evaluation and evidence archives

## Scope

Implemented the plan-quality campaign exact evaluator, semantic archive boundary,
reconciliation, and Markdown report builder with focused fixture-style tests. The
work is pure except for explicitly injected semantic archive boundaries.

## RED / GREEN evidence

The initial focused test run failed before test collection because the four owned
modules did not exist:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
```

After the minimal implementation, the same test exposed three contract defects:
invalid coordinate evidence was discarded wholesale, paired judge dispatch called
the numeric loop variable rather than the runner, and invalid reconciliation rows
did not link their exact evidence. Those failures were corrected before the final
refactor.

Final verification:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
Test Files  1 passed (1)
Tests  8 passed (8)

npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
Test Files  14 passed (14)
Tests  46 passed (46)

git diff --check
exit 0
```

## Delivered behavior

- `exactChecks.mjs` fail-closes all thirteen required invariants and returns an
  immutable `valid`/`invalid` result with a named coordinate set for each check.
- `semanticArchive.mjs` maps Golden comparison to `qa-plan-comparator` and the
  dedicated-defect comparison to `qa-gap-analyzer`; it refuses an existing
  canonical directory, hashes the complete directory, verifies a no-replace
  whole-directory archive receipt, and requires two attempt-qualified archives.
- `reconciliation.mjs` emits only `covered_exact`, `covered_semantic`,
  `missing`, `needs_human_review`, and `invalid`; disagreement and invalid rows
  are outside denominators.
- `reportBuilder.mjs` renders exact and semantic evidence in separate tables,
  emphasizes invalid/disagreement states, and renders all supplied row artifacts
  as links.

## Concerns

The future command integration must supply trusted frozen evidence, canonical
gap-miner directory adapters, and no-replace directory archival adapters. This
task deliberately performs no source retrieval or plan execution.

## Fix round 1/5 — trust-boundary corrections

### Adversarial RED evidence

The focused evaluation suite was changed to require a constructed exact evaluator,
service-owned roots, independently hashed archive destinations, captured
identities, and archive-backed judge provenance. Before the implementation update:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
Test Files  1 failed (1)
Tests  9 failed | 1 passed (10)
```

The failures covered the missing constructed evaluator, caller-selected archive
roots, missing destination hashing, mutable attempt coordinates, and discarded or
duplicate judge evidence.

### GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
Test Files  1 passed (1)
Tests  10 passed (10)

npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
Test Files  14 passed (14)
Tests  48 passed (48)

git diff --check
exit 0
```

### Corrections

- Exact evaluation now captures immutable expected identity and frozen,
  coordinate-bound evidence at construction. Runtime caller flags are ignored,
  and absent or malformed identity is invalid.
- Semantic evaluation owns resolved gap-miner and archive roots, derives all
  attempt directories beneath them, captures identity before asynchronous I/O,
  and compares the independently hashed archive destination with both receipt
  digests and the source hash.
- Reconciliation requires exactly two independent, correctly named,
  archive-backed judge outputs for every declared applicable judge. It preserves
  all applicable judge results and invalidates malformed, missing, duplicate,
  or empty evidence.
- Invalid exact checks and reconciliation rows carry immutable missing-evidence
  artifacts when no supplied artifact is valid, so the report has a link for
  every row.

## Fix round 2/5 — issued receipt boundary

Adversarial coverage now rejects traversal-like `.`/`..` identity segments,
caller-supplied exact objects, and caller-shaped semantic pairs. Reconciliation
is constructed with campaign-owned exact and semantic receipt readers and reads
exactly two immutable archiver-schema receipts (`run` 1 and 2) per declared
judge. Their role, attempt identity, source/destination digests, and no-replace
receipt are validated as one contract.

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
Test Files  1 passed (1)
Tests  11 passed (11)
```

## Fix round 3/5 — captured reconciliation identity

The added race regression first failed when a receipt reader changed the
caller's attempt after the exact receipt read; later semantic reads then used
that changed coordinate. Reconciliation now validates and recursively freezes a
complete segment-safe identity before its first await, and uses that value for
both receipt-reader calls, validation, returned rows, and evidence.

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs --maxWorkers=1
Test Files  1 passed (1)
Tests  12 passed (12)

npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
Test Files  14 passed (14)
Tests  50 passed (50)

git diff --check
exit 0
```
