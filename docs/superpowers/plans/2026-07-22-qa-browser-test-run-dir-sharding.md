# Canonical Sharded qa-browser-test Run Artifacts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace writable `test_progress.md` and `objects_to_create.json` run-root monoliths with canonical repository-owned directory stores, bounded progress planning/review shards, immutable aggregate snapshots, and an idempotent BCIN-8194 migration.

**Architecture:** Canonical shards are the only writable representation for new artifacts; production callers use repository APIs and receive immutable content-addressed aggregate snapshots when they need one file. Object writes promote complete schema-aware snapshots under the existing commit lock, while progress writes atomically replace one manifest-owned shard after actor-specific validation. V2 planning and qualitative review execute as resumable per-shard waves; the frozen coverage manifest remains monolithic and the whole-plan structural gate remains authoritative.

**Tech Stack:** Node.js 22+ ESM, native `node:fs/promises`, native `node:crypto`, Vitest 4, Bash CLI, existing `lib/json-io.mjs` atomic primitives, existing qa-browser-test event log and unit commit lock.

## Global Constraints

- Follow `CLAUDE.md`: TDD first, immutable data, pure transforms separated from I/O, no shared mutable state, modules under 200 lines and functions under 50 lines.
- Do not add dependencies, classes with mutable state, GitHub Actions, axios, pip, or poetry.
- Use `platformOf(surface)` from `test-plan/matrixExpansion.mjs`; do not create a second surface-family taxonomy.
- New progress storage applies to every newly produced coverage-contract-v2 run, including one-shard runs. V1 progress remains monolithic.
- New object storage applies to every newly produced object manifest, for both legacy and `sub-object-v1` aggregate schemas.
- Legacy monoliths remain readable. Any workflow that would mutate a legacy artifact must require explicit migration.
- If canonical and legacy forms coexist, ordinary reads fail closed; only migration/recovery code may compare and resolve them.
- `coverage_execution_manifest.json` remains monolithic, frozen, and machine-owned.
- Canonical JSON owned by the new stores is recursively key-sorted, minified, and terminated by exactly one LF. Agent staging JSON may use any valid whitespace; archived legacy bytes remain untouched.
- Progress policy: at most 40 units per shard; target scaffold size 24 KiB; hard scaffold ceiling 32 KiB; hard planner-prompt and staged-shard ceilings 64 KiB UTF-8 each.
- Review policy: hard local/header reviewer-prompt ceiling 64 KiB UTF-8 and hard staged reviewer-result ceiling 32 KiB UTF-8. Limits and attempts are enforced per review target.
- Object policy: target shard size 48 KiB canonical bytes; hard shard ceiling 64 KiB; warn at 128 KiB aggregate classifier output and fail at 256 KiB.
- Progress field ownership is enforced: manifest owns identity/title/depth/fixture/dependencies/check text; planner owns Setup text and allowed Notes; runtime owns statuses and checkbox glyphs; summaries and aggregate snapshots are derived.
- Use the existing unit commit lock for object mutations. Do not add an inventory-style second global lock. Progress mutation stays single-writer through its repository.
- Never commit or force-add `output/qa-browser-test/BCIN-8194/`; it is ignored acceptance data.
- Before every commit, inspect `git status --short` and stage only the exact files listed by that task; never sweep unrelated worktree changes into a plan commit.
- Before every commit in every task, run `npm test && git diff --check`; both commands must exit 0. Focused Vitest commands prove the red/green cycle but never replace this repository-wide pre-commit gate.

---

## Approved On-Disk Contracts

```text
output/qa-browser-test/<ISSUE>/
├── coverage_execution_manifest.json      # unchanged, monolithic, frozen
├── test_progress/
│   ├── manifest.json                     # lean JSON; layout_version, policy, unit_order, shard membership
│   ├── header.md                         # static global content; no mutable Status Summary
│   └── shards/
│       ├── library-01.md                 # strict unit fragments only
│       ├── library-02.md
│       ├── biweb-01.md
│       └── webstation-01.md
├── objects_to_create/
│   ├── manifest.json                     # lean JSON; aggregate schema + ordered shard map
│   ├── metadata.json                     # every non-sharded top-level key
│   └── shards/
│       ├── strategy_objects-01.json
│       ├── standalone_files-01.json
│       ├── bindings-01.json
│       ├── objects-01.json                # sub-object-v1 only
│       └── chapters-01.json               # sub-object-v1 only
├── reviews/test-plan/
│   ├── header.json                       # lean validated reviewer result
│   ├── library-01.json
│   └── review_result.md                  # derived human summary
├── derived/
│   ├── test_progress.<sha256>.md         # immutable aggregate snapshot
│   └── objects_to_create.<sha256>.json   # immutable aggregate snapshot
└── archive/
    ├── test_progress.v1.md               # exact legacy bytes
    ├── objects_to_create.v1.json         # exact legacy bytes
    └── run-artifact-migration.json       # source SHA-256 + verification results
```

`test_progress/manifest.json` stores a canonical global `unit_order` independently of physical shard order. Each shard descriptor stores family-local identity, file, membership, shard-local order, unit count, and measured scaffold bytes. Assembly extracts blocks by `<!-- unit: id -->` and emits them by `unit_order`; it never concatenates whole shard files.

Progress descriptors deliberately do not store live content digests because runtime-owned glyphs legitimately change in place; every read instead proves exact unit ownership/order against the manifest. `objects_to_create/manifest.json` describes an atomically promoted complete snapshot, so each object shard descriptor records file, count, canonical byte count, and SHA-256. It also declares `artifact_type`, `layout_version`, aggregate schema, size policy, and ordered JSON-pointer-to-shard mappings. Aggregate object identity is namespaced as `(collection, key)`: `strategy_objects/name`, `standalone_files/name`, or `objects/id`.

---

## Increment 1 — Repository Boundaries Without On-Disk Behavior Change

This increment introduces the seams, snapshots, and architecture guard while continuing to read existing monoliths. It must merge independently with all existing run formats unchanged.

During this increment only, repository internals retain legacy write support so merged behavior does not break before migrators exist. No production caller may use those internal helpers directly. Increment 2 removes legacy object mutation when it activates the object directory store; Increment 3 does the same for v2 progress when it activates progress directories and the combined migrator.

### Task 1: Record the storage architecture in ADR 0027

**Files:**
- Create: `docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md`
- Modify: `docs/adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md`

**Interfaces:**
- Consumes: approved contracts and constraints in this plan.
- Produces: the architectural source of truth referenced by code comments, skill docs, and rollback guidance.

- [ ] **Step 1: Write ADR 0027**

Include these accepted decisions verbatim in substance: canonical shards; repository-only mutation; immutable content-addressed snapshots; schema-aware object layouts; per-shard planning and review; actor-owned Markdown fields; lean JSON; explicit migration; v1 compatibility; fail-closed ambiguity; whole-plan digest-bound approval; and no sharding of the coverage manifest.

The rollback section must say: stop generating new sharded artifacts while retaining directory readers; never down-convert an executing v2 run; archived sources remain recoverable; older binaries that cannot read directory stores are not valid rollback targets.

- [ ] **Step 2: Link ADR 0027 from ADR 0024**

Add one consequence under ADR 0024 decisions 1 and 8: the authoritative manifest remains monolithic, while its Markdown projection and object dependency aggregate are stored through the canonical directory repositories defined by ADR 0027.

- [ ] **Step 3: Review documentation diff**

Run:

```bash
git diff --check -- docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md docs/adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md
```

Expected: exit 0 with no whitespace errors.

- [ ] **Step 4: Commit**

