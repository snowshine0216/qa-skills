# Task 8 — canonical attempt scoring

## RED

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs`

Failed because `attemptEligibility.mjs` did not exist. The subsequent focused
RED run also showed that generated rows were treated as semantic rows and that
the report counted human-review rows in recall.

## GREEN

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticConsumers.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 5 files / 80 tests.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test`

Passed: 33 files / 319 tests.

`git diff --check` passed.

## Design

- `classifyAttempts` is the single pure authority for exact, reconciliation,
  and byte-validated semantic-snapshot eligibility. It chooses the lowest
  numeric eligible attempt per case/lane/trial and marks later eligible runs
  as `noncanonical_duplicate`.
- `eligibleRows` provides immutable metric-specific rows. Golden and defect
  recall excludes `needs_human_review` and `invalid`; generated rows are used
  only by unsupported-rate; disagreement excludes generated support rows.
- Reconciliation now treats generated scenario rows as exact-only. Valid
  supported rows are `covered_exact`, valid unsupported rows are `missing`,
  and malformed generated coordinates/support mappings fail reconciliation.
- Repository verification, repetition, JSON, and Markdown reporting use the
  same classified attempt set. Contamination deliberately remains a diagnostic
  across every exact-read attempt.

## Residuals

- No known Task 8 implementation residuals. Independent Task 8 review is
  still required before controller marks the task complete.

## Fix round 1 review findings

Review not approved. C1 found that fixture reporting discarded the verified
Task 7 snapshots, so every attempt became ineligible. I1 found that the JSON
and Markdown report hid ineligible/noncanonical attempts. I2 found that report
discovery rejected an earlier exact-invalid attempt instead of preserving it in
the ledger and selecting a later valid canonical attempt. I3 found that the
selector accepted fabricated snapshot-shaped objects without an authoritative
reader marker or complete archive receipt contract.

## Fix round 1 — RED/GREEN

### RED

- Forged/missing semantic reader validation markers, archive issuer/status,
  and judge contract values were accepted as score eligible.
- A filesystem-issued exact-invalid attempt blocked discovery of later valid
  attempts instead of appearing as `ineligible`.
- Fixture six-command reporting did not assert nonzero scoring values, so a
  zero-score regression could pass unnoticed.

### GREEN

- `semanticArchiveReader` emits an immutable reader validation marker; the
  selector requires it along with the full canonical receipt, role, identity,
  digest, expected judge/run pairs, and exact verdict-ID set.
- Report discovery retains hash-verified exact-invalid or reconciliation-invalid
  attempts, while valid exact attempts still validate every current archive
  byte snapshot and fail closed on tampering.
- Fixture reporting carries trusted `semantic_snapshots` separately from compact
  output `semantic_archives`, and the six-command fixture flow asserts Golden
  recall `0.5`, post-cutoff defect recall `1`, unsupported rate `1`, and judge
  disagreement `1`.
- JSON exposes `score_eligible` and `canonical_status`; Markdown includes an
  identity-bearing Attempt ledger.

### Verification

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepositoryDiscovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticConsumers.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCliProcess.test.mjs`

Passed: 6 files / 68 tests. Full campaign-suite verification and independent
re-review remain pending.

## Fix round 2 review findings

Review not approved. Two Important findings remained: attempt eligibility did
not require full snapshot coherence (directory digest, parsed role/verdicts,
and authoritative exact row judge mapping), and top-level Markdown evidence
still rendered the first discovered attempt even when a later attempt was the
canonical score source.

## Fix round 2 — RED/GREEN

### RED

- Snapshot directory-digest drift, parsed result-role drift, an `invalid`
  verdict, and a Golden row assigned the defect judge all remained eligible.
- A report with invalid attempt 1 and canonical attempt 2 could mix attempt 2
  metrics with attempt 1 evidence and denominator.

### GREEN

- Eligibility now requires directory/source/destination digest equality, parsed
  role equality, only `covered`/`missing` verdicts, exact verdict-ID sets, and
  authoritative Golden/defect/generated judge contracts.
- Report evidence, reconciliation table, archive links, and displayed score
  denominator select the canonical eligible attempt, while the full ledger
  remains visible.
- Filesystem coverage includes both exact-invalid and reconciliation-invalid
  earlier attempts, later canonical selection, and valid-archive drift failure.

### Verification

Focused score/report suite: 6 files / 78 tests passed.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --reporter=dot`

Passed: 34 files / 331 tests. `git diff --check` remains pending immediately
before the fix commit; independent re-review remains required.

## Fix round 3 — exact-row schema gate

### RED

An empty `exact.rows` set remained score eligible. The selector also lacked an
explicit allow-list at this boundary, despite later judge checks rejecting most
unknown kinds.

### GREEN

Eligibility now requires a nonempty exact row set whose kinds are exactly
`golden`, `defect`, or `generated`. Golden and defect keep their authoritative
judge contracts; generated-only evidence with empty semantic snapshots remains
valid. Repository regression coverage further proves canonical-attempt semantic
evidence and archive links do not come from the earlier invalid attempt.

### Verification

