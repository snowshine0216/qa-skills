# Task 7 — semantic archive snapshots

## RED

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs`

Initially failed because `semanticArchiveReader.mjs` did not exist.

## GREEN

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 3 files / 61 tests. `git diff --check` passed.

## Design

- `createSemanticArchiveReader` lists every regular archive file twice around one read, rejects symlinks and path escapes, derives all digests from captured bytes, parses only captured `result.json`, and returns deep-frozen snapshots.
- Semantic receipt reuse, reconciliation, fixture evaluation/reporting, and production report discovery now all validate archive snapshots. Reconciliation receives byte-backed snapshots rather than flattened receipt verdicts.
- Archive receipts carry the issuer, status, creation, and no-replace contract required for reuse validation.

## Coverage

The reader covers archive addition/removal/modification, artifact digest drift, identity and role mismatch, missing/duplicate expected verdict IDs, and nested freezing. The fixture end-to-end flow proves that a post-evaluation result change prevents report discovery.

## Residuals

- Task 8 owns canonical score eligibility and repetition selection; its `verifyFeature` already obtains attempts through the now-validating report repository.

## Fix round 1 review findings

Review not approved. Critical findings were: (C1) the two traversals compared names only and could miss same-name mutation; (C2) expected archive groups were derived tautologically from receipt rows; (C3) identity/path and alias checks were incomplete. Important findings were: (I1) reporting could expose flattened receipt data, (I2) TOCTOU/read-count/alias coverage was incomplete, and (I3) the expanded integration coverage should be split into focused suites.

Round 1 hardens the reader with per-entry no-follow metadata and canonical-path comparisons, rejects hard links and non-segment-safe identities, and preserves the existing current-byte report validation. The remaining C2/I1/I2/I3 work requires a broader exact-contract and report-shape refactor; it is recorded here for the controller’s next fix allocation rather than represented as closed.

## Fix round 1 continuation

Added `semanticContract.mjs` as the sole exact-derived role/destination contract. It derives sorted Golden and defect IDs into both independent runs, rejects non-authoritative judge declarations and generated judge demands, and makes runtime reuse, reconciliation, report discovery, and repetition validate the whole expected group set rather than receipt-shaped representatives. Reports consume compact snapshot-derived archive coordinates/results instead of `semantic.archives`.

The reader now uses bigint `lstat` metadata, rejects multi-link files, and has focused hardlink/ancestor-symlink coverage. Fixture judge outputs and their durable digest ledger now include the complete trusted Golden set.

### Verification

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticContract.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 4 files / 65 tests. `git diff --check` passed.

### Residuals

No known Task 7 consumer-contract findings remain. Independent re-review is still required before Task 7 may be marked complete.

## Fix round 1 completion

- Fixture evaluation now derives the exact required Golden/defect judge-run groups from trusted exact evidence, validates every expected receipt row through the shared archive reader, and never carries `semantic.archives` into its issued receipt or report.
- Fixture reports use compact verified snapshot coordinates, directory digests, and parsed results. The report JSON projects those compact fields only, so captured archive `files` and raw byte arrays cannot escape through a report payload.
- The archive reader now rejects redundant `..` artifact aliases. Focused reader coverage injects bigint `lstat`, verifies one read per file, and changes an existing same-name file immediately after its sole read to prove the second traversal rejects it. Contract coverage includes empty trusted no-judge exact sets and missing/mismatched exact row coordinates.

### Verification

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticContract.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 4 files / 72 tests. `git diff --check` passed.

### Residuals

- Existing `evaluation.test.mjs` and `campaignCli.test.mjs` remain above the project’s preferred module-size guideline; this fix did not add to either module. The next review should decide whether their pre-existing integration cases need a dedicated extraction before Task 7 can close.

## Fix round 2 — RED/GREEN

### RED

- A forged non-representative receipt in an otherwise valid judge/run group could disagree on archive metadata while the representative still passed archive validation.
- Production report attempts omitted their own compact, snapshot-derived archive evidence.
- `createProductionEvaluation` canonicalized only some archive coordinates, allowing evaluation receipt paths and issuance to begin from an alias root.

### GREEN

- `validateSemanticGroupRows` now requires every per-ID row to match the validated representative on schema, issuer, status, identity, judge/run/role, creation/no-replace flags, source/destination coordinates and digests, and artifact coordinate/digest; IDs must be exact and unique, and each receipt verdict must equal the parsed snapshot verdict.
- Report discovery projects only verified snapshots into each attempt's `semantic_archives`; the projection contains coordinates, directory digest, and parsed results only.
- Production evaluation resolves its output root once and uses that canonical root for evaluation receipts, request rows, archive destinations, reuse, and reconciliation. Issuance copies to the exact trusted `row.destination`.

### Verification

- Focused semantic consumer/reader/contract/report/CLI suite: 7 files / 97 tests passed.
- `git diff --check` passed.

### Coverage

- Non-representative schema, issuer, status, creation/no-replace, source/destination digests, artifact path/digest, identity, judge, run, and role forgeries reject at reuse, reconciliation, discovery, report, and verification boundaries.
- A symlink-root production integration covers issue, reuse, reconcile, issued-attempt discovery, report, and repetition verification while asserting canonical archive and receipt coordinates.

### Residuals

- Full campaign-suite verification and independent Task 7 re-review remain with the controller.

## Fix round 1 consumer continuation

- Added production-shaped semantic consumer coverage for reuse, reconciliation, issued-attempt discovery, report generation, and repetition verification. The matrix rejects missing or extra receipt groups, wrong IDs/destinations, malformed verdicts, and post-issue archive mutation at every consumer boundary.
- Fixed archive destination canonicalization in `semanticRuntime`: production issuance, reuse, and reconciliation now derive the same canonical output-root coordinates that report discovery validates. This closes alias-path drift on platforms where temporary paths have an alias.
- Compact-report coverage confirms that snapshot-derived report JSON does not expose raw archive files, byte arrays, or flattened `semantic.archives` data.

### Verification

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticContract.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticConsumers.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 5 files / 80 tests. `git diff --check` passed.

### Residuals

- Test-module extraction remains outstanding: `campaignCli.test.mjs` (331 lines) and `evaluation.test.mjs` (277 lines) still exceed the repository guideline. This continuation deliberately does not claim that sizing finding is closed.

## Fix round 1 test organization

- Split the CLI suite into `campaignCli.test.mjs` (146 lines, in-process lifecycle) and `campaignCliProcess.test.mjs` (195 lines, spawned-process fixture/production boundaries), with a 13-line shared process helper.
- Split evaluation into `evaluation.test.mjs` (153 lines, exact evaluation) and `evaluationArchiveReport.test.mjs` (157 lines, semantic archive, reconciliation, and reporting).
- The pre-split CLI/evaluation total was 55 tests; the split files remain 55 tests, so no existing test was lost or duplicated. `semanticConsumers.test.mjs` grows from 8 to 10 tests with explicit missing-required-run and missing-required-judge failures.

### Verification

- Split CLI/evaluation baseline: 2 files / 55 tests passed.
- Split CLI/evaluation plus semantic reader/contract/consumer: 7 files / 82 tests passed.
- Entire campaign test directory: 28 files / 275 tests passed.
- `git diff --check` passed.