```bash
git add docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md docs/adr/0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md
git commit -m "docs(qa-browser-test): define canonical sharded run artifacts"
```

### Task 2: Add canonical lean JSON and shared status aggregation

**Files:**
- Create: `lib/canonical-json.mjs`
- Create: `lib/tests/canonical-json.test.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressStatus.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressStatus.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/parseTestProgress.mjs`

**Interfaces:**
- Produces: `canonicalLeanJson(value): string`, `sha256Bytes(text): string`, and `summarizeProgressStatuses(scenarios): {total, completed, failed, blocked, skipped, pending}`.
- Consumes: no I/O; all three functions are pure.

- [ ] **Step 1: Write failing canonical JSON tests**

```js
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../canonical-json.mjs'

describe('canonicalLeanJson', () => {
  it('sorts object keys recursively, preserves array order, and writes one LF', () => {
    expect(canonicalLeanJson({ z: 1, a: { y: 2, x: 3 }, rows: [{ b: 2, a: 1 }] }))
      .toBe('{"a":{"x":3,"y":2},"rows":[{"a":1,"b":2}],"z":1}\n')
  })

  it('hashes canonical bytes deterministically', () => {
    expect(sha256Bytes(canonicalLeanJson({ b: 2, a: 1 })))
      .toBe(sha256Bytes(canonicalLeanJson({ a: 1, b: 2 })))
  })
})
```

- [ ] **Step 2: Write failing status taxonomy tests**

Assert `pass → completed`, `fail/degraded → failed`, `blocked → blocked`, `skipped/reference → skipped`, every other status → pending, every row is present at zero, and the five categories sum to total.

- [ ] **Step 3: Run the focused tests and confirm red**

```bash
npx vitest run lib/tests/canonical-json.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressStatus.test.mjs
```

Expected: FAIL because both modules are missing.

- [ ] **Step 4: Implement the pure helpers**

Use recursive key sorting without mutating the input:

```js
const canonicalValue = (value) => {
  if (Array.isArray(value)) return value.map(canonicalValue)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalValue(value[key])]))
}

export const canonicalLeanJson = (value) => `${JSON.stringify(canonicalValue(value))}\n`
```

Implement `summarizeProgressStatuses` with a fresh accumulator returned from `reduce`; do not mutate scenario objects.

- [ ] **Step 5: Route `parseTestProgress` through the shared aggregator**

Delete its private `summarize` implementation and import `summarizeProgressStatuses`, retaining the public `{ scenarios, status_summary }` shape.

- [ ] **Step 6: Run focused and parser tests**

```bash
npx vitest run lib/tests/canonical-json.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressStatus.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/parseTestProgress.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/canonical-json.mjs lib/tests/canonical-json.test.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressStatus.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressStatus.test.mjs skills/qa-browser-test/scripts/lib/progress-tracking/parseTestProgress.mjs
git commit -m "feat(qa-browser-test): centralize artifact serialization and status counts"
```

### Task 3: Introduce a legacy-compatible progress repository and immutable snapshots

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressErrors.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressRepository.mjs`
- Create: `skills/qa-browser-test/scripts/lib/run-artifacts/derivedSnapshot.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/run-artifacts/derivedSnapshot.test.mjs`

**Interfaces:**
- Produces: `readProgress(runDir, { requireComplete = true } = {})`, internal transitional `writeLegacyProgress(runDir, text)`, `materializeDerivedSnapshot({ runDir, stem, extension, bytes })`, and progress wrapper `materializeProgressSnapshot(runDir)`.
- `readProgress` returns `{ format: 'legacy'|'sharded', assembledText, parsed, sourcePaths }`.
- `materializeProgressSnapshot` returns `{ path, sha256, bytes }` and creates `derived/test_progress.<full-sha256>.md` exclusively.

- [ ] **Step 1: Write failing repository detection tests**

Cover exactly four states:

```js
expect((await readProgress(legacyRun)).format).toBe('legacy')
await expect(readProgress(emptyRun)).rejects.toMatchObject({ code: 'PROGRESS_MISSING' })
await expect(readProgress(ambiguousRun)).rejects.toMatchObject({ code: 'PROGRESS_LAYOUT_AMBIGUOUS' })
await writeLegacyProgress(legacyRun, '# Test Progress — changed\n')
expect(await readFile(join(legacyRun, 'test_progress.md'), 'utf8')).toBe('# Test Progress — changed\n')
```

Use a canonical-directory stub only to prove detection in this increment; full shard validation lands in Increment 3.

- [ ] **Step 2: Write failing snapshot tests**

Assert the snapshot name contains the full digest, bytes equal the repository aggregate, a second materialization returns the same path without replacing it, and distinct content produces a distinct immutable path.

- [ ] **Step 3: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/derivedSnapshot.test.mjs
```

Expected: FAIL because the repository and snapshot modules are missing.

- [ ] **Step 4: Implement stable errors, detection, and exclusive snapshot creation**

`progressErrors.mjs` must create errors with stable codes. `derivedSnapshot.mjs` must use `writeFileAtomicExclusive`; on `EEXIST`, read and verify the existing bytes instead of overwriting.

- [ ] **Step 5: Run focused tests**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/derivedSnapshot.test.mjs
```

Expected: PASS with no files written outside each test temp directory.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progress-tracking/progressErrors.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressRepository.mjs skills/qa-browser-test/scripts/lib/run-artifacts/derivedSnapshot.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/derivedSnapshot.test.mjs
git commit -m "feat(qa-browser-test): add progress repository boundary"
```

### Task 4: Introduce a legacy-compatible object repository and qualified identities

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsErrors.mjs`
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsRepository.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsManifest.mjs`
- Modify: `skills/qa-browser-test/scripts/test/object-provisioning/objectsManifest.test.mjs`

**Interfaces:**
- Produces: `readObjectsManifest(runDir)`, transitional repository-owned legacy `replaceObjectsManifest(runDir, aggregate)`, `updateObjectsManifest(runDir, transform)`, `qualifiedObjectKey(collection, entry)`, and `resolveQualifiedObject(manifest, identity)`.
- `objectsManifest.mjs` retains only pure status/summary transformations and temporarily re-exports repository I/O for caller compatibility.

- [ ] **Step 1: Write failing identity tests**

```js
expect(qualifiedObjectKey('strategy_objects', { name: 'A' })).toBe('strategy_objects/A')
expect(qualifiedObjectKey('standalone_files', { name: 'A' })).toBe('standalone_files/A')
expect(qualifiedObjectKey('objects', { id: 'A' })).toBe('objects/A')
expect(() => resolveQualifiedObject(duplicateLegacy, 'A')).toThrow(/OBJECT_IDENTITY_AMBIGUOUS/)
```

Also assert duplicates within one collection fail, while the same text in different collections remains valid when qualified.

- [ ] **Step 2: Write failing detection and snapshot tests**

Mirror progress detection: missing, legacy-only, canonical-only stub, and ambiguous. Assert legacy reads and repository-owned legacy mutation both work during Increment 1. Task 8 adds the separate failing-then-green test that changes post-activation legacy mutation to `OBJECTS_MIGRATION_REQUIRED`.

