# Task 4 report — approved inputs and attempt-local materialization

## Implementation

- Added `approvedInputs.mjs`: reads the lock once as bytes, checks the Node-issued no-replace receipt and requested campaign/case/lane, runs the existing input-lock verifier against that parsed snapshot, and returns an immutable result.
- Added `inputMaterialization.mjs`: verifies every frozen manifest source before and after its attempt-local copy, rehashes each destination, deterministically derives a manifest with only local roots/provenance additions, and publishes the manifest and schema-1 `plan-quality-input-materializer` receipt through the shared immutable publisher.
- Production run/resume now approve and materialize before creating workspaces or invoking QPO. `prepare` revalidates an already-present lock before reporting it prepared.
- QPO provenance binds derived manifest bytes to the approved manifest digest and materialization receipt. Durable binding verification now validates that explicit materialization proof and its discovery copy without weakening the seven existing source checks.

## Files

- `lib/campaign/approvedInputs.mjs`
- `lib/campaign/inputMaterialization.mjs`
- `lib/campaign/productionRuntime.mjs`
- `lib/campaign/productionQpoRuntime.mjs`
- `lib/campaign/productionQpoBinding.mjs`
- `test/campaign/inputLock.test.mjs`
- `test/campaign/inputMaterialization.test.mjs`
- `test/campaign/qpoInvocation.test.mjs`
- `test/campaign/productionQpoBinding.test.mjs`

## RED evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs`

Failed as expected before implementation: both test suites could not import the new `approvedInputs.mjs` and `inputMaterialization.mjs` modules.

## GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs`

Passed: 4 files, 54 tests. `git diff --check` also passed.

## Self-review

- Receipt validation is schema, issuer, campaign, path, digest, status, and no-replace specific.
- The materializer rehashes source before copying, destination after writing, and source again to catch during-copy drift.
- Reuse is byte-exact through the generic immutable publisher; conflicting existing bytes fail closed.
- Existing binding source validation remains intact; materialization is an explicit additional proof.

## Concerns

- Task 6 remains responsible for consuming the newly recorded materialization proof in the exact-attempt reader, per the parent-task direction.

## Fix Round 1

Expanded the issued materialization receipt with approved lock/manifest, derived manifest, and per-file coordinates; copied files now publish through the immutable publisher. Approval also rejects missing required lane coordinates before source reads. Optional frozen-evidence stamps preserve ordinary QPO behavior.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/phaseAdapters.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/runtime.test.mjs`

Output: 6 files passed, 66 tests passed; `git diff --check` passed.

## Fix Round 2

The QPO execution gate now validates the parent receipt and current knowledge snapshot before any attempt-local materialization, and the approval ledger requires at least one non-manifest frozen artifact. Materialized manifests and optional frozen-evidence stamps now retain approved and derived manifest coordinates.

The requested covering command (excluding the new dependency-injection runtime test, which is not yet present) passed the six existing focused files: 66 tests passed; `git diff --check` passed.

### Fix Round 2 continuation

Added injected workspace and subprocess boundaries and a focused run/resume approval-gate test. The QPO adapter now hashes a declared materialization receipt into both stamps; approved/derived manifest and receipt coordinates are compared during terminal discovery and included in the frozen runtime projection.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/phaseAdapters.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/runtime.test.mjs`

Output: 7 files passed, 68 tests passed.

## Fix Round 3

Runtime validation now uses camelCase projection fields and rejects partial materialization proofs; task/run provenance has table-driven independent mutations for all approved, derived, and receipt coordinates.

The seven-file focused command passed: 7 files, 68 tests.

## Fix Round 4

Replaced the handwritten materialization publisher test double with the real `createImmutablePublisher` and expanded production runtime coverage so `runQpo` and `resumeQpo` both drive the real `createInputMaterializer`. The only production change is a narrow injection seam for materializer filesystem reads and immutable-publisher hooks; workspace creation and QPO execution remain the only mocked behavioral boundaries.

Individual materializer tests:

- `copies only approved bytes into the attempt and emits a deterministic receipt-bound manifest`
- `rejects approved source drift before any publication`
- `rejects source drift that occurs after the copy publication`
- `rejects a destination whose current bytes no longer match the approved digest`
- `rejects a tampered existing materialization receipt through immutable publication verification`
- `reuses an exact materialization without overwriting any published bytes`
- `rehashes current approved source bytes before reusing a materialization`
- `revalidates current per-file publication receipt bytes before reuse`

Individual production runtime tests:

- `runQpo rejects approval failures before workspace or subprocess boundaries`
- `resumeQpo rejects approval failures before workspace or subprocess boundaries`
- For both `runQpo` and `resumeQpo`: `rejects pre-copy source drift before workspace creation or QPO execution`
- For both `runQpo` and `resumeQpo`: `rejects mid-copy source drift before workspace creation or QPO execution`
- For both `runQpo` and `resumeQpo`: `rejects destination digest mismatch before workspace creation or QPO execution`
- For both `runQpo` and `resumeQpo`: `rejects tampered existing materialization receipt before workspace creation or QPO execution`
- `reuses exact current bytes across run and resume, then rejects source drift before either boundary`

Individual frozen-runtime integrity tests added or expanded:

- `accepts a complete approved, derived, and materialization receipt tuple`
- `rejects an independently mutated <coordinate> coordinate`, covering manifest path/digest, feature identity, lane, trial, approved manifest path/digest, derived manifest path/digest, and materialization receipt path/digest independently
- `rejects independently mutated runtime-integrity digest input: <input>`, covering cutoff and families independently
- `rejects a partial runtime materialization tuple missing <field>`, covering every field in the six-field tuple independently
- `rejects a partial persisted materialization tuple missing <field>`, covering every field in the six-field tuple independently
- `fails closed when task and run bindings disagree`

The RED run produced the intended four failures: the production runtime ignored the injected immutable-publisher hooks, allowing mid-copy and destination tampering to cross into workspace/resume handling. After adding the seam, the exact requested command was:

```bash
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/phaseAdapters.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/runtime.test.mjs
```

Output: 7 test files passed, 108 tests passed, 0 failures (Vitest v4.1.10, exit 0).

Repository-wide `npm test` remains red in six `campaignCli.test.mjs` subprocess cases because campaign setup attempts to open a missing `output/events.jsonl`. The same six failures reproduce when that file is run alone; no Task 4 stack or assertion is involved.
