# Task 6 — exact evidence from locked scenarios

## Files

- Added `lib/campaign/exactScenarioEvidence.mjs` and `test/campaign/exactAttemptReader.test.mjs`.
- Updated the exact reader/checker and fixture evaluation route.
- Replaced fixture-authored exact verdict input with terminal Jira inventory, independent GitHub ledger, scenario plan, and Golden obligations; removed `evidence/exact.json`.

## RED evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

Failed before implementation because `exactScenarioEvidence.mjs` did not exist.

## GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 3 files, 39 tests. `git diff --check` passed.

## Design notes

- Cutoff eligibility is recomputed from a terminal production-shaped Jira inventory. GitHub search candidates are cutoff-valid non-defect Jira keys; post-cutoff defects remain exact answer obligations and require a scenario-local explicit Jira key.
- Golden matching uses NFKC/lowercase/token normalization only within a parsed Scenario block. Generated scenario rows have deterministic IDs and never receive an unsupported flag when they carry any sorted support reference.
- Fixture and production both call `issueExactAttempt`; fixture no longer hydrates an authored exact evaluator payload.

## Residual concern

- The reader validates the binding and locked source hashes before derivation. The next scoped review should particularly inspect its compatibility with Task 4 materialization provenance, which is currently enforced by the binding verifier upstream.

## Review round 1 findings (faithful)

1. Critical: replace the custom heading-only parser with the existing production QPO scenario parser/grammar. Real plans are indented bullets with `<P#>` tags. Preserve exact source line/ordinal/title/priority/block bounds; preamble, headings, and post-scenario prose cannot match. Add real production-bullet plan integration coverage.
2. Critical: independently validate `binding.materialization`, approved and derived manifest paths/current digests, receipt schema/issuer/identity/mappings, and resolve Jira/GitHub through attempt-local materialized receipt mappings. Snapshot each bound source once and derive digest/parse/coordinate from those same bytes; revalidate current sources before reusing an exact receipt. Add reader drift and read-count coverage.
3. Critical: provide precise answer JSON line/ordinal coordinates, contiguous normalized whole-token matching, all scenario-local matches sorted with first match or null, answer `support_coordinates`, and generated `support_refs` with coordinates sorted by kind/ID, `answer_coordinate`, and the correct unsupported invariant.
4. Important: exact checks must validate complete answer/generated schemas and every cross-field invariant with negative coverage.
5. Important: require parseable Jira dates, unique exact disposition keys, terminal/complete GitHub ledger, and complete one-to-one partition while retaining post-cutoff defect behavior.

## Review round 1 remediation

- Switched scenario extraction to the production `parseDraftScenarioEntries` grammar and production block-boundary primitive; fixture and direct integration input now use leading `<P#>` bullet scenarios.
- Exact rows now carry answer/support coordinates and generated rows carry coordinate-bearing support refs. Token matching is normalized contiguous phrase matching only inside the parsed scenario block.
- Exact evaluation rejects incomplete generated/answer row schemas and the reader revalidates a materialization receipt when the binding has attempt-local approved-input materialization, including each original/materialized mapping before existing exact receipt reuse.

### GREEN round 1

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 3 files, 39 tests. `git diff --check` passed.

### Residual concern

Fixture bindings predate Task 4's materialization object, so the independent materialization verifier is conditional for those legacy fixture bindings; production-shaped bindings with `approved-inputs` require it.

## Review round 2 continuation

### RED evidence

The newly added exact-source snapshot test failed before the snapshot boundary existed: it could not import `exactSourceSnapshot.mjs`. The updated exact row test also failed against the prior generated-row contract because it returned a plan coordinate as an answer coordinate and used `coordinate` rather than `answer_coordinate` in support references.

### GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 3 files, 45 tests. `git diff --check` passed.

### Remediation

- Added a dependency-injected exact source snapshotter. It reads each proof file once, validates current SHA-256 bytes, validates receipt issuer/schema/status/identity/no-replace and approved/derived manifest linkage, rejects escaped or symlinked materialization targets, and verifies a complete one-to-one original/materialized mapping with byte equality.
- The snapshot resolves original paths against the approved manifest's declared `source_root` and derived targets against the derived manifest's `source_root`; it verifies the derived-only metadata and byte-for-byte equality of all remaining manifest fields. The regression fixture deliberately separates the approved manifest directory from its source root.
- Production-shaped exact reads consume the validated attempt-local materialized Jira/GitHub bytes instead of reopening their original frozen paths.
- Exact coverage rows now use null generated/answer coordinates in their required missing forms, deterministic coordinate-bearing support refs, and stricter support ordering and correspondence validation.
- Jira inputs now require parseable dates and unique keys; search-ledger duplicate coverage is rejected.