- [ ] **Step 3: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsManifest.test.mjs
```

Expected: FAIL on missing repository exports.

- [ ] **Step 4: Implement pure identities and legacy repository behavior**

Preserve current legacy write behavior through this repository during Increment 1 so the seam can merge without changing run formats. Task 8 removes this transitional branch when new object creation activates the canonical directory store; after that point, mutation of an existing legacy object monolith fails with `OBJECTS_MIGRATION_REQUIRED`.

- [ ] **Step 5: Add immutable aggregate object snapshots**

Use `canonicalLeanJson(aggregate)` and `materializeDerivedSnapshot` to produce `derived/objects_to_create.<sha256>.json`.

- [ ] **Step 6: Run focused tests**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsManifest.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/object-provisioning/objectsErrors.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectsRepository.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectsManifest.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsManifest.test.mjs
git commit -m "feat(qa-browser-test): add object repository boundary"
```

### Task 5: Migrate all production consumers and enforce the boundary

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/runUsageAggregator.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/usageEstimator.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-reporting/suggestionAgent.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/inventorySyncHook.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Create: `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-reporting/reproReportBuilder.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-reporting/runUsageAggregator.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-reporting/usageEstimator.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-reporting/suggestionAgent.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/object-provisioning/inventorySyncHook.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs`

**Interfaces:**
- Consumes: repositories and derived snapshot APIs from Tasks 3–4.
- Produces: no production direct reads/writes to root `test_progress.md` or `objects_to_create.json` outside repository/migration modules. During Increment 1 only, the existing classifier and planner builders retain a narrowly enumerated permission to publish legacy output targets; Tasks 8 and 13 remove those two entries, and Task 18 asserts the transitional set is empty.

- [ ] **Step 1: Write the failing boundary test**

Scan production `.mjs` and `run.sh` files. Allow literal legacy paths only in:

```js
const ALLOWLIST = new Set([
  'progress-tracking/progressRepository.mjs',
  'object-provisioning/objectsRepository.mjs',
  'run-artifacts/migrateRunArtifacts.mjs',
  'run-artifacts/migrateObjectsArtifact.mjs',
  'run-artifacts/migrateProgressArtifact.mjs',
])

const TRANSITIONAL_OUTPUT_ALLOWLIST = new Set([
  'object-provisioning/depClassifierBuilder.mjs',
  'test-plan/testPlanBuilder.mjs',
])

const TRANSITIONAL_REVIEW_ALLOWLIST = new Set([
  'pipeline/runStage.mjs',
])
```

Reject direct joins, template interpolations, bare bookkeeping paths, prompt instructions, and manifest fields that expose `test_progress.md`, `objects_to_create.json`, or root `review_result.md`. The test must report every matching file and line, compare it with the exhaustive allowlists above, and fail on any unclassified match. Semantic labels such as “Test Plan (test_progress.md)” may remain only when they do not direct a caller to a mutable path. Specialized migrators are permitted only archive/read access. Transitional builders are permitted only their output target until their activation task removes them; `runStage.mjs` retains root review-result I/O only until Task 14 activates structured review JSON.

- [ ] **Step 2: Run the boundary test and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs
```

Expected: FAIL and list every current bypass, including review, approval, status, reporting, inventory sync, and object creation.

- [ ] **Step 3: Route reads and mutations through repositories**

Use `readProgress`, `readObjectsManifest`, and repository mutation functions. Remove direct writer imports from callers. Agent or approval manifests needing one complete artifact must call the materializer immediately before writing the manifest and include `{ snapshot_path, snapshot_sha256 }`. Update final-report and suggestion prompts to use immutable content-addressed object, progress, and review-result snapshots; never publish mutable root artifact names. Increment 1 materializes the existing legacy review result, while Increment 3 materializes the derived sharded review summary through the same helper.

- [ ] **Step 4: Preserve legacy tests through repository-backed fixtures**

Existing tests may continue creating monoliths, but assertions must observe public behavior rather than import a root path from production code.

- [ ] **Step 5: Run the affected suites**

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs \
  skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting \
  skills/qa-browser-test/scripts/test/unit-commit \
  skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs \
  skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Run Increment 1 regression**

```bash
npx vitest run skills/qa-browser-test/scripts/test
npm test
```

Expected: PASS; new-run on-disk behavior is still legacy at this checkpoint and Increment 1 is independently mergeable.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs skills/qa-browser-test/scripts/lib/run-reporting/runUsageAggregator.mjs skills/qa-browser-test/scripts/lib/run-reporting/usageEstimator.mjs skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs skills/qa-browser-test/scripts/lib/run-reporting/suggestionAgent.mjs skills/qa-browser-test/scripts/lib/object-provisioning/inventorySyncHook.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBuilder.mjs skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs skills/qa-browser-test/scripts/run.sh skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs skills/qa-browser-test/scripts/test/run-reporting/reproReportBuilder.test.mjs skills/qa-browser-test/scripts/test/run-reporting/runUsageAggregator.test.mjs skills/qa-browser-test/scripts/test/run-reporting/usageEstimator.test.mjs skills/qa-browser-test/scripts/test/run-reporting/finalReportBuilder.test.mjs skills/qa-browser-test/scripts/test/run-reporting/suggestionAgent.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/inventorySyncHook.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectCreatorBuilder.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs skills/qa-browser-test/scripts/test/runShDryRun.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs
git commit -m "refactor(qa-browser-test): route run artifacts through repositories"
```

---

## Increment 2 — Canonical Object Directory Store

This increment activates canonical object directories for all newly produced object manifests while retaining legacy reads and requiring explicit migration before legacy mutation.

### Task 6: Build schema-aware pure object layouts

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsLayout.mjs`
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsPolicy.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/objectsLayout.test.mjs`

**Interfaces:**
- Produces: `partitionObjectsAggregate(aggregate, policy)`, `assembleObjectsAggregate(layout)`, and `validateObjectLayout(layout, policy)`.
- Layout entries contain `{ collection, chunk, entries }`; metadata contains every top-level key not assigned to a chunk.

- [ ] **Step 1: Write failing legacy-shape tests**

Use the coverage-contract fixture and assert round-trip deep equality, preservation of `seed_metadata`, stable collection order, size chunking, namespaced identities, and lean byte counts.

- [ ] **Step 2: Write failing `sub-object-v1` tests**

Use `fixtures/subObjectV1/matrix.json`. Assert `objects[]` and `chapters[]` are chunked independently; all other keys live in metadata; output deep-equals input; unknown top-level keys survive.

- [ ] **Step 3: Write hard-limit tests**

Assert a single canonical entry above 64 KiB throws `OBJECT_SHARD_ENTRY_TOO_LARGE` with its qualified identity. Assert partitioning targets 48 KiB and never emits a shard above 64 KiB.

- [ ] **Step 4: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectsLayout.test.mjs
```

Expected: FAIL because `objectsLayout.mjs` is missing.

- [ ] **Step 5: Implement pure schema adapters and deterministic chunking**

Chunk arrays greedily by canonical lean bytes while preserving input array order. The manifest mapping, not filenames, owns aggregate reconstruction.

- [ ] **Step 6: Run focused tests and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectsLayout.test.mjs
git add skills/qa-browser-test/scripts/lib/object-provisioning/objectsLayout.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectsPolicy.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsLayout.test.mjs
git commit -m "feat(qa-browser-test): add schema-aware object shard layout"
```

### Task 7: Add object store snapshot promotion and recovery

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsStore.mjs`
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsRecovery.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/objectsStore.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/objectsRecovery.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsRepository.mjs`
- Modify: `skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs`

**Interfaces:**
- Produces: `buildObjectsSnapshot(aggregate)`, `writeObjectsStagingSnapshot(runDir, aggregate)`, `readObjectsDirectory(directory)`, `promoteObjectsStaging(runDir, stagingDir)`, repository `installObjectsManifest(runDir, aggregate, { expectedFormat: 'missing' })`, and repository `updateObjectsManifest(runDir, transform)`.
- Every repository write runs under existing `withCommitLock(runDir, fn)` and promotes a fully verified directory.
- `installObjectsManifest` performs recovery and verified snapshot promotion while holding that lock. An identical existing canonical aggregate is idempotent; a different existing canonical aggregate fails with `OBJECTS_ALREADY_EXISTS`.