Focused score/report suite: 6 files / 81 tests passed.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --reporter=dot`

Passed: 34 files / 334 tests. `git diff --check` passed before commit.

## Fix round 4 — exact/reconciliation ledger equality

### Review finding

Review found that eligibility trusted `reconciliation.status: valid` without
proving its rows came from the exact receipt. A generated-only exact attempt
could therefore substitute a Golden reconciliation row, score Golden/exact
credit without the required semantic snapshots, and count as a completed
repetition.

### RED

- Added the generated-only exact plus forged Golden reconciliation reproducer;
  it initially remained eligible, produced Golden/exact metrics, and completed
  repetition.
- Added a mutation table for reconciliation extra, missing, duplicate,
  kind-swapped, and ID-swapped rows, plus duplicate exact rows.
- Added projection mutations for attempt identity, priority, post-cutoff,
  generated coordinate, support coordinates/references, unsupported state,
  embedded exact evidence, and a kind-invalid disposition.

### GREEN

- Score eligibility now requires unique exact and reconciliation ledgers with
  an exact one-to-one `{kind,id}` mapping and equal cardinality.
- Every reconciliation row must carry the same attempt identity, agree with
  the trusted exact row for every carried projection, preserve its embedded
  exact row when present, and use a kind/status-allowed disposition. Exact
  `covered` is the only source of `covered_exact`; generated exact rows map
  only `covered` to `covered_exact` and `missing` to `missing`.
- Aggregate report fixtures now derive coherent exact and reconciliation rows
  and attach both reader-valid semantic snapshots for every Golden/defect
  judge. Generated-only evidence cannot synthesize Golden/defect score rows.

### Verification

Focused score/campaign suite passed: 7 files / 123 tests.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --reporter=dot`

Passed: 34 files / 351 tests. Changed modules remain below 200 lines and
`git diff --check` passed. No known Task 8 residual remains; independent
round-4 re-review is still required.

## Fix round 5 — mandatory projection and displayed denominator

### Review findings addressed

- Reconciliation eligibility previously allowed omitted projection fields and
  did not derive the row receipt/evidence contract from trusted exact rows and
  validated semantic snapshots.
- Markdown displayed a persisted reconciliation denominator rather than its
  canonical metric-eligible row count.

### RED

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs`

Failed as expected: a reconciliation row without required derived evidence was
still score eligible, and Markdown rendered stored `eligible: 99` instead of
the one canonical eligible Golden row.

### GREEN

- Added `reconciliationProjection.mjs`, a pure shared derivation and strict
  equality checker used by both reconciliation issuance and attempt
  eligibility. Every accepted reconciliation row now carries the exact
  identity, flags, coordinates/support data, evidence artifact, embedded exact
  row, semantic receipts, and derived disposition; omission or tampering fails
  eligibility.
- Exact-missing Golden/defect rows derive `covered_semantic` only for two
  covered runs, `missing` only for two missing runs, and
  `needs_human_review` for a mixed pair. Generated rows remain exact-only.
- The Markdown score denominator is recomputed from canonical metric-eligible
  recall rows. Discovery fixtures prove canonical attempt selection through
  attempt-specific exact evidence and archive coordinates, not a stored total.

### Verification

Focused suite:

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepositoryDiscovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticConsumers.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 5 files / 108 tests.

Final focused regression:

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reconciliationProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs`

Passed: 3 files / 71 tests.

Full campaign suite:

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --reporter=dot`

Passed: 35 files / 372 tests. `git diff --check` passed. Changed production
modules and Task 8 test files are each at or below 200 lines.

### Residual risk

The reconciliation projection schema is intentionally strict: legacy receipts
that omit now-mandatory projection fields are ineligible and require
regeneration. Fresh independent review remains the approval authority.

## Fix round 6 — reject shadow semantic provenance aliases

### Finding

A canonical eligible `covered_semantic` reconciliation row could carry a
forged legacy `semantic` alias alongside valid `semantic_receipts`. The alias
was not part of the equality contract and was passed through unchanged into
report JSON, allowing missing verdicts and forged destinations to survive.

### RED

Added a regression with valid covered `semantic_receipts` plus a forged legacy
`semantic` alias containing an omitted verdict and `/forged` destination.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs`

Failed as expected: the attempt was `score_eligible: true` and `canonical`,
rather than `score_eligible: false` and `ineligible`.

### Implementation

- Removed the legacy `semantic` alias from reconciliation issuance; canonical
  `semantic_receipts` is now the only reconciliation receipt field.
- Made reconciliation projection matching an exact schema check: every row
  must contain exactly the canonical projection fields, rejecting all shadow
  provenance fields.
- Made report JSON serialize reconciliation rows through the canonical
  projection, so rejected input aliases cannot appear in the attempt ledger.
- Migrated affected reconciliation consumers to `semantic_receipts`.

### GREEN

Focused regression:

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs`

Passed: 1 file / 55 tests.

Covering campaign tests:

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reconciliationProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluationArchiveReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticConsumers.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 5 files / 106 tests.

### Full campaign suite

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test --reporter=dot`

Passed: 35 files / 373 tests.

`git diff --check` passed.

### Files changed

- `lib/campaign/reconciliation.mjs`
- `lib/campaign/reconciliationProjection.mjs`
- `lib/campaign/reportBuilder.mjs`
- `test/campaign/reportRepository.test.mjs`
- `test/campaign/evaluationArchiveReport.test.mjs`
- `test/campaign/campaignCliProcess.test.mjs`
- this Task 8 report

### Commit

`fix(qpo): reject shadow semantic provenance aliases`

### Self-review

The regression proves both enforcement points: a forged legacy alias makes an
otherwise valid semantic attempt ineligible, and the forged destination is
absent from the emitted report JSON. Exact field-set validation rejects future
row-level shadow provenance fields, while the report serializer does not pass
untrusted extras through its visible attempt ledger.