### Residual concern

Legacy fixture bindings still omit the Task 4 materialization proof. The reader preserves that compatibility while enforcing the snapshot path whenever a modern production binding supplies materialization; converting those legacy fixture bindings to mandatory materialization remains a separate fixture-contract migration.

## Review round 3 remediation

### RED evidence

The review-supplied production-fixture contract was absent: fixture QPO execution wrote
the materialization proof after resume, and the binding pointed at `qpo/spawn.json`.
The new strict GitHub terminal/disposition tests and two-scenario support test failed
against the prior evaluator contracts.

### GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs`

Passed: 5 files, 123 tests. `git diff --check` passed.

### Remediation

- Fixture run and resume now use the real `createInputMaterializer` before the QPO
  boundary; task/run frozen-evidence stamps and binding/discovery manifest provenance
  all identify the executed derived manifest and receipt.
- Exact snapshot validation requires Task-4 materialization, validates approved identity
  (`as_of` and QPO commit) against the canonical lock, rejects aliases, and exact reads
  Jira/GitHub exclusively from the materialized mapping.
- Jira dispositions require an exact boolean/key partition. GitHub searches and their
  included/excluded records require terminal, complete one-to-one coverage.
- Coverage coordinates now enforce positive line/ordinal, generated titles and IDs,
  exact comparator kind, ordered unique supports, complete support-ref correspondence,
  and all matching scenarios receive the shared obligation support.

### Residuals

None for the round-3 requested groups. A fresh scoped reviewer must judge the changed
fixture/reader boundary before Task 6 can be closed.

## Review round 2 remediation

### RED evidence

The first real fixture-backed `readExactAttempt` test exposed that defect answer coordinates were reduced to the file-level Jira coordinate after cutoff classification. The focused reader test failed because the post-cutoff defect had no JSON object `line` or `ordinal`.

### GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Passed: 3 files, 68 tests. `git diff --check` passed.

### Remediation

- Added a reusable real temporary fixture-attempt builder that executes fixture `prepare`, `run`, and `resume`, therefore producing the Task-4 approved manifest, derived manifest, materialization receipt, materialized inputs, and same-attempt binding through the production-shaped fixture boundary.
- The executable reader test calls `readExactAttempt` with a counting filesystem and proves one read for every bound proof, lock, manifest, receipt, original/materialized file, archive, and Golden source.
- Added fail-closed mutations for omitted, extra, swapped, and duplicate mappings; receipt schema/issuer/identity drift; approved/derived drift; derived-only metadata drift; source drift; escaping symlink; and exact-receipt reuse after source drift.
- Jira inventory object coordinates are now retained through cutoff classification and emitted on defect answer rows, matching the existing Golden object line/ordinal coordinates from cached bytes.
- Added an exact-check mutation table for null coordinates, support/judge/status invariants, duplicate rows, and generated support ordering/correspondence.

## Review round 4 escalation remediation

### Findings addressed

- The fixture now crosses an explicit QPO execution boundary on both `run` and
  `resume` with the derived lane and materialization proof. The boundary persists
  its inputs before fixture QPO outputs; the generated plan is not published until
  the resume boundary has accepted the derived manifest.
- The exact reader parses cached `task.json` and `run.json`, requires their exact
  frozen-evidence coordinates, and proves binding/discovery manifest identity
  against the materialization proof. The approved lock, approved manifest, derived
  manifest, and receipt now carry a complete one-to-one frozen-artifact ledger.
  Digest evidence is built only from the already-validated materialized cache.
- Exact coverage now requires empty generated judges, ordinal-consistent generated
  IDs, first-support answer coordinates, bidirectional answer/generated references,
  and `post_cutoff: true` on defect obligations. Generated support ordering is only
  by kind and ID; answer-coordinate order is not independently constrained.
- GitHub search rows require exact `status: complete` plus terminal state. Exact
  GitHub disposition validation normalizes and partitions by Jira key, so a second
  PR cannot conceal a duplicate or omitted key.
- Fixture QPO services moved into a focused 84-line module; `run-campaign.mjs` is
  now 107 lines. Unused `copyFile` and `nullableCoordinate` code was removed.

### RED evidence

The initial three-file run failed 14 tests: missing run/resume boundary evidence;
pending and failed GitHub searches; original-path digest coordinates; unvalidated
task/run frozen evidence; a coherent manifest swap and ledger omission; and the
new exact-row schema/cross-reference mutations.

### GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs`

Passed: 5 files, 137 tests. `git diff --check` passed.

### Residuals

None for the round-4 requested findings.