- [ ] **Step 1: Write failing store round-trip tests**

Assert canonical lean bytes, exact visible directory entries, manifest policy fields, per-shard count/byte-count/SHA-256 verification, aggregate deep equality, duplicate rejection, and no fallback from a corrupt canonical directory.

- [ ] **Step 2: Write failing crash-recovery tests**

Cover active-only, staging-only, active+rollback, invalid-active+valid-rollback, and ambiguous valid-active+valid-rollback. Preserve invalid evidence in a quarantine directory; never delete it silently.

- [ ] **Step 3: Write failing locked-install and parallel mutation tests**

Run two `updateObjectsManifest` calls under the existing commit lock against different qualified identities and assert both status changes survive. Race two installs and assert they serialize: byte-identical input is idempotent, while different input fails with `OBJECTS_ALREADY_EXISTS` without replacing the winner.

- [ ] **Step 4: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectsStore.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsRecovery.test.mjs
```

Expected: FAIL because store/recovery exports are missing.

- [ ] **Step 5: Implement verified staging and complete-directory promotion**

Follow the inventory precedent for staging/rollback/quarantine, but reuse the qa-browser-test commit lock and the lean serializer. Repartition on every mutation so growth cannot desynchronize manifest and shards.

- [ ] **Step 6: Run object suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning skills/qa-browser-test/scripts/test/atomicUnitCommitParallel.test.mjs skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs
git add skills/qa-browser-test/scripts/lib/object-provisioning/objectsStore.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectsRecovery.mjs skills/qa-browser-test/scripts/lib/object-provisioning/objectsRepository.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsStore.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsRecovery.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectsRepository.test.mjs
git commit -m "feat(qa-browser-test): promote complete object shard snapshots"
```

### Task 8: Stage classifier output and activate the new object store

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierBuilder.mjs`
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/classifierPromotion.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/classifierPromotion.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/depClassifierBuilderAudit.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`
- Modify: `.github/agents/qa-dep-classifier.agent.md`
- Modify: `.claude/agents/qa-dep-classifier.agent.md`

**Interfaces:**
- Classifier output path becomes `<runDir>/.staging/objects-to-create/classifier-output.json`.
- Produces: `promoteClassifierOutput(runDir, stagingPath)` returning `{ aggregate, canonicalDirectory }`.
- `promoteClassifierOutput` may parse and validate staging bytes, but it must call repository `installObjectsManifest`; it never invokes the store promotion API directly or mutates `objects_to_create/` outside `withCommitLock`.

- [ ] **Step 1: Write failing classifier path and size-policy tests**

Assert new manifests never publish the legacy root output path and remove `depClassifierBuilder.mjs` from `TRANSITIONAL_OUTPUT_ALLOWLIST`. Assert an existing legacy object monolith now rejects mutation with `OBJECTS_MIGRATION_REQUIRED`. Assert 128 KiB emits a warning event, 256 KiB throws `CLASSIFIER_OUTPUT_TOO_LARGE`, malformed JSON is preserved in staging, and valid JSON promotes through `installObjectsManifest` to `objects_to_create/` then removes successful staging bytes. Concurrent classifier promotions must exhibit the locked-install idempotence/conflict behavior from Task 7.

- [ ] **Step 2: Run focused tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/classifierPromotion.test.mjs skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs
```

Expected: FAIL on the old output path.

- [ ] **Step 3: Implement staging promotion and update both agent mirrors**

The agent may emit pretty or lean JSON. Parse and validate identities/schema and size outside the critical section, then call `installObjectsManifest`, deep-compare the assembled result with the staging aggregate, and delete successful staging output. Invalid or conflicting output remains for diagnosis.

- [ ] **Step 4: Run focused tests and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/object-provisioning skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs skills/qa-browser-test/scripts/test/agentDepClassifierBindingsClause.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs
git add skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierBuilder.mjs skills/qa-browser-test/scripts/lib/object-provisioning/classifierPromotion.mjs skills/qa-browser-test/scripts/test/object-provisioning/classifierPromotion.test.mjs skills/qa-browser-test/scripts/test/depClassifierBuilderAudit.test.mjs skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs .github/agents/qa-dep-classifier.agent.md .claude/agents/qa-dep-classifier.agent.md
git commit -m "feat(qa-browser-test): stage and shard dependency manifests"
```

### Task 9: Add object migration and Increment 2 regression

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/run-artifacts/migrateObjectsArtifact.mjs`
- Create: `skills/qa-browser-test/scripts/test/run-artifacts/migrateObjectsArtifact.test.mjs`
- Create: `skills/qa-browser-test/scripts/lib/run-artifacts/migrateRunArtifacts.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`

**Interfaces:**
- Produces: idempotent `migrateObjectsArtifact(runDir)` and CLI plumbing for `migrate-run-artifacts <runDir>`.
- Archive target is fixed: `archive/objects_to_create.v1.json`.
- Sub-migrator result is `{ artifact: 'objects', status: 'migrated'|'already_migrated'|'absent', source_sha256, snapshot_sha256, verification }` with hashes null only for `absent`.
- `migrateRunArtifacts.mjs` owns lean `archive/run-artifact-migration.json` shaped as `{ layout_version: 1, artifacts: { objects?, progress? } }`; it atomically merges one verified artifact result without deleting or rewriting the other entry.

- [ ] **Step 1: Write failing subprocess migration tests**

Cover successful migration for both aggregate schemas, exact archive SHA, deep-equal reconstruction, idempotent second run, interruption after promotion, equal coexistence recovery, unequal coexistence refusal, malformed input refusal, object-only and absent-object runs, same-byte pre-existing archive acceptance, conflicting pre-existing archive refusal, atomic evidence merge that preserves an existing progress entry, and absence of `--force`.

- [ ] **Step 2: Run the migration suite and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/run-artifacts/migrateObjectsArtifact.test.mjs
```

Expected: FAIL because the CLI verb or module is missing.

- [ ] **Step 3: Implement promote-verify-archive ordering**

The source monolith moves only after the canonical directory reassembles deeply equal. Write migration evidence atomically; do not use a dated archive filename.

- [ ] **Step 4: Run Increment 2 regression**

```bash
npx vitest run skills/qa-browser-test/scripts/test
npm test
```

Expected: PASS for legacy reads, new canonical object writes, matrix paths, and parallel commits; Increment 2 is independently mergeable.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/run-artifacts/migrateObjectsArtifact.mjs skills/qa-browser-test/scripts/lib/run-artifacts/migrateRunArtifacts.mjs skills/qa-browser-test/scripts/test/run-artifacts/migrateObjectsArtifact.test.mjs skills/qa-browser-test/scripts/run.sh
git commit -m "feat(qa-browser-test): migrate object manifests to canonical shards"
```

---

## Increment 3 — Bounded Progress Planning, Review, Approval, and Migration

This increment activates sharded progress for every newly produced coverage-contract-v2 run. V1 planning/review remains on its existing monolithic path.

### Task 10: Define strict progress fragments and deterministic layout

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressFragment.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressLayout.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressPolicy.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressFragment.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressLayout.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/fixtures/progress-sharding/large-v2-manifest.json`

**Interfaces:**
- Produces: `extractUnitBlocks(markdown)`, `validateUnitBlock(block, expectedUnit)`, `partitionProgressUnits(manifest, renderScaffold, policy)`, and `assembleProgress({ headerText, unitOrder, shardTexts, summary })`.
- Reuses `platformOf(surface)` for family IDs.

- [ ] **Step 1: Write failing fragment grammar tests**

Assert blocks begin with `<!-- unit: id -->`, anchor/header IDs match, H1/H2 content is rejected, fenced headings do not split blocks, duplicate anchors fail, CRLF normalizes to LF, and fragments end with exactly one LF.

- [ ] **Step 2: Write failing layout tests**

Using the committed large fixture, assert family-local IDs, dual unit/byte bounds, stable policy fields, canonical global `unit_order`, shard-local subsequences, exact-once membership, and interleaved global assembly independent of physical shard order.

- [ ] **Step 3: Write ceiling tests**

Assert a 41st small unit starts a new shard, a unit crossing the 24 KiB target starts a new shard, no scaffold exceeds 32 KiB, and one oversized unit throws `PROGRESS_UNIT_TOO_LARGE`.

- [ ] **Step 4: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressFragment.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressLayout.test.mjs
```

Expected: FAIL because the modules are missing.

- [ ] **Step 5: Implement pure parsing, partitioning, and assembly**

Store global order separately from shard descriptors. Assembly indexes raw blocks by anchor and emits the global sequence; never parse/re-render planner prose just to reorder it.

- [ ] **Step 6: Run focused tests and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressFragment.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressLayout.test.mjs
git add skills/qa-browser-test/scripts/lib/progress-tracking/progressFragment.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressLayout.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressPolicy.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressFragment.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressLayout.test.mjs skills/qa-browser-test/scripts/test/fixtures/progress-sharding/large-v2-manifest.json
git commit -m "feat(qa-browser-test): add bounded progress shard layout"
```

### Task 11: Build deterministic header/scaffolds and actor-owned edit validation

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/test-plan/progressScaffold.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressEditPolicy.mjs`
- Create: `skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressEditPolicy.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/test-plan/testPlanBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/test-plan/testPlanBuilder.test.mjs`

**Interfaces:**
- Produces: `buildProgressHeader({ manifest, envInfo, objects })`, `renderUnitScaffold(unit, manifest)`, and `validateProgressEdit({ before, after, actor, allowedUnitIds })`.
- Actors are exactly `planner`, `runtime`, and `migration`.

- [ ] **Step 1: Write failing scaffold tests**

Assert the header contains title, coverage marker, exact-name prerequisite summary, environment pool, and unsupported table, but no persisted Status Summary. Assert unit scaffolds deterministically own anchors, identity, title, pending status, depth, fixture, dependencies, and immutable checks.

- [ ] **Step 2: Write failing actor-policy tests**

Assert planner may alter Setup and allowed Notes only; runtime may alter status and checkbox glyphs only; both reject unit order, check text, fixture, dependency, title, or unrelated-unit changes; migration accepts preserved legacy values after structural validation.

- [ ] **Step 3: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressEditPolicy.test.mjs
```

Expected: FAIL because scaffold/edit-policy exports are missing.

- [ ] **Step 4: Extract the v2 renderers from `testPlanBuilder.mjs`**

Keep the validator’s independent expected-value computation. Do not make the structural gate import the scaffold renderer.

- [ ] **Step 5: Implement actor validation and run tests**

```bash
npx vitest run skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressEditPolicy.test.mjs skills/qa-browser-test/scripts/test/test-plan/testPlanBuilder.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/test-plan/progressScaffold.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressEditPolicy.mjs skills/qa-browser-test/scripts/lib/test-plan/testPlanBuilder.mjs skills/qa-browser-test/scripts/test/test-plan/progressScaffold.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressEditPolicy.test.mjs skills/qa-browser-test/scripts/test/test-plan/testPlanBuilder.test.mjs
git commit -m "feat(qa-browser-test): preseed validated progress scaffolds"
```

### Task 12: Implement the canonical progress store and checkout/promote repository

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressStore.mjs`
- Create: `skills/qa-browser-test/scripts/test/progress-tracking/progressStore.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressRepository.mjs`
- Modify: `skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressMdWriter.mjs`

**Interfaces:**
- Produces: `initializeProgressStore(runDir, inputs)`, `validateCanonicalProgress(runDir, validationContext)`, `checkoutProgressShard(runDir, shardId, editSpec)`, `promoteProgressShard(runDir, checkout)`, `mutateProgressUnit(runDir, unitId, actor, transform)`, and full sharded `readProgress`.
- `validationContext` is `{ coverageManifest, envInfo, objectsAggregate }`; ordinary `readProgress(runDir)` loads those through existing repositories, while focused tests may pass them explicitly.
- Checkout contains `{ stagingPath, shardId, expectedSha256, allowedUnitIds, actor }`.

- [ ] **Step 1: Write failing store validation tests**

Cover lean `manifest.json`, strict visible entries, missing shard, extra shard, malformed fragment, wrong membership, wrong local order, duplicate IDs across shards, global interleaving assembly, corrupt-canonical-no-fallback, incomplete construction state, and summary injection from parsed statuses. For every unit, corrupt title/source mapping, coverage depth, fixture, dependency text/order, check ID, check text/order, anchor/header identity, or planner-forbidden global heading and assert read-time rejection. Corrupt `header.md` prerequisites/environment/unsupported rows and assert rejection against a freshly rendered deterministic header from `validationContext`.

- [ ] **Step 2: Write failing checkout/promote tests**

Assert staging begins with deterministic scaffold bytes; stale digest fails; invalid or oversized output remains in staging; valid output atomically promotes; successful staging is removed; unrelated unit changes fail; repeated runtime reconciliation is deterministic.

Also assert final activation semantics: mutating an existing v2 legacy monolith throws `PROGRESS_MIGRATION_REQUIRED`, while v1 progress remains on its existing monolithic repository path.

- [ ] **Step 3: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressStore.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs
```

Expected: FAIL on missing sharded implementation.

- [ ] **Step 4: Implement store/repository and remove writer I/O helpers**

Keep pure Markdown transforms in `progressMdWriter.mjs` and delete every direct file-writing export. Update all imports in the same task so no deprecated writer path survives the repository-only mutation contract.

- [ ] **Step 5: Run progress suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking
git add skills/qa-browser-test/scripts/lib/progress-tracking/progressStore.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressRepository.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressMdWriter.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressStore.test.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressRepository.test.mjs
git commit -m "feat(qa-browser-test): add canonical progress repository"
```

### Task 13: Build bounded shard context and resumable planner waves

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/test-plan/shardContext.mjs`
- Create: `skills/qa-browser-test/scripts/lib/pipeline/progressPlanningStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/test-plan/shardContext.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageTestPlanV2Dispatch.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/agentTestPlannerContractIdentityClause.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`
- Modify: `.github/agents/qa-test-planner.agent.md`
- Modify: `.claude/agents/qa-test-planner.agent.md`

**Interfaces:**
- Produces: `buildShardContext({ shard, manifest, parsedPlan, objects, envInfo })` and `runProgressPlanningStage(state, opts, { rewriteRequests = [] } = {})`.
- Each wave manifest contains one independent request per pending shard; each request edits a preseeded staging file.
- A rewrite request is `{ requestId, shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 }`. `requestId` is SHA-256 over canonical lean JSON of the other five fields. `allowedUnitIds` is sorted in shard order before hashing.
- Rewrite requests persist as append-only `review_rewrite_requested` events containing the full request. The planner accepts a request only while `baseShardSha256` equals canonical bytes, scopes its three planner attempts by `requestId`, and marks consumption with `planner_rewrite_dispatched` carrying the same `requestId`. Matching IDs make crash-resume/dedup deterministic; a new request ID starts a new planner-attempt budget without resetting review rounds. No mutable shard-state sidecar is introduced.

- [ ] **Step 1: Write failing context-closure tests**

Assert inclusion of shard units/checks, referenced source scenarios, dependency edges touching the shard, compact cross-shard endpoint stubs, referenced fixtures/object entries/bindings, and environment data. Assert unrelated IDs and full aggregates are absent. Assert the final prompt stays at or below 64 KiB.

- [ ] **Step 2: Write failing wave/resume tests**

Assert one request per pending shard, unique labels/output paths, one event per shard with attempt number, successful shard preservation, partial resume of missing/invalid shards only, per-shard three-attempt exhaustion, structural validation before completion, and stage completion only when every canonical shard is valid. Assert `rewriteRequests` checkout only the named shards/units, include validated feedback, preserve unrelated bytes, and reset planner attempt counting for the requested content version without resetting review-round history. Remove `testPlanBuilder.mjs` from `TRANSITIONAL_OUTPUT_ALLOWLIST` and prove the final planner manifest contains only staging checkout paths.

- [ ] **Step 3: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/test-plan/shardContext.test.mjs skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs
```

Expected: FAIL because stage/context exports are missing.

- [ ] **Step 4: Implement pure context slicing and the extracted stage handler**

Do not add the new state machine to `runStage.mjs`; replace its v2 planning branch with a narrow call. Keep v1 behavior in the existing builder path.

- [ ] **Step 5: Update both planner agent mirrors**

Require edit-in-place of only declared Setup/Notes fields, no global headings, no immutable field changes, and no direct canonical writes.

- [ ] **Step 6: Run planner suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/test-plan skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs skills/qa-browser-test/scripts/test/runStageTestPlanV2Dispatch.test.mjs skills/qa-browser-test/scripts/test/agentTestPlannerContractIdentityClause.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs
git add skills/qa-browser-test/scripts/lib/test-plan/shardContext.mjs skills/qa-browser-test/scripts/lib/pipeline/progressPlanningStage.mjs skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/test/test-plan/shardContext.test.mjs skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs skills/qa-browser-test/scripts/test/runStageTestPlanV2Dispatch.test.mjs skills/qa-browser-test/scripts/test/agentTestPlannerContractIdentityClause.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs .github/agents/qa-test-planner.agent.md .claude/agents/qa-test-planner.agent.md
git commit -m "feat(qa-browser-test): dispatch resumable planner shard waves"
```

### Task 14: Add structured per-shard qualitative review

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/review/shardReviewResult.mjs`
- Create: `skills/qa-browser-test/scripts/lib/review/shardedReviewStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/review/shardReviewResult.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/review/shardedReviewStage.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/review/reviewRubrics.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/review/reviewPromptBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/progressPlanningStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/eventsLogger.mjs`
- Modify: `skills/qa-browser-test/scripts/test/review/reviewRubrics.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/review/reviewPromptBuilder.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/agentTestReviewerQualitativeOnlyClause.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/unit-commit/eventsLogger.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`
- Modify: `.github/agents/qa-test-reviewer.agent.md`
- Modify: `.claude/agents/qa-test-reviewer.agent.md`

**Interfaces:**
- Canonical result is a closed discriminated union with common `{ target, input_hashes, scores, findings, verdict }`; reject unknown or missing keys at every level.
- Local target is `{ kind: 'shard', shard_id }`; each local finding is `{ rubric_id, message, shard_id, unit_ids }` and every unit belongs to that shard.
- Header target is `{ kind: 'header' }`; each header finding is `{ rubric_id, message, classification: 'source_data'|'builder_defect', unit_ids: [] }` and may not carry a shard ID.
- `input_hashes` always contains exactly `{ target_sha256, header_sha256, manifest_slice_sha256, source_slice_sha256, objects_slice_sha256, rubric_sha256 }`. For header review, `target_sha256 === header_sha256`; slices are canonical lean bytes of the exact header inputs. For local review, `target_sha256` hashes shard bytes and `header_sha256` hashes the shared header supplied as context.
- `scores` is an object whose keys are exactly the applicable rubric IDs for the target and whose values are finite numbers from 0 through 10. `verdict` is exactly `PASS` or `FAIL` and must equal the normalized applicable-weight result (`PASS` iff score >= 7).
- Produces: `validateShardReviewResult`, `reviewInputFingerprint`, `aggregateReviewReport`, and `runShardedReviewStage`.
- `runShardedReviewStage` returns `{ status: 'passed', reviewFiles }`, `{ status: 'rewrite_required', rewriteRequests }`, or `{ status: 'blocked', classification, findings }`. It builds each rewrite request in the exact Task 13 shape, including deterministic `requestId` and reviewed `baseShardSha256`.

- [ ] **Step 1: Write failing result-schema tests**

Reject unknown shard IDs, unit IDs outside the shard, header findings with shard/unit ownership, local findings without shard ownership, malformed scores, free-form Markdown, missing input hashes, and verdict/score disagreement. Canonicalize valid results to lean JSON. `header.json` must validate only the header union member.

- [ ] **Step 2: Write failing scoring tests**

Local reviews use normalized applicable rubric weights; header review uses global rubric weights. Every shard and header review must independently score at least 7. Compute a unit-weighted overall score for reporting only.

- [ ] **Step 3: Write failing stage tests**

Assert parallel review requests, per-shard JSON staging, exact input hashes for shard/header/manifest-source/object/rubric inputs, reuse only when all hashes match, one failed shard returning a Task 13 `rewriteRequest` for only that shard, one persisted `review_rewrite_requested` event per request, consumption by matching `planner_rewrite_dispatched`, resume after process exit without duplicate checkout, three valid FAIL→rewrite rounds per shard per operator-granted batch, successful review preservation, and derived `review_result.md` generation. Track three separate counters: planner attempt (max 3 per requested content version), review dispatch attempt (max 3 to obtain valid JSON for one digest), and review round (max 3 valid FAIL rewrites per batch). No counter may consume another counter's budget. Remove `runStage.mjs` from `TRANSITIONAL_REVIEW_ALLOWLIST` and assert the final transitional review set is empty.

Assert every local and header review prompt is at most 64 KiB UTF-8 and every staged result at most 32 KiB. Oversized result remains in staging, consumes only that target's review-dispatch attempt, and never produces rewrite feedback.

- [ ] **Step 4: Write header-failure tests**

Assert header/global qualitative failure stops with classification `source_data` or `builder_defect`; it never resets planner shards or regenerates identical header content.

- [ ] **Step 5: Run the review tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/review/shardReviewResult.test.mjs skills/qa-browser-test/scripts/test/review/shardedReviewStage.test.mjs
```

Expected: FAIL because structured result and sharded stage exports are missing.

- [ ] **Step 6: Implement the extracted review stage and update agent mirrors**

Keep v1 Markdown review parsing unchanged behind the v1 branch. V2 review consumes/produces validated JSON only.

- [ ] **Step 7: Run review suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/review skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs skills/qa-browser-test/scripts/test/agentTestReviewerQualitativeOnlyClause.test.mjs
git add skills/qa-browser-test/scripts/lib/review/shardReviewResult.mjs skills/qa-browser-test/scripts/lib/review/shardedReviewStage.mjs skills/qa-browser-test/scripts/lib/review/reviewRubrics.mjs skills/qa-browser-test/scripts/lib/review/reviewPromptBuilder.mjs skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/lib/pipeline/progressPlanningStage.mjs skills/qa-browser-test/scripts/lib/unit-commit/eventsLogger.mjs skills/qa-browser-test/scripts/test/review/shardReviewResult.test.mjs skills/qa-browser-test/scripts/test/review/shardedReviewStage.test.mjs skills/qa-browser-test/scripts/test/review/reviewRubrics.test.mjs skills/qa-browser-test/scripts/test/review/reviewPromptBuilder.test.mjs skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs skills/qa-browser-test/scripts/test/pipeline/progressPlanningStage.test.mjs skills/qa-browser-test/scripts/test/agentTestReviewerQualitativeOnlyClause.test.mjs skills/qa-browser-test/scripts/test/unit-commit/eventsLogger.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs .github/agents/qa-test-reviewer.agent.md .claude/agents/qa-test-reviewer.agent.md
git commit -m "feat(qa-browser-test): review progress shards independently"
```

### Task 15: Route structural gate failures by ownership

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/gateRouter.mjs`
- Create: `skills/qa-browser-test/scripts/test/coverage-contract/gateRouter.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/coverage-contract/coverageValidator.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/review/reviewExhaustion.test.mjs`

**Interfaces:**
- Produces: `classifyGateViolations(violations, progressLayout)` returning `{ shardDefects, sourceBlockers, internalDefects }`.

- [ ] **Step 1: Write failing routing tests**

Route unit/check/fixture/dependency/parity violations to the owner shard. Classify `unresolved_oracle` as a source blocker. Classify unexplained aggregate-only count mismatches as internal defects. Repository duplicate/membership failures must occur before `coverageValidator` runs.

- [ ] **Step 2: Run tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/gateRouter.test.mjs
```

Expected: FAIL because the router export is missing.

- [ ] **Step 3: Implement layered gate execution**

Order is: `validateCanonicalProgress` (including every manifest-owned field and deterministic header) → assembled parse → unchanged `validateProjection` → typed routing. The existing coverage validator remains independently rendered and assembly-agnostic; the repository validator supplies the title/depth/check-text/header parity it does not currently check. All failures remain non-waivable; only shard defects may consume planner retry budget.

- [ ] **Step 4: Run gate/review tests and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract skills/qa-browser-test/scripts/test/review/reviewExhaustion.test.mjs
git add skills/qa-browser-test/scripts/lib/coverage-contract/gateRouter.mjs skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/test/coverage-contract/gateRouter.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/coverageValidator.test.mjs skills/qa-browser-test/scripts/test/review/reviewExhaustion.test.mjs
git commit -m "feat(qa-browser-test): route gate defects to owning shards"
```

### Task 16: Bind whole-plan user approval to an immutable snapshot

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Create: `skills/qa-browser-test/scripts/lib/pipeline/progressApprovalStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/pipeline/progressApprovalStage.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/userApprovalAuditSummary.test.mjs`

**Interfaces:**
- Produces: `runProgressApprovalStage(state, opts)`.
- Approval manifest/result includes exact `snapshot_path` and `snapshot_sha256`.

- [ ] **Step 1: Write failing approval tests**

Assert approval occurs only after gate + all shard reviews + header review pass; request points to one immutable assembled snapshot; stale digest is rejected; shard change creates a new path; feedback invalidates approval; successful approval is audit-bound to the digest.

- [ ] **Step 2: Write feedback routing tests**

Unit-ID feedback routes directly to owner shards. Unscoped feedback writes `spawn_manifest_user_feedback_scope.json` with exact shape `{ type: 'user_feedback_scope', request_id, snapshot_sha256, feedback }`, where `request_id` is the SHA-256 of canonical lean JSON for `{ snapshot_sha256, feedback }`. It pauses for `user_feedback_scope_result.json` with exact shape `{ request_id, snapshot_sha256, scope: 'units'|'header_source', affected_unit_ids: string[] }`; it never guesses a shard.

Reject mismatched request IDs or snapshot digests with `USER_FEEDBACK_SCOPE_STALE`, preserve the stale result, and reissue against the current snapshot without routing it. `scope: 'units'` requires a non-empty list whose IDs all exist in `manifest.json`. `scope: 'header_source'` requires an empty list, blocks approval with `USER_FEEDBACK_HEADER_SOURCE_REQUIRED`, and never dispatches a planner rewrite. Resume that path only after header/source inputs change and a new digest, gate, review, and approval cycle succeeds. Every accepted unit rewrite likewise requires a fresh review and approval snapshot.

- [ ] **Step 3: Run the approval tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/pipeline/progressApprovalStage.test.mjs
```

Expected: FAIL because the extracted approval stage is missing.

- [ ] **Step 4: Extract and implement the approval stage**

Keep v1 approval semantics compatible, but always materialize and publish an immutable repository snapshot for both v1 and v2. No approval manifest may publish a mutable legacy root path.

- [ ] **Step 5: Run approval suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/pipeline/progressApprovalStage.test.mjs skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs skills/qa-browser-test/scripts/test/userApprovalAuditSummary.test.mjs
git add skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/lib/pipeline/progressApprovalStage.mjs skills/qa-browser-test/scripts/test/pipeline/progressApprovalStage.test.mjs skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs skills/qa-browser-test/scripts/test/userApprovalAuditSummary.test.mjs
git commit -m "feat(qa-browser-test): bind approval to progress snapshot digest"
```

### Task 17: Route execution and reconciliation mutations through the progress repository

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/progress-tracking/reconcileCli.mjs`
- Modify: `skills/qa-browser-test/scripts/test/progress-tracking/progressReconciler.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageExecutionParallel.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs`

**Interfaces:**
- Consumes: `mutateProgressUnit(..., actor: 'runtime', ...)` and derived status aggregation.
- Produces: no Status Summary writes and no whole-file runtime patches.

- [ ] **Step 1: Add failing sharded runtime tests**

Assert a result changes only its owning shard, status/check glyphs update, derived counts reflect pass/fail/degraded/blocked/skipped taxonomy, repeated reconcile is byte-stable, and parallel result ingestion loses no updates.

- [ ] **Step 2: Run focused tests and confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking/progressReconciler.test.mjs skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs skills/qa-browser-test/scripts/test/runStageExecutionParallel.test.mjs
```

Expected: FAIL because the current direct writer path cannot update a directory store.

- [ ] **Step 3: Replace whole-file I/O with repository mutations**

The driver remains the single progress writer. Do not add a progress lock. Remove `updateStatusSummaryInFile`; assembly derives counts.

- [ ] **Step 4: Run execution suites and commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/progress-tracking skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs skills/qa-browser-test/scripts/test/runStageExecutionParallel.test.mjs skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs
git add skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs skills/qa-browser-test/scripts/lib/progress-tracking/progressReconciler.mjs skills/qa-browser-test/scripts/lib/progress-tracking/reconcileCli.mjs skills/qa-browser-test/scripts/test/progress-tracking/progressReconciler.test.mjs skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs skills/qa-browser-test/scripts/test/runStageExecutionParallel.test.mjs skills/qa-browser-test/scripts/test/runStageExecutionUsesTestProgress.test.mjs
git commit -m "feat(qa-browser-test): mutate progress through shard repository"
```

### Task 18: Add combined migration, BCIN proof, docs, and release gate

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/run-artifacts/migrateProgressArtifact.mjs`
- Create: `skills/qa-browser-test/scripts/test/run-artifacts/migrateProgressArtifact.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/run-artifacts/migrateRunArtifacts.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Modify: `skills/qa-browser-test/SKILL.md`
- Modify: `skills/qa-browser-test/templates/test_progress.md`
- Modify: `skills/qa-browser-test/templates/objects_to_create.md`
- Modify: `skills/qa-browser-test/docs/workflow-diagram.html`
- Modify: `skills/qa-browser-test/reference/cli-flags.md`
- Modify: `CHANGELOG.md`
- Modify: `VERSION`
- Modify: `skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/skillMdContent.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs`

**Interfaces:**
- `migrate-run-artifacts <runDir>` orchestrates independent idempotent object and progress migrations.
- Progress archive target is fixed: `archive/test_progress.v1.md`.
- Progress returns `{ artifact: 'progress', status: 'migrated'|'already_migrated'|'absent', source_sha256, snapshot_sha256, verification }`; the combined evidence writer uses the Task 9 merge schema and never truncates an already verified object entry.

- [ ] **Step 1: Write failing progress migration subprocess tests**

Cover exact source archive bytes/SHA, semantically lossless static-header migration, unit bodies equal after canonical CRLF-to-LF normalization, a CRLF source whose archive remains byte-exact while canonical shards use LF, deep-equal parsed projection, identical ordered unit/check IDs, identical counts/gate result, deterministic summary normalization, idempotent second run, interruption recovery, equal coexistence completion, unequal coexistence refusal, malformed input refusal, progress-only and absent-progress runs, same-byte pre-existing archive acceptance, conflicting pre-existing archive refusal, object-success/progress-failure with intact object evidence, rerun after that partial failure, progress-success/object-absent evidence merge, and no `--force`.

The archive is the byte-exact preservation mechanism. Parse the legacy static header into its semantic fields and table rows, render the canonical header from the frozen manifest/environment/object inputs, and compare semantic values before promotion. Canonical formatting may normalize header whitespace only when semantics are equal; differing semantic content fails with `PROGRESS_HEADER_MISMATCH` and never silently rewrites the source.

- [ ] **Step 2: Extend E2E coverage**

Add:

- a small v2 run producing one progress shard;
- a large v2 run producing multiple families and multiple chunks in one family;
- a partial planner wave resumed for only missing/invalid shards;
- one failed shard review rewritten alone;
- cross-shard dependency closure;
- oversized/invalid staged output rejection;
- runtime tick + reconcile after sharded approval;
- unchanged v1 monolithic execution;
- both object aggregate schemas.
- final boundary enforcement with both transitional allowlists empty and only repository/specialized-migrator legacy-path access.

- [ ] **Step 3: Run migration and E2E tests to confirm red**

```bash
npx vitest run skills/qa-browser-test/scripts/test/run-artifacts/migrateProgressArtifact.test.mjs skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs
```

Expected: FAIL because progress migration and the enabled sharded v2 path are not complete.

- [ ] **Step 4: Implement progress migration and combined CLI recovery**

Archive source only after the candidate canonical assembly passes repository validation, semantic header equality, unit-body equality after canonical CRLF-to-LF normalization, parsed deep equality, and `validateProjection`. Preserve the untouched legacy bytes only in the archive. Write `archive/run-artifact-migration.json` with source hashes, canonical snapshot hashes, counts, and gate outcome using lean JSON.

- [ ] **Step 5: Update operator and agent documentation**

Document canonical directories, immutable snapshots, explicit migration requirement, per-shard retries/reviews, digest-bound approval, CLI usage, and the fact that classifier output remains aggregate staging and is not made untruncatable by this work.

- [ ] **Step 6: Run focused migration and E2E tests**

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/run-artifacts \
  skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs \
  skills/qa-browser-test/scripts/test/runShDryRun.test.mjs \
  skills/qa-browser-test/scripts/test/skillMdContent.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Run local BCIN-8194 acceptance migration**

Capture pre-migration status and gate evidence, then run:

```bash
bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts \
  output/qa-browser-test/BCIN-8194
```

Verify inside the ignored run directory:

- archive source hashes match the pre-migration monoliths;
- progress parse and object aggregate are deep-equal to pre-migration snapshots;
- ordered unit/check IDs and status counts are identical;
- Stage-4 coverage gate reports 0 missing, 0 extra, and ok;
- a second migration invocation is a no-op success;
- no ignored run artifact is staged for commit.

- [ ] **Step 8: Run the complete quality gate**

```bash
npx vitest run skills/qa-browser-test/scripts/test
npm test
git diff --check
```

Expected: every command exits 0. Confirm every new module is below 200 lines and every new function below 50 lines.

- [ ] **Step 9: Bump release metadata and commit**

Set `VERSION` to `0.15.47.0` and add the matching `## [0.15.47.0] - 2026-07-22` CHANGELOG entry. The repository release convention does not update `package.json`/`package-lock.json` for this four-component skill-bundle release. Then:

```bash
git add skills/qa-browser-test/SKILL.md skills/qa-browser-test/templates/test_progress.md skills/qa-browser-test/templates/objects_to_create.md skills/qa-browser-test/docs/workflow-diagram.html skills/qa-browser-test/reference/cli-flags.md skills/qa-browser-test/scripts/lib/run-artifacts/migrateProgressArtifact.mjs skills/qa-browser-test/scripts/lib/run-artifacts/migrateRunArtifacts.mjs skills/qa-browser-test/scripts/run.sh skills/qa-browser-test/scripts/test/run-artifacts/migrateProgressArtifact.test.mjs skills/qa-browser-test/scripts/test/run-artifacts/repositoryBoundary.test.mjs skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs skills/qa-browser-test/scripts/test/runShDryRun.test.mjs skills/qa-browser-test/scripts/test/skillMdContent.test.mjs CHANGELOG.md VERSION
git commit -m "feat(qa-browser-test): release canonical sharded run artifacts"
```

Do not add anything under `output/`.

---

## Release Acceptance Checklist

- [ ] Every new object manifest is a canonical directory regardless of aggregate schema.
- [ ] Every new v2 progress artifact is a canonical directory, including one-shard runs.
- [ ] V1 progress monoliths remain readable and executable without reinterpretation.
- [ ] Legacy mutation fails with an explicit migration command.
- [ ] Canonical corruption or canonical/legacy ambiguity fails closed.
- [ ] All store-owned JSON is stable minified lean JSON with one LF.
- [ ] Planner and reviewer prompts/outputs obey configured byte ceilings.
- [ ] Planner, reviewer, and approval reuse is bound to exact content hashes.
- [ ] Only failed/missing/invalid shards are retried; budgets are per shard.
- [ ] Header/global review failure never retries the planner.
- [ ] Structural/source/internal gate defects follow their typed recovery paths.
- [ ] Runtime updates touch only one owning progress shard and derive summary counts.
- [ ] Object updates preserve concurrent commits through the existing commit lock.
- [ ] Production direct-path bypass test passes.
- [ ] BCIN-8194 local migration proof passes without force-adding ignored data.
- [ ] `npx vitest run skills/qa-browser-test/scripts/test`, `npm test`, and `git diff --check` all pass.

## Explicit Non-Goals

- Sharding `coverage_execution_manifest.json`.
- Sharded dependency-classifier generation; classifier output remains aggregate staging with warning/failure ceilings.
- Migrating or reinterpreting v1 progress into coverage-contract v2.
- Adding a second global lock for progress or object stores.
- Rendering BCIN-8194’s focused real Setup steps or executing its scenarios.
- Fixing the existing qualitative review findings themselves.
- Committing ignored real-run artifacts.
