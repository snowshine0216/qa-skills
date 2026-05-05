# qa-browser-test Per-Unit Rework — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Promote the per-unit (per-object, per-scenario) boundary to a first-class concept across schemas, filesystem layout, events, findings sync, and token usage so that the six observability/durability defects in `output/qa-browser-test/BCDA-8653` cannot recur.

**Architecture:** Three invariants — (1) per-unit completion is atomic via `runStage.mjs write-object-meta`/`write-meta`, which fans out into events.jsonl, findings sync, usage aggregation, screenshot audit, and task.json reconcile; (2) disk is the source of truth — every CLI entry calls `reconcileFromDisk(runDir)` first; (3) per-unit containers (`objects/<name>/`, `scenarios/<id>/`) eliminate filesystem chaos, with screenshot paths pinned via `QA_BROWSER_SCREENSHOT_DIR` env var plus a post-spawn audit backstop.

**Tech Stack:** Node 22 ESM, vitest, native `fs`/`fs/promises`, `lib/json-io.mjs`, `lib/cost-tracker/`, `lib/strategy-test/`. Tests live under `skills/qa-browser-test/scripts/test/` (mirroring source paths). Subprocess CLI smoke tests use `spawnSync(process.execPath, [...])`.

**Spec:** [docs/superpowers/specs/2026-05-04-qa-browser-test-per-unit-rework-design.md](../specs/2026-05-04-qa-browser-test-per-unit-rework-design.md)

**Reference run with the bugs:** `output/qa-browser-test/BCDA-8653/` — useful as a regression target for end-to-end tests.

---

## File Structure

**New modules (under `skills/qa-browser-test/scripts/lib/`):**
- `unitContainer.mjs` — pure path helpers for `objects/<name>/` and `scenarios/<id>/`.
- `objectsManifest.mjs` — pure I/O for `objects_to_create.json` (read, update entry status, summarise).
- `reconciler.mjs` — `reconcileFromDisk(runDir)`: scans `objects/*/result.json` + `scenarios/*/result.json`, synthesises missing `object_end`/`scenario_end` events, recomputes `objects_to_create.json[].status`, `task.json.stages.*.items_*`, `task.json.scenarios[]`. Idempotent.
- `screenshotAuditor.mjs` — `auditScreenshots(runDir, currentUnit)`: globs root-level `*.png`, attributes to `currentUnit`, parks orphans, rewrites moved-file paths in `result.json.errors[].screenshot`.
- `findingsSyncRunner.mjs` — wrapper around `bin/strategy-test-run sync-findings --json`.

**New tests (under `skills/qa-browser-test/scripts/test/`):**
- `unitContainer.test.mjs`, `objectsManifest.test.mjs`, `reconciler.test.mjs`, `screenshotAuditor.test.mjs`, `findingsSyncRunner.test.mjs`.
- `runStageMarkDispatched.test.mjs`, `runStageReconcileCli.test.mjs`, `runStageEndToEnd.test.mjs`.

**Modified modules:**
- `eventsLogger.mjs` — add `appendObjectStartEvent`, `appendObjectEndEvent`, `appendSpawnEvent`.
- `workflowState.mjs` — narrow `defaultRun()`; delete `appendSpawnHistory`; stop touching `run.*_completed_at`; deprecate `recordItemCompletion`.
- `runStage.mjs` — rewrite `writeObjectMeta`/`writeScenarioMeta` as atomic commit; add `mark-object-dispatched`, `mark-scenario-dispatched`, `reconcile` CLI subcommands; `runObjectCreation`/`runExecution` emit per-unit output paths + `env` block; remove `--findings-count` flag; reconcile at top of every CLI invocation.
- `objectCreatorBuilder.mjs` — output path `objects/<name>/result.json`; add Screenshot Location + Usage Sidecar blocks; new `errors[]` shape with `status`/`screenshot`.
- `scenarioRunner.mjs` — output path `scenarios/<id>/result.json`; mirror screenshot + usage sidecar; new `errors[]` shape.
- `standaloneFileCreatorBuilder.mjs` — sidecar at `test-data/<name>.result.json` + `test-data/<name>.usage.json`.
- `runUsageAggregator.mjs` — JSON-source path scanning `objects/*/usage.json`, `scenarios/*/usage.json`, `test-data/*.usage.json`; coverage based on expected unit list.
- `findingsTracker.mjs` — `findings_before` cache per unit at `objects/<name>/.findings_before` survives kill+resume.
- `showStatus.mjs` — calls `reconcileFromDisk` first; reads `objects/<name>/meta.json` and `scenarios/<id>/meta.json`; adds Objects table, surfaces `objects_to_create.json[].errors[].length`, prints `run_usage.json.totals`.
- `finalReportBuilder.mjs` — point report agent at new layout; add Per-object outcomes section.
- `suggestionAgent.mjs` — prompt knows new file shape.
- `SKILL.md` — pipeline table, Stage 5 protocol shrunk to 3 commands, drop sync-findings prose, Cost Tracking section updated.
- `templates/objects_to_create.md` — document new `status` enum, `errors[]`, `result_path`, `attempts`, `last_attempt_at`, `findings_synced_files`.
- `templates/test_progress.md` — mention `scenarios/<id>/` container.
- `.claude/agents/qa-object-creator.agent.md`, `.claude/agents/qa-scenario-executor.agent.md`, `.claude/agents/qa-standalone-file-creator.agent.md` — drop `## Usage` markdown contract; document `usage.json` sidecar + `$QA_BROWSER_SCREENSHOT_DIR` + new `result.json` shape with `status`/`errors[]`. Mirror in `.github/agents/` if those copies exist.

**Cross-skill change:**
- `lib/strategy-test/runnerCli.mjs` — add `--json` output mode for `sync-findings` emitting `{ ok, applied_files, already_promoted }`.

**Deferred follow-up (Phase 9):**
- Audit `progressBuilder.mjs`, `progressMdWriter.mjs`, `progressReconciler.mjs`, `progressTracker.mjs`. Keep `progressMdWriter`; fold others into `reconciler.mjs` if redundant.

---

## Phase 0 — Scaffolding

### Task 0.1: Create empty test files with `it.todo` placeholders

**Files:**
- Create: `skills/qa-browser-test/scripts/test/unitContainer.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/reconciler.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs`

The `it.todo` shells make every test target visible to vitest immediately; later tasks fill them in one-by-one.

- [ ] **Step 1: Write each empty test file**

```js
// skills/qa-browser-test/scripts/test/unitContainer.test.mjs
import { describe, it } from 'vitest'
describe('unitContainer', () => {
  it.todo('objectContainerDir returns objects/<name>')
  it.todo('scenarioContainerDir returns scenarios/<id>')
  it.todo('unitResultPath, unitMetaPath, unitUsagePath compose container + filename')
  it.todo('unitScreenshotsDir returns container + screenshots/')
  it.todo('rejects names containing path separators or ..')
})
```

```js
// skills/qa-browser-test/scripts/test/objectsManifest.test.mjs
import { describe, it } from 'vitest'
describe('objectsManifest', () => {
  it.todo('readObjectsManifest returns null when file is missing')
  it.todo('updateEntryStatus returns a new manifest (immutability)')
  it.todo('updateEntryStatus by name updates only the matching entry')
  it.todo('summarizeStatus counts pending/in_progress/created/partial/failed')
  it.todo('rejects unknown status values')
})
```

```js
// skills/qa-browser-test/scripts/test/reconciler.test.mjs
import { describe, it } from 'vitest'
describe('reconciler', () => {
  it.todo('cold run with no objects/ or scenarios/ is a no-op')
  it.todo('synthesizes object_end events for objects/<name>/result.json without prior end event')
  it.todo('synthesizes scenario_end events for scenarios/<id>/result.json without prior end event')
  it.todo('mirrors errors[] from result.json into objects_to_create.json[].errors')
  it.todo('updates objects_to_create.json[].status from result.json.status')
  it.todo('recomputes task.json.stages.object_creation.items_completed/items_pending')
  it.todo('recomputes task.json.scenarios[] from scenarios/<id>/result.json')
  it.todo('is idempotent: second call with same disk state changes nothing')
  it.todo('leaves status:in_progress when result.json absent but object_start event present')
})
```

```js
// skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
import { describe, it } from 'vitest'
describe('screenshotAuditor', () => {
  it.todo('moves stray <runDir>/*.png into objects/<name>/screenshots/')
  it.todo('renumbers moved files to continue the unit sequence')
  it.todo('parks unattributable strays under _orphan_screenshots/<isoTimestamp>/')
  it.todo('rewrites result.json.errors[].screenshot paths after a move')
  it.todo('is a no-op when no strays exist')
})
```

```js
// skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs
import { describe, it } from 'vitest'
describe('findingsSyncRunner', () => {
  it.todo('parses {ok, applied_files, already_promoted} from --json stdout')
  it.todo('returns { syncedFiles: [] } when sync-findings exits non-zero')
  it.todo('throws when JSON output is malformed')
})
```

```js
// skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs
import { describe, it } from 'vitest'
describe('runStage mark-object-dispatched / mark-scenario-dispatched', () => {
  it.todo('appends object_start and spawn events idempotently')
  it.todo('writes objects/<name>/.findings_before snapshot')
  it.todo('appends scenario_start and spawn events for scenarios')
  it.todo('rejects unsafe object names with exit 2')
})
```

```js
// skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs
import { describe, it } from 'vitest'
describe('runStage reconcile CLI', () => {
  it.todo('runs reconcileFromDisk, exits 0, prints summary line')
  it.todo('synthesizes missing object_end events from disk')
  it.todo('detects pre-2026-05 layout (object_result_*.json at root) and exits 2 with a clear error')
})
```

```js
// skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs
import { describe, it } from 'vitest'
describe('runStage end-to-end (per-unit rework)', () => {
  it.todo('Stage 5 + Stage 6 with fake subagents leave no PNGs at run-dir root')
  it.todo('all units report status: created / pass after reconcile')
  it.todo('events.jsonl has matched object_start/object_end pairs for every unit')
  it.todo('run_usage.json.totals are non-zero')
  it.todo('objects_to_create.json mirrors errors[] for the partial subagent')
})
```

- [ ] **Step 2: Run vitest to confirm the test files load and skip cleanly**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/angry-hoover-e4f9d9 && npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs skills/qa-browser-test/scripts/test/objectsManifest.test.mjs skills/qa-browser-test/scripts/test/reconciler.test.mjs skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs`

Expected: 8 files, all tests skipped (todo), exit 0.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/unitContainer.test.mjs \
        skills/qa-browser-test/scripts/test/objectsManifest.test.mjs \
        skills/qa-browser-test/scripts/test/reconciler.test.mjs \
        skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs \
        skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs \
        skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs \
        skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs \
        skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs
git commit -m "test(qa-browser-test): scaffold per-unit rework test files with it.todo"
```

---

## Phase 1 — Pure Helpers

### Task 1.1: `unitContainer.mjs` — pure path helpers

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/unitContainer.mjs`
- Test: `skills/qa-browser-test/scripts/test/unitContainer.test.mjs` (extend the it.todo from Phase 0)

This module owns every path that mentions `objects/<name>/...` or `scenarios/<id>/...` so future renames hit one file. Path-traversal guard rejects ids containing `/`, `\`, or `..`.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/unitContainer.test.mjs
import { describe, it, expect } from 'vitest'
import {
  objectContainerDir, scenarioContainerDir,
  unitResultPath, unitMetaPath, unitUsagePath, unitScreenshotsDir,
  assertSafeUnitName,
} from '../lib/unitContainer.mjs'

describe('unitContainer', () => {
  it('objectContainerDir returns objects/<name>', () => {
    expect(objectContainerDir('/run', 'QA-Foo')).toBe('/run/objects/QA-Foo')
  })
  it('scenarioContainerDir returns scenarios/<id>', () => {
    expect(scenarioContainerDir('/run', 'scenario-03')).toBe('/run/scenarios/scenario-03')
  })
  it('unitResultPath, unitMetaPath, unitUsagePath compose container + filename', () => {
    const dir = '/run/objects/QA-Foo'
    expect(unitResultPath(dir)).toBe('/run/objects/QA-Foo/result.json')
    expect(unitMetaPath(dir)).toBe('/run/objects/QA-Foo/meta.json')
    expect(unitUsagePath(dir)).toBe('/run/objects/QA-Foo/usage.json')
  })
  it('unitScreenshotsDir returns container + screenshots/', () => {
    expect(unitScreenshotsDir('/run/objects/QA-Foo')).toBe('/run/objects/QA-Foo/screenshots')
  })
  it('rejects names containing path separators or ..', () => {
    expect(() => assertSafeUnitName('foo/bar', 'objectName')).toThrow(/path separators/)
    expect(() => assertSafeUnitName('..', 'objectName')).toThrow(/\.\./)
    expect(() => assertSafeUnitName('foo\\bar', 'objectName')).toThrow(/path separators/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

```js
// skills/qa-browser-test/scripts/lib/unitContainer.mjs
// Pure path helpers for per-unit containers (Stage 5 objects, Stage 6 scenarios).
// Single source of truth for the per-unit filesystem layout introduced by the
// per-unit rework (2026-05). All callers must go through these helpers so the
// layout can be renamed in one place.
import { join } from 'node:path'

export function assertSafeUnitName(id, label) {
  if (!id || /[/\\]/.test(id) || id.split(/[/\\]/).includes('..')) {
    throw new Error(`Invalid ${label} "${id}": must not contain path separators or '..'`)
  }
}

export function objectContainerDir(runDir, objectName) {
  assertSafeUnitName(objectName, 'objectName')
  return join(runDir, 'objects', objectName)
}

export function scenarioContainerDir(runDir, scenarioId) {
  assertSafeUnitName(scenarioId, 'scenarioId')
  return join(runDir, 'scenarios', scenarioId)
}

export function unitResultPath(unitDir) { return join(unitDir, 'result.json') }
export function unitMetaPath(unitDir) { return join(unitDir, 'meta.json') }
export function unitUsagePath(unitDir) { return join(unitDir, 'usage.json') }
export function unitScreenshotsDir(unitDir) { return join(unitDir, 'screenshots') }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/unitContainer.mjs \
        skills/qa-browser-test/scripts/test/unitContainer.test.mjs
git commit -m "feat(qa-browser-test): add unitContainer pure path helpers"
```

### Task 1.2: `objectsManifest.mjs` — pure I/O for objects_to_create.json

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/objectsManifest.mjs`
- Test: `skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`

Replaces ad-hoc reads scattered through `runStage.mjs`. Owns the new `status` enum (`pending | in_progress | created | partial | failed`), the `errors[]` mirror, and `summarizeStatus` for the reconciler's `items_completed/items_pending` recompute.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/objectsManifest.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest, writeObjectsManifest,
  updateEntryStatus, summarizeStatus, isValidStatus,
  STATUSES,
} from '../lib/objectsManifest.mjs'

describe('objectsManifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'om-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('readObjectsManifest returns null when file is missing', async () => {
    expect(await readObjectsManifest(runDir)).toBeNull()
  })

  it('updateEntryStatus returns a new manifest (immutability)', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'pending' }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created' })
    expect(next).not.toBe(manifest)
    expect(manifest.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[0].status).toBe('created')
  })

  it('updateEntryStatus by name updates only the matching entry', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'pending' },
        { name: 'B', status: 'pending' },
      ],
      standalone_files: [{ name: 'C', status: 'pending' }],
    }
    const next = updateEntryStatus(manifest, 'B', { status: 'failed', errors: [{ code: 'X' }] })
    expect(next.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[1].status).toBe('failed')
    expect(next.strategy_objects[1].errors).toEqual([{ code: 'X' }])
    expect(next.standalone_files[0].status).toBe('pending')
  })

  it('updateEntryStatus also matches standalone_files entries by name', () => {
    const manifest = { strategy_objects: [], standalone_files: [{ name: 'data.csv', status: 'pending' }] }
    const next = updateEntryStatus(manifest, 'data.csv', { status: 'created' })
    expect(next.standalone_files[0].status).toBe('created')
  })

  it('summarizeStatus counts pending/in_progress/created/partial/failed', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'partial' },
        { name: 'C', status: 'pending' },
      ],
      standalone_files: [
        { name: 'D', status: 'failed' },
        { name: 'E', status: 'in_progress' },
      ],
    }
    expect(summarizeStatus(manifest)).toEqual({
      total: 5,
      pending: 1, in_progress: 1, created: 1, partial: 1, failed: 1,
    })
  })

  it('isValidStatus rejects unknown values', () => {
    expect(isValidStatus('created')).toBe(true)
    expect(isValidStatus('partial')).toBe(true)
    expect(isValidStatus('done')).toBe(false)
    expect(isValidStatus(undefined)).toBe(false)
  })

  it('STATUSES is the exhaustive enum list', () => {
    expect(STATUSES).toEqual(['pending', 'in_progress', 'created', 'partial', 'failed'])
  })

  it('writeObjectsManifest then readObjectsManifest roundtrips', async () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'created' }], standalone_files: [] }
    await writeObjectsManifest(runDir, manifest)
    expect(await readObjectsManifest(runDir)).toEqual(manifest)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

```js
// skills/qa-browser-test/scripts/lib/objectsManifest.mjs
// Pure I/O for objects_to_create.json. Owns the per-unit `status` enum and the
// errors[] mirror. Replaces the ad-hoc readJson/writeJson calls scattered
// through runStage.mjs so future schema migrations land in one place.
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../lib/json-io.mjs'

export const STATUSES = ['pending', 'in_progress', 'created', 'partial', 'failed']

export function isValidStatus(status) {
  return STATUSES.includes(status)
}

const FILE = 'objects_to_create.json'

export async function readObjectsManifest(runDir) {
  return readJson(join(runDir, FILE), null)
}

export async function writeObjectsManifest(runDir, manifest) {
  await writeJson(join(runDir, FILE), manifest)
}

// Pure: return a new manifest with the named entry updated. Searches both
// strategy_objects and standalone_files. Throws on unknown entry name.
export function updateEntryStatus(manifest, name, fields) {
  if (fields.status !== undefined && !isValidStatus(fields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === name ? { ...e, ...fields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

// Pure: count entries by status across both arrays. Entries with no status
// are treated as 'pending' for summary purposes.
export function summarizeStatus(manifest) {
  const all = [
    ...(manifest.strategy_objects || []),
    ...(manifest.standalone_files || []),
  ]
  const counts = { total: all.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
  for (const entry of all) {
    const s = isValidStatus(entry.status) ? entry.status : 'pending'
    counts[s] += 1
  }
  return counts
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectsManifest.mjs \
        skills/qa-browser-test/scripts/test/objectsManifest.test.mjs
git commit -m "feat(qa-browser-test): add objectsManifest with status enum + summarize"
```

### Task 1.3: Extend `eventsLogger.mjs` with object/spawn events

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/eventsLogger.mjs`
- Modify: `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`

Adds three new event kinds: `object_start`, `object_end`, `spawn`. All key on `id` so multiple per stage are allowed (mirrors existing `scenario_start`/`scenario_end`).

- [ ] **Step 1: Add failing tests at the end of `eventsLogger.test.mjs`**

```js
// Append to skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
import {
  appendObjectStartEvent, appendObjectEndEvent, appendSpawnEvent,
} from '../lib/eventsLogger.mjs'

describe('eventsLogger — object_start / object_end / spawn (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-pu-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appendObjectStartEvent writes kind:object_start with id keyed on object_name', async () => {
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'QA-Foo',
      object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z',
    })
  })

  it('appendObjectEndEvent records status', async () => {
    await appendObjectEndEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', status: 'created',
      timestamp: '2026-05-04T08:00:05.000Z',
    })
    const events = await readEvents(runDir)
    expect(events[0].kind).toBe('object_end')
    expect(events[0].status).toBe('created')
    expect(events[0].id).toBe('QA-Foo')
  })

  it('object_start dedupes per (stage, attempt, object_name)', async () => {
    await appendObjectStartEvent(runDir, { stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z' })
    await appendObjectStartEvent(runDir, { stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:30.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-05-04T08:00:00.000Z')
  })

  it('appendSpawnEvent records subagent + manifest_path keyed on stage::subagent::attempt', async () => {
    await appendSpawnEvent(runDir, {
      stage: 'object_creation', subagent: 'qa-object-creator', attempt: 1,
      manifest_path: '/abs/spawn_manifest.json', timestamp: '2026-05-04T08:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events[0]).toEqual({
      kind: 'spawn',
      stage: 'object_creation',
      attempt: 1,
      id: 'object_creation::qa-object-creator::1',
      subagent: 'qa-object-creator',
      manifest_path: '/abs/spawn_manifest.json',
      timestamp: '2026-05-04T08:00:00.000Z',
    })
  })

  it('two spawn events with different attempts both append', async () => {
    await appendSpawnEvent(runDir, { stage: 'execution', subagent: 'qa-scenario-executor', attempt: 1, manifest_path: '/p1', timestamp: '2026-05-04T08:00:00.000Z' })
    await appendSpawnEvent(runDir, { stage: 'execution', subagent: 'qa-scenario-executor', attempt: 2, manifest_path: '/p2', timestamp: '2026-05-04T08:01:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`
Expected: FAIL on the new describe block.

- [ ] **Step 3: Add the three exports to `eventsLogger.mjs`**

Append below `appendProgressEvent`:

```js
// Per-unit rework (2026-05): object_start/object_end mirror scenario_start/end
// for Stage 5 visibility. spawn events replace run.json.spawn_history; the id
// composes stage::subagent::attempt so multiple spawns within a stage do not
// collide under the existing idempotency key.
export async function appendObjectStartEvent(runDir, { stage, attempt = 1, object_name, timestamp }) {
  await appendEvent(runDir, {
    kind: 'object_start', stage, attempt, id: object_name, object_name, timestamp,
  })
}

export async function appendObjectEndEvent(runDir, { stage, attempt = 1, object_name, status, timestamp }) {
  await appendEvent(runDir, {
    kind: 'object_end', stage, attempt, id: object_name, object_name, status, timestamp,
  })
}

export async function appendSpawnEvent(runDir, { stage, attempt = 1, subagent, manifest_path, timestamp }) {
  await appendEvent(runDir, {
    kind: 'spawn',
    stage,
    attempt,
    id: `${stage}::${subagent}::${attempt}`,
    subagent,
    manifest_path,
    timestamp,
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`
Expected: PASS (all describe blocks).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/eventsLogger.mjs \
        skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
git commit -m "feat(qa-browser-test): add object_start/object_end/spawn events"
```

### Task 1.4: Narrow `workflowState.mjs` — drop spawn_history and *_completed_at

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs`
- Modify: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

Per the spec, `run.json` becomes immutable run metadata. Removed: `last_active_stage`, `*_completed_at`, `spawn_history`, `summary`, `updated_at` mutation. `appendSpawnHistory` is deleted (callers move to `appendSpawnEvent`). `recordItemCompletion` is removed entirely — the reconciler is now the only writer of `items_completed`.

- [ ] **Step 1: Add failing tests for the new shape**

Replace the existing `defaultRun` test block in `workflowState.test.mjs` (search for `defaultRun`) with:

```js
describe('defaultRun (narrowed by per-unit rework)', () => {
  it('returns only immutable run metadata fields', () => {
    const run = defaultRun('BCDA-8653')
    expect(run).toEqual({
      run_id: 'BCDA-8653',
      strategy_test_run_dir: null,
      started_at: expect.any(String),
    })
    // Narrowed-out fields must be absent
    expect(run).not.toHaveProperty('updated_at')
    expect(run).not.toHaveProperty('last_active_stage')
    expect(run).not.toHaveProperty('init_completed_at')
    expect(run).not.toHaveProperty('object_creation_completed_at')
    expect(run).not.toHaveProperty('spawn_history')
    expect(run).not.toHaveProperty('summary')
  })
})

describe('beginStage / finishStage no longer touch run', () => {
  it('beginStage returns the run unchanged', () => {
    const task = defaultTask('R', '/p', null, {})
    const run = defaultRun('R')
    const result = beginStage(task, run, 'init')
    expect(result.run).toBe(run)
  })
  it('finishStage returns the run unchanged', () => {
    const task = defaultTask('R', '/p', null, {})
    const run = defaultRun('R')
    const result = finishStage(task, run, 'init', { status: 'completed' })
    expect(result.run).toBe(run)
  })
})

describe('appendSpawnHistory and recordItemCompletion are removed', () => {
  it('does not export appendSpawnHistory', async () => {
    const mod = await import('../lib/workflowState.mjs')
    expect(mod.appendSpawnHistory).toBeUndefined()
  })
  it('does not export recordItemCompletion', async () => {
    const mod = await import('../lib/workflowState.mjs')
    expect(mod.recordItemCompletion).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: FAIL on the four new describe blocks.

- [ ] **Step 3: Edit `workflowState.mjs`**

Replace `defaultRun` with:

```js
// Pure: create a default run. Per-unit rework (2026-05) narrowed this to
// immutable run metadata only. Live state lives in task.json (reconciled),
// history lives in events.jsonl (spawn events replaced spawn_history).
export function defaultRun(runId) {
  return {
    run_id: runId,
    strategy_test_run_dir: null,
    started_at: nowIso(),
  }
}
```

Replace `beginStage` with:

```js
// Pure: mark a stage as in_progress — returns updated task. run is returned
// unchanged (no last_active_stage, no updated_at).
export function beginStage(task, run, stageKey) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const isResume = currentStage.status === 'in_progress' && currentStage.started_at
  const updatedStage = {
    ...currentStage,
    status: 'in_progress',
    started_at: isResume ? currentStage.started_at : timestamp,
  }
  const updatedTask = {
    ...task,
    status: task.status === 'completed' ? 'completed' : 'in_progress',
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  return { task: updatedTask, run }
}
```

Replace `finishStage` with:

```js
// Pure: mark a stage as completed or skipped — returns updated task; run is
// returned unchanged. Stage *_completed_at fields on run no longer exist.
export function finishStage(task, run, stageKey, { status = 'completed', skipped_reason } = {}) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const { completed_at: _dropCompleted, skipped_at: _dropSkipped, skipped_reason: _dropSkippedReason, ...stageRest } = currentStage
  const updatedStage = {
    ...stageRest,
    status,
    ...(status === 'completed' ? { completed_at: timestamp } : {}),
    ...(status === 'skipped' ? { skipped_at: timestamp, ...(skipped_reason ? { skipped_reason } : {}) } : {}),
  }
  const taskStatus = stageKey === 'final_report' ? 'completed' : task.status === 'completed' ? 'completed' : 'in_progress'
  const updatedTask = {
    ...task,
    status: taskStatus,
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  return { task: updatedTask, run }
}
```

Update `beginStageWithEvent` (drop the run mutation it relied on):

```js
// I/O: wrap beginStage with an idempotent start-event append to events.jsonl.
export async function beginStageWithEvent(task, run, stageKey, { runDir, attempt = 1 } = {}) {
  const result = beginStage(task, run, stageKey)
  if (runDir) {
    await appendStartEvent(runDir, {
      stage: stageKey,
      attempt,
      timestamp: result.task.stages[stageKey].started_at,
    })
  }
  return result
}
```

Delete `appendSpawnHistory` and `recordItemCompletion` exports entirely. Adjust `saveState` so it no longer touches `run.updated_at`:

```js
export async function saveState({ taskPath, runPath, task, run }) {
  const updatedTask = { ...task, updated_at: nowIso() }
  await writeJson(taskPath, updatedTask)
  await writeJson(runPath, run)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS (the three new describe blocks).

- [ ] **Step 5: Build expected to fail elsewhere — capture the call sites**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: many failures inside `runStage.mjs`-driven tests because they reference `appendSpawnHistory`, `recordItemCompletion`, `last_active_stage`, `*_completed_at`, etc.

Record which test files break (e.g. `runStageObjectCreationManifest.test.mjs`, `runStageRetry.test.mjs`, `runStageReviewLoop.test.mjs`) — they will be fixed in Phase 4 / Phase 6.

- [ ] **Step 6: Mark known-broken tests with `it.skip` and a TODO comment so the suite is green**

For every test that fails purely because it asserts on the now-removed run fields or imports `appendSpawnHistory`, change `it(...)` to `it.skip(...)` and add `// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired`. Do **not** alter test logic. The same TODO marker is grepped at the end of Phase 4 / Phase 6 to confirm everything is re-enabled.

- [ ] **Step 7: Run full suite again to confirm green**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall, with the skipped count matching what you tagged in Step 6.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs \
        skills/qa-browser-test/scripts/test/
git commit -m "refactor(qa-browser-test): narrow workflowState run schema for per-unit rework"
```

---

## Phase 2 — Reconciler + Screenshot Auditor

### Task 2.1: `reconciler.mjs` — disk → state reconciler

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/reconciler.mjs`
- Test: `skills/qa-browser-test/scripts/test/reconciler.test.mjs`

`reconcileFromDisk(runDir)` is the new source of truth. Called from every CLI entry. Recomputes `objects_to_create.json[].status/errors`, `task.json.stages.object_creation.items_*`, `task.json.scenarios[]`, and synthesises missing `object_end`/`scenario_end` events with `reconciled: true`.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/reconciler.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJson, readJson } from '../../../../lib/json-io.mjs'
import { readEvents, appendObjectStartEvent } from '../lib/eventsLogger.mjs'
import { reconcileFromDisk } from '../lib/reconciler.mjs'

async function seedRun(runDir) {
  await writeJson(join(runDir, 'task.json'), {
    run_id: 'R',
    status: 'in_progress',
    stages: {
      object_creation: { status: 'in_progress', items_completed: 0, items_pending: ['A', 'B'], items_total: 2 },
      execution: { status: 'pending' },
    },
    scenarios: [
      { id: 'scenario-01', title: 'one', status: 'pending', steps_pass: 0 },
      { id: 'scenario-02', title: 'two', status: 'pending', steps_pass: 0 },
    ],
  })
  await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
  await writeJson(join(runDir, 'objects_to_create.json'), {
    strategy_objects: [
      { name: 'A', status: 'pending' },
      { name: 'B', status: 'pending' },
    ],
    standalone_files: [],
  })
}

describe('reconcileFromDisk', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rec-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('cold run with no objects/ or scenarios/ is a no-op', async () => {
    await seedRun(runDir)
    const before = await readJson(join(runDir, 'task.json'))
    await reconcileFromDisk(runDir)
    const after = await readJson(join(runDir, 'task.json'))
    expect(after.stages.object_creation.items_completed).toBe(0)
    expect(after.stages.object_creation.items_pending).toEqual(['A', 'B'])
    expect(after.scenarios.map(s => s.status)).toEqual(['pending', 'pending'])
  })

  it('synthesizes object_end events for objects/<name>/result.json without prior end event', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A', status: 'created', completed_at: '2026-05-04T00:01:00.000Z',
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endA = events.find(e => e.kind === 'object_end' && e.id === 'A')
    expect(endA).toBeDefined()
    expect(endA.status).toBe('created')
    expect(endA.reconciled).toBe(true)
  })

  it('synthesizes scenario_end events for scenarios/<id>/result.json without prior end event', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'pass', steps_pass: 3,
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endS = events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')
    expect(endS).toBeDefined()
    expect(endS.status).toBe('pass')
    expect(endS.reconciled).toBe(true)
  })

  it('mirrors errors[] from result.json into objects_to_create.json[].errors', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'fail', screenshot: 'objects/A/screenshots/047.png', captured_at: '2026-05-04T00:00:30.000Z' }],
    })
    await reconcileFromDisk(runDir)
    const manifest = await readJson(join(runDir, 'objects_to_create.json'))
    const a = manifest.strategy_objects.find(o => o.name === 'A')
    expect(a.status).toBe('partial')
    expect(a.errors).toHaveLength(1)
    expect(a.errors[0].screenshot).toBe('objects/A/screenshots/047.png')
  })

  it('updates objects_to_create.json[].status from result.json.status', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const manifest = await readJson(join(runDir, 'objects_to_create.json'))
    expect(manifest.strategy_objects.find(o => o.name === 'A').status).toBe('created')
    expect(manifest.strategy_objects.find(o => o.name === 'B').status).toBe('pending')
  })

  it('recomputes task.json.stages.object_creation.items_completed/items_pending', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    expect(task.stages.object_creation.items_pending).toEqual(['B'])
    expect(task.stages.object_creation.items_total).toBe(2)
  })

  it('recomputes task.json.scenarios[] from scenarios/<id>/result.json', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'pass', steps_pass: 4, steps_total: 4,
    })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    const s1 = task.scenarios.find(s => s.id === 'scenario-01')
    expect(s1.status).toBe('pass')
    expect(s1.steps_pass).toBe(4)
  })

  it('is idempotent: second call with same disk state changes nothing', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const events1 = await readEvents(runDir)
    const task1 = await readJson(join(runDir, 'task.json'))
    await reconcileFromDisk(runDir)
    const events2 = await readEvents(runDir)
    const task2 = await readJson(join(runDir, 'task.json'))
    expect(events2).toHaveLength(events1.length)
    expect(task2.stages.object_creation).toEqual(task1.stages.object_creation)
  })

  it('leaves status:in_progress when result.json absent but object_start event present', async () => {
    await seedRun(runDir)
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'A', timestamp: '2026-05-04T00:00:01.000Z',
    })
    await reconcileFromDisk(runDir)
    const manifest = await readJson(join(runDir, 'objects_to_create.json'))
    expect(manifest.strategy_objects.find(o => o.name === 'A').status).toBe('in_progress')
  })

  it('detects pre-2026-05 layout (object_result_*.json at root) and throws LEGACY_LAYOUT', async () => {
    await seedRun(runDir)
    await writeJson(join(runDir, 'object_result_A.json'), { object_name: 'A', status: 'created' })
    await expect(reconcileFromDisk(runDir)).rejects.toThrow(/LEGACY_LAYOUT/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reconciler.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `reconciler.mjs`**

```js
// skills/qa-browser-test/scripts/lib/reconciler.mjs
// Reconciles task.json and objects_to_create.json from on-disk artefacts.
// Disk is the source of truth (per spec invariant 2). Idempotent — safe to
// call from every CLI entry, every --status, every write-*-meta.
//
// Detects pre-2026-05 layout (object_result_*.json at run-dir root) and
// fails fast — those runs are not resumable under the new code.
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'
import { readEvents, appendObjectEndEvent, appendScenarioEndEvent } from './eventsLogger.mjs'
import { readObjectsManifest, writeObjectsManifest, summarizeStatus, isValidStatus } from './objectsManifest.mjs'

const LEGACY_LAYOUT = /^(object_result_|scenario_result_|scenario_meta_).+\.json$/

async function listLegacyArtefacts(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(e => LEGACY_LAYOUT.test(e))
}

async function listObjectResults(runDir) {
  const objectsRoot = join(runDir, 'objects')
  const dirs = await readdir(objectsRoot).catch(() => [])
  const out = []
  for (const name of dirs) {
    const result = await readJson(join(objectsRoot, name, 'result.json'), null)
    if (result) out.push({ name, result })
  }
  return out
}

async function listScenarioResults(runDir) {
  const scenariosRoot = join(runDir, 'scenarios')
  const dirs = await readdir(scenariosRoot).catch(() => [])
  const out = []
  for (const id of dirs) {
    const result = await readJson(join(scenariosRoot, id, 'result.json'), null)
    if (result) out.push({ id, result })
  }
  return out
}

function eventExists(events, kind, id) {
  return events.some(e => e.kind === kind && e.id === id)
}

function eventStartedAt(events, kind, id) {
  return events.find(e => e.kind === kind && e.id === id)?.timestamp ?? null
}

export async function reconcileFromDisk(runDir) {
  const legacy = await listLegacyArtefacts(runDir)
  if (legacy.length > 0) {
    throw new Error(
      `LEGACY_LAYOUT: ${legacy.length} pre-2026-05 artefact(s) at run-dir root (e.g. ${legacy[0]}). ` +
      `This run is not resumable under the per-unit rework. Re-run from --qa-plan or move the run dir aside and start fresh.`
    )
  }

  const events = await readEvents(runDir)
  const objectResults = await listObjectResults(runDir)
  const scenarioResults = await listScenarioResults(runDir)

  let manifest = await readObjectsManifest(runDir)
  if (manifest) {
    for (const { name, result } of objectResults) {
      const status = isValidStatus(result.status) ? result.status : 'created'
      manifest = updateManifestEntry(manifest, name, {
        status,
        errors: result.errors || [],
        result_path: `objects/${name}/result.json`,
        last_attempt_at: result.completed_at ?? result.started_at ?? null,
      })
    }
    for (const event of events) {
      if (event.kind !== 'object_start') continue
      if (objectResults.some(r => r.name === event.id)) continue
      manifest = updateManifestEntry(manifest, event.id, { status: 'in_progress' })
    }
    await writeObjectsManifest(runDir, manifest)
  }

  for (const { name, result } of objectResults) {
    if (eventExists(events, 'object_end', name)) continue
    await appendObjectEndEvent(runDir, {
      stage: 'object_creation',
      attempt: 1,
      object_name: name,
      status: result.status || 'created',
      timestamp: result.completed_at ?? nowIso(),
    })
    // Tag synthesized event so the audit log shows it was reconciled, not
    // recorded by a live commit. We re-read events here because appendObjectEndEvent
    // is keyed on (kind, stage, attempt, id) and never stamps the reconciled flag.
    await tagReconciled(runDir, 'object_end', name)
  }
  for (const { id, result } of scenarioResults) {
    if (eventExists(events, 'scenario_end', id)) continue
    await appendScenarioEndEvent(runDir, {
      stage: 'execution',
      attempt: 1,
      scenario_id: id,
      status: result.status || 'pass',
      timestamp: result.completed_at ?? nowIso(),
    })
    await tagReconciled(runDir, 'scenario_end', id)
  }

  // Recompute task.json.stages.object_creation + scenarios[] from disk.
  const task = await readJson(join(runDir, 'task.json'), null)
  if (task) {
    const summary = manifest ? summarizeStatus(manifest) : { total: 0, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
    const completedCount = summary.created + summary.partial + summary.failed
    const pendingNames = manifest
      ? [
          ...(manifest.strategy_objects || []),
          ...(manifest.standalone_files || []),
        ].filter(e => e.status === 'pending' || e.status === 'in_progress').map(e => e.name)
      : []
    const stages = { ...task.stages }
    if (manifest) {
      stages.object_creation = {
        ...stages.object_creation,
        items_total: summary.total,
        items_completed: completedCount,
        items_pending: pendingNames,
      }
    }
    const scenarios = (task.scenarios || []).map((s) => {
      const r = scenarioResults.find(x => x.id === s.id)
      if (!r) return s
      return {
        ...s,
        status: r.result.status || s.status,
        steps_pass: r.result.steps_pass ?? s.steps_pass ?? 0,
        steps_total: r.result.steps_total ?? s.steps_total ?? 0,
      }
    })
    await writeJson(join(runDir, 'task.json'), { ...task, stages, scenarios, updated_at: nowIso() })
  }
}

// Pure helper: mutate manifest entry by name across both arrays, preserving immutability.
function updateManifestEntry(manifest, name, fields) {
  const replace = (arr) => arr.map((e) => e.name === name ? { ...e, ...fields } : e)
  return {
    ...manifest,
    strategy_objects: replace(manifest.strategy_objects || []),
    standalone_files: replace(manifest.standalone_files || []),
  }
}

// Re-write events.jsonl with reconciled:true on the most recent event matching kind+id.
async function tagReconciled(runDir, kind, id) {
  const { readFile, writeFile } = await import('node:fs/promises')
  const path = join(runDir, 'events.jsonl')
  let raw
  try { raw = await readFile(path, 'utf8') } catch { return }
  const lines = raw.split('\n').filter(l => l.trim())
  const updated = lines.map((line) => {
    let parsed
    try { parsed = JSON.parse(line) } catch { return line }
    if (parsed.kind === kind && parsed.id === id && !parsed.reconciled) {
      return JSON.stringify({ ...parsed, reconciled: true })
    }
    return line
  })
  await writeFile(path, updated.join('\n') + '\n', 'utf8')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reconciler.test.mjs`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/reconciler.mjs \
        skills/qa-browser-test/scripts/test/reconciler.test.mjs
git commit -m "feat(qa-browser-test): add reconcileFromDisk for per-unit state recovery"
```

### Task 2.2: `screenshotAuditor.mjs` — sweep stray PNGs into per-unit folders

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs`
- Test: `skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs`

`auditScreenshots(runDir, currentUnit)` is the post-spawn backstop for Layer 1 (env var) + Layer 2 (prompt). Globs root-level `*.png`, attributes them to the unit just committed, renumbers, parks orphans.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJson, readJson } from '../../../../lib/json-io.mjs'
import { auditScreenshots } from '../lib/screenshotAuditor.mjs'

function makePng(path) {
  writeFileSync(path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
}

describe('auditScreenshots', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'sa-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('moves stray <runDir>/*.png into objects/<name>/screenshots/', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'screenshot-001-login.png'))
    makePng(join(runDir, 'step_2_form.png'))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(runDir, 'screenshot-001-login.png'))).toBe(false)
    expect(existsSync(join(runDir, 'step_2_form.png'))).toBe(false)
    const moved = readdirSync(join(runDir, 'objects/A/screenshots')).sort()
    expect(moved).toHaveLength(2)
  })

  it('renumbers moved files to continue the unit sequence', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'objects/A/screenshots/001-existing.png'))
    makePng(join(runDir, 'objects/A/screenshots/002-existing.png'))
    makePng(join(runDir, 'screenshot-stray.png'))
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    const moved = readdirSync(join(runDir, 'objects/A/screenshots')).sort()
    expect(moved).toContain('003-stray.png')
  })

  it('parks unattributable strays under _orphan_screenshots/<isoTimestamp>/ when no currentUnit', async () => {
    makePng(join(runDir, 'orphan-1.png'))
    await auditScreenshots(runDir, null)
    expect(existsSync(join(runDir, 'orphan-1.png'))).toBe(false)
    const orphanRoot = join(runDir, '_orphan_screenshots')
    const orphanDirs = readdirSync(orphanRoot)
    expect(orphanDirs).toHaveLength(1)
    const inside = readdirSync(join(orphanRoot, orphanDirs[0]))
    expect(inside).toContain('orphan-1.png')
  })

  it('rewrites result.json.errors[].screenshot paths after a move', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    makePng(join(runDir, 'screenshot-error.png'))
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      status: 'failed',
      errors: [{ component: 'x', code: 'E', message: 'm', screenshot: 'screenshot-error.png', captured_at: '2026-05-04T00:00:00Z' }],
    })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    const result = await readJson(join(runDir, 'objects/A/result.json'))
    expect(result.errors[0].screenshot).toMatch(/^objects\/A\/screenshots\/\d{3}-/)
  })

  it('is a no-op when no strays exist', async () => {
    mkdirSync(join(runDir, 'objects/A/screenshots'), { recursive: true })
    await auditScreenshots(runDir, { kind: 'object', name: 'A' })
    expect(existsSync(join(runDir, '_orphan_screenshots'))).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `screenshotAuditor.mjs`**

```js
// skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs
// Post-spawn backstop for screenshot organization. Globs *.png at the run-dir
// root, attributes them to the just-committed unit (renaming with a 3-digit
// numeric prefix to continue the unit sequence), or parks them under
// _orphan_screenshots/<isoTimestamp>/ when no current unit is provided. Also
// rewrites any result.json.errors[].screenshot paths whose target moved.
import { readdir, rename, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, basename, relative } from 'node:path'
import { objectContainerDir, scenarioContainerDir, unitScreenshotsDir } from './unitContainer.mjs'

function nowSlug() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function slugFromFilename(name) {
  return name
    .replace(/^(screenshot[-_]?\d*[-_]?|step[-_]?\d*[-_]?)/i, '')
    .replace(/\.png$/i, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'capture'
}

async function nextSequence(targetDir) {
  const files = await readdir(targetDir).catch(() => [])
  const max = files.reduce((acc, f) => {
    const m = f.match(/^(\d{3})-/)
    return m ? Math.max(acc, parseInt(m[1], 10)) : acc
  }, 0)
  return max + 1
}

async function listStrayPngs(runDir) {
  const entries = await readdir(runDir, { withFileTypes: true }).catch(() => [])
  return entries.filter(e => e.isFile() && /\.png$/i.test(e.name)).map(e => e.name)
}

function unitDirFor(runDir, currentUnit) {
  if (!currentUnit) return null
  if (currentUnit.kind === 'object') return objectContainerDir(runDir, currentUnit.name)
  if (currentUnit.kind === 'scenario') return scenarioContainerDir(runDir, currentUnit.name)
  return null
}

async function rewriteErrorScreenshots(runDir, unitDir, moves) {
  if (moves.size === 0 || !unitDir) return
  const resultPath = join(unitDir, 'result.json')
  let raw
  try { raw = await readFile(resultPath, 'utf8') } catch { return }
  let parsed
  try { parsed = JSON.parse(raw) } catch { return }
  if (!Array.isArray(parsed.errors)) return
  const updated = parsed.errors.map((err) => {
    if (!err?.screenshot) return err
    const moved = moves.get(basename(err.screenshot)) || moves.get(err.screenshot)
    return moved ? { ...err, screenshot: moved } : err
  })
  await writeFile(resultPath, JSON.stringify({ ...parsed, errors: updated }, null, 2) + '\n', 'utf8')
}

export async function auditScreenshots(runDir, currentUnit) {
  const strays = await listStrayPngs(runDir)
  if (strays.length === 0) return { moved: 0, orphaned: 0 }

  const moves = new Map() // filename → new relative path (relative to runDir)

  if (currentUnit) {
    const unitDir = unitDirFor(runDir, currentUnit)
    if (!unitDir) throw new Error(`auditScreenshots: invalid currentUnit kind "${currentUnit.kind}"`)
    const screenshotsDir = unitScreenshotsDir(unitDir)
    await mkdir(screenshotsDir, { recursive: true })
    let seq = await nextSequence(screenshotsDir)
    for (const name of strays) {
      const slug = slugFromFilename(name)
      const newName = `${String(seq).padStart(3, '0')}-${slug}.png`
      seq += 1
      const dest = join(screenshotsDir, newName)
      await rename(join(runDir, name), dest)
      moves.set(name, relative(runDir, dest))
    }
    await rewriteErrorScreenshots(runDir, unitDir, moves)
    return { moved: strays.length, orphaned: 0 }
  }

  // No current unit — park under _orphan_screenshots/<timestamp>/.
  const orphanDir = join(runDir, '_orphan_screenshots', nowSlug())
  await mkdir(orphanDir, { recursive: true })
  for (const name of strays) {
    await rename(join(runDir, name), join(orphanDir, name))
  }
  return { moved: 0, orphaned: strays.length }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs \
        skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
git commit -m "feat(qa-browser-test): add screenshotAuditor for per-unit screenshot sweep"
```

---

## Phase 3 — Findings Sync Runner + Usage Aggregator Extension

### Task 3.1: Add `--json` mode to `bin/strategy-test-run sync-findings`

**Files:**
- Modify: `lib/strategy-test/runnerCli.mjs:122-129`
- Modify: `lib/strategy-test/findingsSync.mjs` (extend `syncFindings` return shape)
- Test: `lib/strategy-test/tests/findingsSync.test.mjs` (add `--json` mode test)

The existing `sync-findings` command already accepts `--json`, but its payload is `{ ok, synced, promoted, skipped }` — counts only. The reconciler needs the *list of files* that were applied so per-unit `meta.json.findings_synced_files` can be populated. Extend `syncFindings()` to return `applied_files: string[]` and `already_promoted: string[]` and pass them through `runnerCli.mjs`.

- [ ] **Step 1: Add failing test in `lib/strategy-test/tests/findingsSync.test.mjs`**

Append a new test case at the end of the file:

```js
describe('syncFindings — applied_files in --json output', () => {
  it('returns applied_files and already_promoted in the JSON payload', async () => {
    // Use the existing repo + run fixture helpers from this file (initRepoFixture, beginRun, validFinding)
    const { mkdtemp, rm } = await import('node:fs/promises')
    const repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-'))
    await initRepoFixture(repoRoot)
    const runDir = join(repoRoot, 'st-runs', 'test-run')
    await beginRun(runDir)
    // Capture two findings
    const f1 = validFinding({ captured_at: '2026-05-04T08:00:00Z' })
    const f2 = validFinding({ captured_at: '2026-05-04T08:00:01Z', proposed_destination: 'domain-skills/library/other-topic.md' })
    for (const f of [f1, f2]) {
      const r = spawnSync(process.execPath, [CLI, 'capture-finding', runDir, '--stdin', '--repo-root', repoRoot, '--json'], { input: JSON.stringify(f), encoding: 'utf8' })
      expect(r.status).toBe(0)
    }
    const r = spawnSync(process.execPath, [CLI, 'sync-findings', runDir, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    const payload = JSON.parse(r.stdout.trim())
    expect(payload.ok).toBe(true)
    expect(Array.isArray(payload.applied_files)).toBe(true)
    expect(payload.applied_files.length).toBeGreaterThan(0)
    expect(Array.isArray(payload.already_promoted)).toBe(true)
    await rm(repoRoot, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/strategy-test/tests/findingsSync.test.mjs -t "applied_files"`
Expected: FAIL — `applied_files` undefined.

- [ ] **Step 3: Extend `findingsSync.syncFindings` to surface plan paths**

Replace the return statement in `lib/strategy-test/findingsSync.mjs` `syncFindings`:

```js
  return {
    ok: true,
    synced: unsyncedAts.length,
    promoted: plan.consolidationReport.promoted,
    skipped: plan.consolidationReport.skipped,
    applied_files: (plan.writes || []).map((w) => w.path),
    already_promoted: (plan.consolidationReport.already_promoted || []).map((p) => p.path ?? p),
  }
```

(`plan.writes` already carries `{ path, content }` per the existing consolidator. If `consolidationReport.already_promoted` does not exist yet, default to `[]` — see Step 4.)

- [ ] **Step 4: Inspect `consolidator.planConsolidation` and confirm both fields exist**

Run: `grep -n "already_promoted\|writes\b" lib/strategy-test/consolidator.mjs`

If `already_promoted` is not part of the existing report shape, add it: in the consolidator, when a finding is filtered as "already in skill files", push its proposed destination path into `consolidationReport.already_promoted`. If you add this, also add a quick test in `lib/strategy-test/tests/consolidator.test.mjs` asserting the new field.

- [ ] **Step 5: Pass through in `runnerCli.mjs`**

The existing `sync-findings` branch (`runnerCli.mjs:122-129`) calls `emit({ json, stdout, stderr }, result)` and `emit` already JSON-stringifies the entire payload. Confirm by re-reading `runnerCli.mjs` `emit` — no change needed; the new `applied_files`/`already_promoted` fields ride through automatically.

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run lib/strategy-test/tests/findingsSync.test.mjs`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/strategy-test/findingsSync.mjs lib/strategy-test/tests/findingsSync.test.mjs \
        lib/strategy-test/consolidator.mjs lib/strategy-test/tests/consolidator.test.mjs
git commit -m "feat(strategy-test): surface applied_files and already_promoted in sync-findings --json"
```

### Task 3.2: `findingsSyncRunner.mjs` — orchestrator-side wrapper

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/findingsSyncRunner.mjs`
- Test: `skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs`

Thin wrapper around `bin/strategy-test-run sync-findings --json`. Keeps subprocess plumbing out of `runStage.mjs` and the atomic commit. Returns `{ syncedFiles, alreadyPromoted, ok, raw }`.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFindingsSync } from '../lib/findingsSyncRunner.mjs'

function makeFakeCli(dir, payload, exitCode = 0) {
  const cli = join(dir, 'fake-strategy-test-run')
  writeFileSync(cli, `#!/bin/sh\necho '${JSON.stringify(payload)}'\nexit ${exitCode}\n`, 'utf8')
  chmodSync(cli, 0o755)
  return cli
}

describe('findingsSyncRunner', () => {
  let tmp
  beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'fsr-')) })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('parses {ok, applied_files, already_promoted} from --json stdout', async () => {
    const cli = makeFakeCli(tmp, { ok: true, synced: 2, applied_files: ['skills/strategy-test/a.md'], already_promoted: ['skills/strategy-test/b.md'] })
    const result = await runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })
    expect(result.ok).toBe(true)
    expect(result.syncedFiles).toEqual(['skills/strategy-test/a.md'])
    expect(result.alreadyPromoted).toEqual(['skills/strategy-test/b.md'])
  })

  it('returns ok:false + syncedFiles:[] when sync-findings exits non-zero', async () => {
    const cli = makeFakeCli(tmp, { ok: false, error_code: 'CONSOLIDATION_FAILED', message: 'boom' }, 1)
    const result = await runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })
    expect(result.ok).toBe(false)
    expect(result.syncedFiles).toEqual([])
    expect(result.error).toMatchObject({ error_code: 'CONSOLIDATION_FAILED' })
  })

  it('throws when JSON output is malformed', async () => {
    const cli = join(tmp, 'malformed-cli')
    writeFileSync(cli, `#!/bin/sh\necho 'not json'\nexit 0\n`, 'utf8')
    chmodSync(cli, 0o755)
    await expect(runFindingsSync({ cli, strategyTestRunDir: '/st', repoRoot: '/repo' })).rejects.toThrow(/SYNC_FINDINGS_BAD_JSON/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `findingsSyncRunner.mjs`**

```js
// skills/qa-browser-test/scripts/lib/findingsSyncRunner.mjs
// Wrapper around `bin/strategy-test-run sync-findings --json`. Returns
// { ok, syncedFiles, alreadyPromoted, raw }. Keeps subprocess plumbing out of
// the atomic per-unit commit so that callers stay testable with simple stubs.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000

function defaultCli() {
  // Resolve the repo's bin/strategy-test-run from the qa-browser-test runtime.
  // QA_STRATEGY_TEST_REPO_ROOT lets tests pin a fake CLI path.
  const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : process.cwd()
  return resolve(repoRoot, 'bin', 'strategy-test-run')
}

export async function runFindingsSync({ cli = defaultCli(), strategyTestRunDir, repoRoot }) {
  const args = ['sync-findings', strategyTestRunDir, '--repo-root', repoRoot, '--json']
  const result = spawnSync(cli, args, { encoding: 'utf8', timeout: SYNC_FINDINGS_TIMEOUT_MS })
  if (result.signal === 'SIGTERM') {
    throw new Error(`SYNC_FINDINGS_TIMEOUT after ${SYNC_FINDINGS_TIMEOUT_MS} ms (${cli} ${args.join(' ')})`)
  }
  let payload
  try { payload = JSON.parse(result.stdout.trim()) } catch {
    throw new Error(`SYNC_FINDINGS_BAD_JSON: ${result.stdout || result.stderr}`)
  }
  if (!payload.ok) {
    return { ok: false, syncedFiles: [], alreadyPromoted: [], error: payload, raw: payload }
  }
  return {
    ok: true,
    syncedFiles: payload.applied_files || [],
    alreadyPromoted: payload.already_promoted || [],
    raw: payload,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/findingsSyncRunner.mjs \
        skills/qa-browser-test/scripts/test/findingsSyncRunner.test.mjs
git commit -m "feat(qa-browser-test): add findingsSyncRunner wrapper for sync-findings --json"
```

### Task 3.3: Extend `runUsageAggregator.mjs` to scan per-unit `usage.json` sidecars

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`

The aggregator needs a JSON-source path. It scans `objects/*/usage.json`, `scenarios/*/usage.json`, and `test-data/*.usage.json` and sums into the existing totals shape. The existing markdown-source path stays for text-output subagents (Stages 2/3/4/8/8.5). `coverage_status` becomes `partial` whenever any expected unit is missing its `usage.json`.

- [ ] **Step 1: Add failing tests at the end of `runUsageAggregator.test.mjs`**

```js
// Append to skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs
import { mkdirSync } from 'node:fs'

describe('runUsageAggregator — JSON sidecar source (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-json-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums totals from objects/*/usage.json sidecars', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    mkdirSync(join(runDir, 'objects/B'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 100, output_tokens: 50, tool_uses: 5, duration_ms: 1000 }))
    writeFileSync(join(runDir, 'objects/B/usage.json'),
      JSON.stringify({ input_tokens: 200, output_tokens: 100, tool_uses: 3, duration_ms: 2000 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(450) // 100+50+200+100
    expect(result.canonical.totals.tool_uses).toBe(8)
    expect(result.canonical.totals.duration_ms).toBe(3000)
    expect(result.canonical.captured_keys.sort()).toEqual(['object:A', 'object:B'])
  })

  it('sums totals from scenarios/*/usage.json sidecars', async () => {
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/scenario-01/usage.json'),
      JSON.stringify({ input_tokens: 30, output_tokens: 20, tool_uses: 2, duration_ms: 500 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(50)
    expect(result.canonical.captured_keys).toContain('scenario:scenario-01')
  })

  it('marks expected unit with no usage.json as missing_keys, partial coverage', async () => {
    // expected = entries from objects_to_create.json
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 100, output_tokens: 0, tool_uses: 1, duration_ms: 100 }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A', status: 'created' }, { name: 'B', status: 'created' }],
      standalone_files: [],
    }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.missing_keys).toContain('object:B')
  })

  it('combines JSON sidecar with markdown source from spawn manifests', async () => {
    // Existing markdown path (Stage 2/3/4/8) should still work.
    writeFileSync(join(runDir, 'planner_out.md'),
      `## Usage\n<usage>\ntotal_tokens: 80\ntool_uses: 4\nduration_ms: 800\n</usage>\n`)
    writeFileSync(join(runDir, 'spawn_manifest_test_plan.json'),
      JSON.stringify({ requests: [{ openclaw: { args: { output_file: join(runDir, 'planner_out.md'), label: 'planner' } } }] }))
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 10, output_tokens: 0, tool_uses: 1, duration_ms: 100 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(90) // 80 (md) + 10 (json)
    expect(result.canonical.totals.tool_uses).toBe(5)
  })

  it('also scans test-data/*.usage.json sidecars (standalone files)', async () => {
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data/data.csv.usage.json'),
      JSON.stringify({ input_tokens: 0, output_tokens: 0, tool_uses: 2, duration_ms: 200 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tool_uses).toBe(2)
    expect(result.canonical.captured_keys).toContain('standalone:data.csv')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs -t "JSON sidecar source"`
Expected: FAIL.

- [ ] **Step 3: Extend `runUsageAggregator.mjs`**

Replace the file with the version below — keep the existing markdown-source path unchanged, add a JSON-source pass, then merge:

```js
// skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs
import { readFile, readdir } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { parseAgentUsageBlock } from '../../../../lib/cost-tracker/usageParser.mjs'

const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/
const SCOPE_SUBAGENT_AGGREGATE = 'subagent_aggregate'
const SCOPE_NOT_REPORTED = 'not_reported'

function emptyTotals() {
  return { total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: SCOPE_SUBAGENT_AGGREGATE }
}

async function readJsonFile(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

async function listSpawnManifestPaths(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(f => SPAWN_MANIFEST_GLOB.test(f)).map(f => join(runDir, f))
}

async function collectMarkdownRequests(runDir) {
  const manifests = await listSpawnManifestPaths(runDir)
  const requests = []
  for (const path of manifests) {
    const manifest = await readJsonFile(path, null)
    for (const r of manifest?.requests || []) {
      const args = r?.openclaw?.args
      if (!args?.output_file || !args?.label) continue
      requests.push({ label: args.label, outputFile: args.output_file, agentName: r.openclaw?.agentName ?? null })
    }
  }
  return requests
}

async function readMarkdownUsage(req, runDir) {
  // Per-unit subagents (qa-object-creator, qa-scenario-executor, qa-standalone-file-creator)
  // now write a JSON sidecar — skip them in the markdown pass to avoid double counting.
  if (['qa-object-creator', 'qa-scenario-executor', 'qa-standalone-file-creator'].includes(req.agentName)) {
    return null
  }
  let raw
  try { raw = await readFile(req.outputFile, 'utf8') } catch { return null }
  return parseAgentUsageBlock(raw)
}

function totalsFromUsageJson(json) {
  const input = Number(json.input_tokens ?? 0)
  const output = Number(json.output_tokens ?? 0)
  const cacheRead = Number(json.cache_read_tokens ?? 0)
  const cacheCreate = Number(json.cache_creation_tokens ?? 0)
  return {
    total_tokens: input + output + cacheRead + cacheCreate,
    tool_uses: Number(json.tool_uses ?? 0),
    duration_ms: Number(json.duration_ms ?? 0),
  }
}

async function collectJsonSidecars(runDir) {
  const out = []
  for (const [containerKind, container] of [['object', 'objects'], ['scenario', 'scenarios']]) {
    const root = join(runDir, container)
    const dirs = await readdir(root).catch(() => [])
    for (const id of dirs) {
      const usage = await readJsonFile(join(root, id, 'usage.json'), null)
      if (usage) out.push({ key: `${containerKind}:${id}`, usage })
    }
  }
  const testDataDir = join(runDir, 'test-data')
  const testDataFiles = await readdir(testDataDir).catch(() => [])
  for (const name of testDataFiles) {
    if (!name.endsWith('.usage.json')) continue
    const usage = await readJsonFile(join(testDataDir, name), null)
    if (usage) out.push({ key: `standalone:${name.replace(/\.usage\.json$/, '')}`, usage })
  }
  return out
}

async function expectedUnitKeys(runDir) {
  const manifest = await readJsonFile(join(runDir, 'objects_to_create.json'), null)
  if (!manifest) return []
  const objectKeys = (manifest.strategy_objects || []).map(o => `object:${o.name}`)
  const standaloneKeys = (manifest.standalone_files || []).map(f => `standalone:${f.name}`)
  return [...objectKeys, ...standaloneKeys]
}

async function expectedScenarioKeys(runDir) {
  const task = await readJsonFile(join(runDir, 'task.json'), null)
  return (task?.scenarios || []).map(s => `scenario:${s.id}`)
}

export async function aggregateRunUsage({ runDir }) {
  const totals = emptyTotals()
  const capturedKeys = []
  const missingKeys = []

  // JSON sidecars (per-unit rework).
  const sidecars = await collectJsonSidecars(runDir)
  for (const { key, usage } of sidecars) {
    const t = totalsFromUsageJson(usage)
    totals.total_tokens += t.total_tokens
    totals.tool_uses += t.tool_uses
    totals.duration_ms += t.duration_ms
    capturedKeys.push(key)
  }
  const seen = new Set(capturedKeys)
  for (const key of [...await expectedUnitKeys(runDir), ...await expectedScenarioKeys(runDir)]) {
    if (!seen.has(key)) missingKeys.push(key)
  }

  // Markdown source for non-per-unit subagents.
  const requests = await collectMarkdownRequests(runDir)
  for (const req of requests) {
    const tokens = await readMarkdownUsage(req, runDir)
    if (!tokens) {
      // Track text-output agents as missing only if they are non-per-unit.
      if (!['qa-object-creator', 'qa-scenario-executor', 'qa-standalone-file-creator'].includes(req.agentName)) {
        missingKeys.push(req.label)
      }
      continue
    }
    capturedKeys.push(req.label)
    totals.total_tokens += Number(tokens.total_tokens ?? 0)
    totals.tool_uses += Number(tokens.tool_uses ?? 0)
    totals.duration_ms += Number(tokens.duration_ms ?? 0)
  }

  let coverage_status
  if (capturedKeys.length === 0) coverage_status = SCOPE_NOT_REPORTED
  else if (missingKeys.length === 0) coverage_status = 'complete'
  else coverage_status = 'partial'

  return {
    canonical: {
      requested: true,
      captured_keys: capturedKeys.sort(),
      missing_keys: missingKeys.sort(),
      coverage_status,
      breakdown_status: capturedKeys.length === 0 ? SCOPE_NOT_REPORTED : 'total_only',
      totals,
      source: SCOPE_SUBAGENT_AGGREGATE,
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`
Expected: PASS (existing tests still pass + 5 new).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs \
        skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs
git commit -m "feat(qa-browser-test): aggregate per-unit usage.json sidecars in run usage"
```

### Task 3.4: Extend `findingsTracker.mjs` with per-unit `findings_before` cache

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/findingsTracker.mjs`
- Modify: `skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`

A kill+resume between dispatch and commit must not lose the dispatch-time findings count. Cache it per unit at `objects/<name>/.findings_before` (or `scenarios/<id>/.findings_before`). The reconciler treats a missing cache file as 0 (worst case — extra findings over-count, never under-count).

- [ ] **Step 1: Add failing tests in `findingsTracker.test.mjs`**

Append:

```js
import { mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  writeFindingsBeforeCache, readFindingsBeforeCache,
} from '../lib/findingsTracker.mjs'

describe('findings_before cache (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ft-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writeFindingsBeforeCache stores integer at <unitDir>/.findings_before', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFindingsBeforeCache(join(runDir, 'objects/A'), 7)
    expect(existsSync(join(runDir, 'objects/A/.findings_before'))).toBe(true)
  })

  it('readFindingsBeforeCache returns the stored integer', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFindingsBeforeCache(join(runDir, 'objects/A'), 7)
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(7)
  })

  it('readFindingsBeforeCache returns 0 when the file is missing', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(0)
  })

  it('readFindingsBeforeCache returns 0 when the file content is malformed', async () => {
    const { writeFile } = await import('node:fs/promises')
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeFile(join(runDir, 'objects/A/.findings_before'), 'not-a-number', 'utf8')
    expect(await readFindingsBeforeCache(join(runDir, 'objects/A'))).toBe(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`
Expected: FAIL — the new exports do not exist.

- [ ] **Step 3: Append the two helpers to `findingsTracker.mjs`**

```js
// Per-unit rework (2026-05): cache the dispatch-time findings count next to the
// per-unit container so a kill+resume between dispatch and commit can still
// compute a correct delta.
import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const CACHE_FILE = '.findings_before'

export async function writeFindingsBeforeCache(unitDir, count) {
  await writeFile(join(unitDir, CACHE_FILE), String(count), 'utf8')
}

export async function readFindingsBeforeCache(unitDir) {
  let raw
  try { raw = await readFile(join(unitDir, CACHE_FILE), 'utf8') } catch { return 0 }
  const n = Number(raw.trim())
  return Number.isFinite(n) && n >= 0 ? n : 0
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/findingsTracker.mjs \
        skills/qa-browser-test/scripts/test/findingsTracker.test.mjs
git commit -m "feat(qa-browser-test): cache per-unit findings_before for kill-resume"
```

---

## Phase 4 — The Atomic Per-Unit Commit

This phase wires Phases 1–3 inside `runStage.mjs`. After this phase, the orchestrator calls just two CLI subcommands per unit (`mark-object-dispatched`, `write-object-meta`) and the entire fan-out (events, findings sync, usage, reconcile, audit) happens inside `write-object-meta`.

### Task 4.1: Add `mark-object-dispatched` and `mark-scenario-dispatched` CLI subcommands

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1216-1326` (the subcommand dispatch block in `main()`).
- Test: `skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs`

Both subcommands append `object_start`/`scenario_start` and a `spawn` event, plus they snapshot `findings_before` to the unit container. Idempotent.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args) {
  return spawnSync(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: 10000,
    env: { ...process.env, RUN_ID: 'R' },
  })
}

function seedRun(runDir, { strategyTestRunDir = null } = {}) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress' }, execution: { status: 'pending' } },
    scenarios: [{ id: 'scenario-01', title: 'one', status: 'pending', steps_pass: 0 }],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: strategyTestRunDir, started_at: '2026-05-04T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', status: 'pending' }],
    standalone_files: [],
  }))
}

describe('runStage mark-object-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'mod-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends object_start and spawn events, exits 0', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_start' && e.id === 'QA-Foo')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn' && e.subagent === 'qa-object-creator')).toBeDefined()
  })

  it('writes objects/QA-Foo/.findings_before snapshot from strategy-test run-dir count', () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'),
      JSON.stringify({ captured_at: '1' }) + '\n' + JSON.stringify({ captured_at: '2' }) + '\n')
    seedRun(runDir, { strategyTestRunDir: stRunDir })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    expect(r.status).toBe(0)
    expect(readFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), 'utf8').trim()).toBe('2')
    rmSync(stRunDir, { recursive: true, force: true })
  })

  it('is idempotent: a second call adds no new events', () => {
    seedRun(runDir)
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter(e => e.kind === 'object_start').length).toBe(1)
    expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
  })

  it('rejects unsafe object names with exit 2', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, '../escape', '--subagent', 'qa-object-creator', '--manifest-path', '/m'])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/path separators|\.\./i)
  })
})

describe('runStage mark-scenario-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'msd-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends scenario_start and spawn events idempotently', () => {
    seedRun(runDir)
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start' && e.id === 'scenario-01')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn')).toBeDefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs`
Expected: FAIL — subcommand unknown.

- [ ] **Step 3: Add the subcommand handlers in `runStage.mjs`**

In `parseArgs`, add positional handling for the two new subcommands and the `--subagent`/`--manifest-path` flags. Insert near the existing `'write-object-meta'` block (line ~72):

```js
  if ((stage === 'mark-object-dispatched' || stage === 'mark-scenario-dispatched') && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.unitId = rest[0]
    startIdx = 1
  }
```

Then in the flag-parsing loop, add:

```js
    else if (rest[i] === '--subagent') { opts.subagent = rest[++i] }
    else if (rest[i] === '--manifest-path') { opts.manifestPath = rest[++i] }
    else if (rest[i] === '--attempt') { opts.attempt = Number(rest[++i]) || 1 }
```

In `main()`, add a handler block immediately before the existing `'write-object-meta'` block (~line 1280):

```js
  if (opts.stage === 'mark-object-dispatched' || opts.stage === 'mark-scenario-dispatched') {
    if (!opts.runDir || !opts.unitId) {
      console.error(`Usage: runStage.mjs ${opts.stage} <runDir> <unitId> --subagent <name> --manifest-path <path> [--attempt N]`)
      process.exit(1)
    }
    try {
      assertSafeId(opts.unitId, opts.stage === 'mark-object-dispatched' ? 'objectName' : 'scenarioId')
    } catch (err) {
      console.error(err.message)
      process.exit(2)
    }
    const { markUnitDispatched } = await import('./runStageMarkDispatched.mjs')
    await markUnitDispatched({
      runDir: opts.runDir,
      kind: opts.stage === 'mark-object-dispatched' ? 'object' : 'scenario',
      unitId: opts.unitId,
      subagent: opts.subagent ?? '',
      manifestPath: opts.manifestPath ?? '',
      attempt: opts.attempt ?? 1,
    })
    return
  }
```

- [ ] **Step 4: Create `runStageMarkDispatched.mjs` (small focused module)**

```js
// skills/qa-browser-test/scripts/lib/runStageMarkDispatched.mjs
// CLI helper: mark a unit (object or scenario) as dispatched. Snapshots
// findings_before, appends spawn + object_start/scenario_start events.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../lib/json-io.mjs'
import { appendObjectStartEvent, appendScenarioStartEvent, appendSpawnEvent } from './eventsLogger.mjs'
import { countFindings, writeFindingsBeforeCache } from './findingsTracker.mjs'
import { objectContainerDir, scenarioContainerDir } from './unitContainer.mjs'

export async function markUnitDispatched({ runDir, kind, unitId, subagent, manifestPath, attempt }) {
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })

  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  if (stRunDir) {
    const before = await countFindings(stRunDir)
    await writeFindingsBeforeCache(containerDir, before)
  }

  const stage = kind === 'object' ? 'object_creation' : 'execution'
  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectStartEvent(runDir, { stage, attempt, object_name: unitId, timestamp: ts })
  } else {
    await appendScenarioStartEvent(runDir, { stage, attempt, scenario_id: unitId, timestamp: ts })
  }
  await appendSpawnEvent(runDir, { stage, attempt, subagent, manifest_path: manifestPath, timestamp: ts })
}
```

- [ ] **Step 5: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/lib/runStageMarkDispatched.mjs \
        skills/qa-browser-test/scripts/test/runStageMarkDispatched.test.mjs
git commit -m "feat(qa-browser-test): add mark-object-dispatched and mark-scenario-dispatched CLIs"
```

### Task 4.2: Add `reconcile` CLI subcommand

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (add subcommand dispatch).
- Test: `skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs`

Wraps `reconcileFromDisk(runDir)` from Phase 2.

- [ ] **Step 1: Replace the it.todo block with real tests**

```js
// skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args) {
  return spawnSync(process.execPath, [RUNSTAGE, ...args], { encoding: 'utf8', timeout: 10000 })
}

function seedRun(runDir) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress', items_total: 1, items_completed: 0, items_pending: ['QA-Foo'] } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', status: 'pending' }],
    standalone_files: [],
  }))
}

describe('runStage reconcile CLI', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rec-cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('runs reconcileFromDisk, exits 0, prints summary line', () => {
    seedRun(runDir)
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/reconciled/i)
  })

  it('synthesizes missing object_end events from disk', () => {
    seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const end = events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')
    expect(end).toBeDefined()
    expect(end.reconciled).toBe(true)
  })

  it('detects pre-2026-05 layout (object_result_*.json at root) and exits 2', () => {
    seedRun(runDir)
    writeFileSync(join(runDir, 'object_result_QA-Foo.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/LEGACY_LAYOUT/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs`
Expected: FAIL — subcommand unknown.

- [ ] **Step 3: Add `reconcile` handler in `runStage.mjs main()`**

Insert before the `mark-*-dispatched` block:

```js
  if (opts.stage === 'reconcile') {
    if (!opts.runDir) {
      console.error('Usage: runStage.mjs reconcile <runDir>')
      process.exit(1)
    }
    const { reconcileFromDisk } = await import('./reconciler.mjs')
    try {
      await reconcileFromDisk(opts.runDir)
    } catch (err) {
      if (/^LEGACY_LAYOUT/.test(err.message)) {
        console.error(err.message)
        process.exit(2)
      }
      throw err
    }
    console.log(`[reconcile] reconciled ${opts.runDir}`)
    return
  }
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs
git commit -m "feat(qa-browser-test): add reconcile CLI subcommand"
```

### Task 4.3: Rewrite `writeObjectMeta` and `writeScenarioMeta` as the atomic commit

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:1280-1326` (write-object-meta dispatch), `1469-1503` (writeScenarioMeta + writeObjectMeta exports).
- Modify: `skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs` (existing — needs rewrite).
- Modify: `skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs` (existing — drop --findings-count assertions).
- Modify: `skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs` (existing — adjust paths).

Per spec §4 atomic commit: read inputs → validate → mirror errors[] → write meta.json → append object_end → findings sync → usage update → reconcile → audit screenshots → fsync. Drops `--findings-count` flag (computed from cache + countFindings). Drops `--object-result-path` (deterministic — `objects/<name>/result.json`).

- [ ] **Step 1: Replace `runStageWriteObjectMeta.test.mjs` with the new contract**

```js
// skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function makeFakeSyncFindings(dir, payload = { ok: true, applied_files: [], already_promoted: [] }) {
  const p = join(dir, 'fake-bin', 'strategy-test-run')
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, `#!/bin/sh\necho '${JSON.stringify(payload)}'\nexit 0\n`)
  require('node:fs').chmodSync(p, 0o755)
  return p
}

function run(args, env = {}) {
  return spawnSync(process.execPath, [RUNSTAGE, 'write-object-meta', ...args], {
    encoding: 'utf8', timeout: 10000, env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

function seed(runDir) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress', items_total: 1, items_completed: 0, items_pending: ['QA-Foo'] } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  mkdirSync(join(runDir, 'st'), { recursive: true })
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', status: 'in_progress' }],
    standalone_files: [],
  }))
  // The subagent has already written its result + usage sidecar.
  mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
  writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
    JSON.stringify({ object_name: 'QA-Foo', status: 'created', completed_at: '2026-05-04T00:01:00Z' }))
  writeFileSync(join(runDir, 'objects/QA-Foo/usage.json'),
    JSON.stringify({ input_tokens: 100, output_tokens: 50, tool_uses: 5, duration_ms: 1000 }))
}

describe('runStage write-object-meta (atomic commit)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wom-ac-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes meta.json into the unit container, not at run-dir root', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'objects/QA-Foo/meta.json'))).toBe(true)
    expect(existsSync(join(runDir, 'object_meta_QA-Foo.json'))).toBe(false)
  })

  it('mirrors errors[] from result.json into objects_to_create.json[]', () => {
    seed(runDir)
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({
      object_name: 'QA-Foo', status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'fail', screenshot: 'objects/QA-Foo/screenshots/047.png', captured_at: '2026-05-04T00:00:30Z' }],
    }))
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    const foo = manifest.strategy_objects[0]
    expect(foo.status).toBe('partial')
    expect(foo.errors).toHaveLength(1)
    expect(foo.errors[0].screenshot).toBe('objects/QA-Foo/screenshots/047.png')
  })

  it('appends object_end event with status from result.json', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')?.status).toBe('created')
  })

  it('updates run_usage.json totals from the unit usage.json', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.canonical.totals.total_tokens).toBe(150)
  })

  it('reconciles task.json items_completed from disk after commit', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    expect(task.stages.object_creation.items_pending).toEqual([])
  })

  it('records findings_synced_files into meta.json from sync-findings output', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir, { ok: true, applied_files: ['skills/strategy-test/domain-skills/library/foo.md'], already_promoted: [] })
    // Simulate the dispatch-time cache so the runner believes there are new findings to sync.
    writeFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), '0')
    writeFileSync(join(runDir, 'st/findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    expect(meta.findings_synced_files).toEqual(['skills/strategy-test/domain-skills/library/foo.md'])
  })

  it('audits stray screenshots into objects/<name>/screenshots/', () => {
    seed(runDir)
    writeFileSync(join(runDir, 'screenshot-stray.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(existsSync(join(runDir, 'screenshot-stray.png'))).toBe(false)
    const moved = require('node:fs').readdirSync(join(runDir, 'objects/QA-Foo/screenshots'))
    expect(moved.length).toBe(1)
  })

  it('is idempotent: a second invocation leaves disk unchanged', () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const events1 = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    const meta1 = readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8')
    run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(readFileSync(join(runDir, 'events.jsonl'), 'utf8')).toBe(events1)
    expect(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8')).toBe(meta1)
  })

  it('returns RESULT_INVALID exit code when result.json is missing required fields', () => {
    seed(runDir)
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({ object_name: 'QA-Foo' })) // no status
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'QA-Foo', '--agent-name', 'qa-object-creator'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(3)
    expect(r.stderr).toMatch(/RESULT_INVALID/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`
Expected: FAIL — old behaviour (root-level `object_meta_*.json`).

- [ ] **Step 3: Implement the atomic commit in a new module**

Create `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`:

```js
// skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs
// The atomic per-unit commit. Single entry point that fans out into:
// (1) read+validate result.json, (2) mirror errors[] into objects_to_create.json,
// (3) write meta.json, (4) append object_end / scenario_end event,
// (5) findings sync, (6) usage aggregator refresh, (7) reconcile, (8) screenshot audit.
// Idempotent — the same commit can be re-run safely (events dedupe, mirror is overwrite-safe).
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'
import {
  appendObjectEndEvent, appendScenarioEndEvent,
} from './eventsLogger.mjs'
import { objectContainerDir, scenarioContainerDir, unitMetaPath, unitResultPath } from './unitContainer.mjs'
import { readObjectsManifest, writeObjectsManifest, isValidStatus } from './objectsManifest.mjs'
import { reconcileFromDisk } from './reconciler.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { aggregateRunUsage } from './runUsageAggregator.mjs'
import { runFindingsSync } from './findingsSyncRunner.mjs'
import { countFindings, readFindingsBeforeCache } from './findingsTracker.mjs'

export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt = 1 }) {
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })

  // Step 1+2: read + validate result.json
  const result = await readJson(unitResultPath(containerDir), null)
  if (!result || (kind === 'object' ? !isValidStatus(result.status) : !result.status)) {
    const err = new Error(`RESULT_INVALID: ${unitResultPath(containerDir)} missing required status`)
    err.code = 'RESULT_INVALID'
    throw err
  }

  // Step 3: mirror errors[] → objects_to_create.json (object kind only)
  if (kind === 'object') {
    let manifest = await readObjectsManifest(runDir)
    if (manifest) {
      manifest = updateManifestEntry(manifest, unitId, {
        status: result.status,
        errors: result.errors || [],
        result_path: `objects/${unitId}/result.json`,
        last_attempt_at: result.completed_at ?? nowIso(),
        attempts: attempt,
      })
      await writeObjectsManifest(runDir, manifest)
    }
  }

  // Step 5+6: findings sync (idempotent — reuses dispatch-time cache)
  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  let findingsBefore = 0
  let findingsAfter = 0
  let findingsSynced = []
  if (stRunDir) {
    findingsBefore = await readFindingsBeforeCache(containerDir)
    findingsAfter = await countFindings(stRunDir)
    if (findingsAfter > findingsBefore) {
      const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
        ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
        : process.cwd()
      const sync = await runFindingsSync({ strategyTestRunDir: stRunDir, repoRoot })
      findingsSynced = sync.syncedFiles
    }
  }

  // Step 4: write meta.json (atomic via tmp + rename — writeJson does dir mkdir + UTF8 write)
  const meta = {
    [kind === 'object' ? 'object_name' : 'scenario_id']: unitId,
    agent_name: agentName ?? (kind === 'object' ? 'qa-object-creator' : 'qa-scenario-executor'),
    agent_runtime: agentRuntime ?? 'claude',
    fallback_used: fallbackUsed,
    attempt,
    started_at: result.started_at ?? null,
    completed_at: result.completed_at ?? null,
    findings_before: findingsBefore,
    findings_after: findingsAfter,
    findings_captured: Math.max(0, findingsAfter - findingsBefore),
    findings_synced_files: findingsSynced,
    nothing_durable: result.nothing_durable ?? false,
    result_path: kind === 'object' ? `objects/${unitId}/result.json` : `scenarios/${unitId}/result.json`,
    usage_path: kind === 'object' ? `objects/${unitId}/usage.json` : `scenarios/${unitId}/usage.json`,
    written_at: nowIso(),
  }
  await writeJson(unitMetaPath(containerDir), meta)

  // Step 4b: append object_end / scenario_end event
  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectEndEvent(runDir, { stage: 'object_creation', attempt, object_name: unitId, status: result.status, timestamp: ts })
  } else {
    await appendScenarioEndEvent(runDir, { stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp: ts })
  }

  // Step 7: reconcile task.json from disk (idempotent)
  await reconcileFromDisk(runDir)

  // Step 9: audit stray screenshots into the unit container
  await auditScreenshots(runDir, { kind, name: unitId })

  // Step 8: refresh run_usage.json
  const usage = await aggregateRunUsage({ runDir })
  await writeJson(join(runDir, 'run_usage.json'), usage)

  return { meta, findingsSynced }
}

// Pure helper — keep in lockstep with reconciler.updateManifestEntry.
function updateManifestEntry(manifest, name, fields) {
  const replace = (arr) => arr.map((e) => e.name === name ? { ...e, ...fields } : e)
  return {
    ...manifest,
    strategy_objects: replace(manifest.strategy_objects || []),
    standalone_files: replace(manifest.standalone_files || []),
  }
}
```

- [ ] **Step 4: Replace the `write-object-meta` and `write-meta` blocks in `runStage.mjs main()`**

Replace the existing two blocks with:

```js
  if (opts.stage === 'write-object-meta' || opts.stage === 'write-meta') {
    const idArg = opts.stage === 'write-object-meta' ? opts.objectName : opts.scenarioId
    const usageMsg = opts.stage === 'write-object-meta'
      ? 'Usage: runStage.mjs write-object-meta <runDir> <objectName> [--agent-name X] [--agent-runtime claude] [--fallback-used true|false] [--attempt N]'
      : 'Usage: runStage.mjs write-meta <runDir> <scenarioId> [--agent-name X] [--agent-runtime claude] [--fallback-used true|false] [--attempt N]'
    if (!opts.runDir || !idArg) { console.error(usageMsg); process.exit(1) }
    try {
      assertSafeId(idArg, opts.stage === 'write-object-meta' ? 'objectName' : 'scenarioId')
    } catch (err) { console.error(err.message); process.exit(2) }
    const { commitUnit } = await import('./atomicUnitCommit.mjs')
    try {
      await commitUnit({
        runDir: opts.runDir,
        kind: opts.stage === 'write-object-meta' ? 'object' : 'scenario',
        unitId: idArg,
        agentName: opts.agentName,
        agentRuntime: opts.agentRuntime,
        fallbackUsed: opts.fallbackUsed ?? false,
        attempt: opts.attempt ?? 1,
      })
    } catch (err) {
      if (err.code === 'RESULT_INVALID') { console.error(err.message); process.exit(3) }
      throw err
    }
    console.log(`[meta] committed ${idArg} (${opts.stage === 'write-object-meta' ? 'object' : 'scenario'})`)
    return
  }
```

Delete the old `writeScenarioMeta`, `writeObjectMeta`, and `verifyScenarioMeta` exports at the bottom of `runStage.mjs` — they are superseded by `commitUnit`. Remove the import sites (search for `writeObjectMeta`/`writeScenarioMeta`/`verifyScenarioMeta` in `runStage.mjs` itself; e.g. the `verifyScenarioMeta` call in `runExecution` becomes obsolete because reconciler picks up degraded status from `result.json`).

- [ ] **Step 5: Run the new test**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`
Expected: PASS (9 tests).

- [ ] **Step 6: Update / un-skip related existing tests**

- `runStageWriteMetaFindings.test.mjs` — drop assertions about `--findings-count` flag; rewrite to provide a real `result.json` + `usage.json` shaped per the new contract; assert `meta.json` lands inside the unit container.
- `runStageScenarioMeta.test.mjs` — same pattern but for scenarios.
- Re-enable any `it.skip` test from Phase 1 Step 6 whose underlying behaviour is now correct.

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall, with significantly fewer skips.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs \
        skills/qa-browser-test/scripts/test/
git commit -m "feat(qa-browser-test): atomic per-unit commit in write-object-meta/write-meta"
```

### Task 4.4: Reconcile-on-entry for every CLI invocation

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs main()` — call `reconcileFromDisk` at the top.

The spec invariant is "every read of task.json is preceded by reconcile". `commitUnit` already reconciles after writing; this task ensures `--status`, `--resume` (handled in Phase 7 / Phase 6 respectively), and stage-handler entry all reconcile *before* reading.

- [ ] **Step 1: Add a failing integration test**

Append to `runStageReconcileCli.test.mjs`:

```js
describe('reconcile-on-entry (every CLI invocation)', () => {
  it('runs reconcileFromDisk implicitly before stage handlers when objects/<name>/result.json is on disk', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rce-'))
    seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    // Simulate calling a noop stage that should reconcile first.
    const r = run(['object_creation', runDir])
    // Should not blow up — and after the call task.json should reflect the disk state.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    rmSync(runDir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs -t "reconcile-on-entry"`
Expected: FAIL — `items_completed` still 0.

- [ ] **Step 3: Add reconcile call in `runStage.mjs main()`**

Right after `loadState(...)` and before the `--reconcile-progress` block, add:

```js
  // Disk is the source of truth (per-unit rework invariant 2). Reconcile
  // before any stage handler reads task.json so handlers never see stale state.
  // Skip for the dedicated reconcile subcommand (which already runs it) and
  // for init (run dir does not yet exist).
  if (opts.stage !== 'init' && opts.stage !== 'reconcile') {
    try {
      const { reconcileFromDisk } = await import('./reconciler.mjs')
      await reconcileFromDisk(opts.runDir)
      // Re-load state after reconcile so the handler sees the reconciled task.
      state = await loadState(opts.runDir, {
        runId: process.env.RUN_ID || 'unknown',
        qaPlanPath: opts.qaPlan || process.env.QA_PLAN || '',
        envs: envsFromEnv,
        flags: state.task.flags,
      })
    } catch (err) {
      if (/^LEGACY_LAYOUT/.test(err.message)) {
        console.error(err.message)
        process.exit(2)
      }
      throw err
    }
  }
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Run the full suite to catch regressions**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageReconcileCli.test.mjs
git commit -m "feat(qa-browser-test): reconcile from disk on every runStage CLI entry"
```

---

## Phase 5 — Builders + Subagent Agent.md Updates

### Task 5.1: Update `objectCreatorBuilder.mjs` — output path, screenshot block, usage sidecar block

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`

Output path moves to `objects/<name>/result.json`. Drops `USAGE_REPORTING_INSTRUCTION` (markdown block) and adds two new prompt sections: Screenshot Location (env-var-driven path) and Usage Sidecar (JSON file). The manifest entry gains an `env` block listing `QA_BROWSER_SCREENSHOT_DIR`, `QA_BROWSER_USAGE_PATH`, `QA_BROWSER_UNIT_ID`. The failure example uses the new `errors[]` shape with `screenshot` field.

- [ ] **Step 1: Add failing tests in `objectCreatorBuilder.test.mjs`**

Replace the existing assertions with the new contract:

```js
import { describe, it, expect } from 'vitest'
import { buildObjectCreatorPrompt, buildObjectCreatorRequest } from '../lib/objectCreatorBuilder.mjs'

const obj = {
  name: 'QA-Foo-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared/Foo/',
  creation_steps: 'Step 1...\nStep 2...',
  when_to_use: 'Used by scenario-01.',
  env_info: { url: 'https://x', user: 'admin' },
}

describe('buildObjectCreatorRequest (per-unit rework)', () => {
  it('writes result.json into the unit container, not at run-dir root', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.args.output_file).toBe('/runs/R/objects/QA-Foo-Dashboard/result.json')
  })

  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID', () => {
    const req = buildObjectCreatorRequest(obj, '/runs/R', 0, { strategyTestRunDir: '/st' })
    expect(req.openclaw.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/runs/R/objects/QA-Foo-Dashboard/screenshots',
      QA_BROWSER_USAGE_PATH: '/runs/R/objects/QA-Foo-Dashboard/usage.json',
      QA_BROWSER_UNIT_ID: 'QA-Foo-Dashboard',
    })
  })

  it('prompt includes the Screenshot Location block', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
    expect(prompt).toMatch(/3-digit prefix/)
  })

  it('prompt includes the Usage Sidecar block referencing $QA_BROWSER_USAGE_PATH', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Usage Sidecar/)
    expect(prompt).toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(prompt).toMatch(/input_tokens/)
  })

  it('prompt does NOT include the markdown ## Usage block instruction', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).not.toMatch(/Usage reporting \(REQUIRED\)/)
  })

  it('prompt failure example uses status:partial/failed and errors[] with screenshot field', () => {
    const prompt = buildObjectCreatorPrompt(obj, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"status": "partial"/)
    expect(prompt).toMatch(/"errors":/)
    expect(prompt).toMatch(/"screenshot":/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Replace `objectCreatorBuilder.mjs` with the new contract**

```js
// Pure: build the prompt and openclaw manifest for the qa-object-creator subagent.
//
// Stage 5 calls buildObjectCreatorRequest once per object entry in
// objects_to_create.json. The orchestrator dispatches them sequentially. The
// per-unit rework moved every output (result.json, usage.json, screenshots/)
// inside `objects/<name>/`, pinned via env vars set on the subagent process.
import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { objectContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from './unitContainer.mjs'

function screenshotBlock() {
  return `## Screenshot Location

All screenshots MUST be written under \`$QA_BROWSER_SCREENSHOT_DIR\` with a 3-digit prefix and a kebab-case slug:

\`\`\`
$QA_BROWSER_SCREENSHOT_DIR/001-login.png
$QA_BROWSER_SCREENSHOT_DIR/002-add-data.png
\`\`\`

Pass the full absolute path to every \`playwright-cli screenshot --filename=...\` call. Strays at the run-dir root will be swept into your unit's screenshots folder by the orchestrator's audit, but do NOT rely on the audit — write to \`$QA_BROWSER_SCREENSHOT_DIR\` directly.`
}

function usageSidecarBlock() {
  return `## Usage Sidecar

As your **final filesystem action**, write \`$QA_BROWSER_USAGE_PATH\` with the JSON shape:

\`\`\`json
{
  "agent": "qa-object-creator",
  "object_name": "$QA_BROWSER_UNIT_ID",
  "input_tokens": <int>,
  "output_tokens": <int>,
  "cache_read_tokens": <int>,
  "cache_creation_tokens": <int>,
  "tool_uses": <int>,
  "duration_ms": <int>,
  "model": "<model id>"
}
\`\`\`

Use 0 for any field you cannot determine. Do NOT append a \`## Usage\` markdown block — the run usage aggregator reads the sidecar.`
}

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, obj.name)
  const outputFile = unitResultPath(containerDir)
  const objectsToCreatePath = join(runDir, 'objects_to_create.json')
  const envJson = JSON.stringify(obj.env_info || {}, null, 2)

  return `You are a test object creator. Create the object described below in the target application and write the result to the specified output file.

${preamble}

## Object to Create

**Name:** ${obj.name}
**Type:** ${obj.object_type}
**Target Location:** ${obj.target_location}

## Creation Steps

${obj.creation_steps}

## Purpose

${obj.when_to_use || 'Required for test execution.'}

## Environment

\`\`\`json
${envJson}
\`\`\`

## Bookkeeping target

- Objects manifest: ${objectsToCreatePath}
- Output file (write your result here): ${outputFile}

${screenshotBlock()}

${usageSidecarBlock()}

## Result format

On success, write JSON like:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "created",
  "location": "<actual location or ID>",
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

On partial success (e.g., container created but components failed), write:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "partial",
  "errors": [
    {
      "component": "<which component>",
      "code": "<error code or empty>",
      "message": "<short reason>",
      "screenshot": "objects/${obj.name}/screenshots/NNN-<slug>.png",
      "captured_at": "<ISO-8601>"
    }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

On failure, use \`"status": "failed"\` with the same \`errors[]\` shape.
`
}

export function buildObjectCreatorRequest(obj, runDir, index, opts = {}) {
  const prompt = buildObjectCreatorPrompt(obj, runDir, opts)
  const containerDir = objectContainerDir(runDir, obj.name)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: unitResultPath(containerDir),
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: obj.name,
      },
    },
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs \
        skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): per-unit container output + screenshot/usage env vars in objectCreatorBuilder"
```

### Task 5.2: Update `scenarioRunner.mjs` to mirror the same contract

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:152-263`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`

Output path becomes `scenarios/<id>/result.json`; screenshots block + usage sidecar block; manifest entry gains the same `env` triple.

- [ ] **Step 1: Add failing tests in `scenarioRunner.test.mjs`**

Append:

```js
import { buildScenarioPrompt, buildScenarioManifest } from '../lib/scenarioRunner.mjs'

const sc = { id: 'scenario-01', title: 'login flow', priority: 'P1', steps: [{ action: 'Open URL', expected_result: 'home page' }] }

describe('buildScenarioManifest (per-unit rework)', () => {
  it('writes result.json into scenarios/<id>/', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt')
    expect(m.requests[0].openclaw.args.output_file).toBe('/runs/R/scenarios/scenario-01/result.json')
  })
  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt')
    expect(m.requests[0].openclaw.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/runs/R/scenarios/scenario-01/screenshots',
      QA_BROWSER_USAGE_PATH: '/runs/R/scenarios/scenario-01/usage.json',
      QA_BROWSER_UNIT_ID: 'scenario-01',
    })
  })
})

describe('buildScenarioPrompt (per-unit rework)', () => {
  it('includes Screenshot Location and Usage Sidecar blocks', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).toMatch(/## Usage Sidecar/)
    expect(prompt).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
  })
  it('result example uses errors[] shape with screenshot field', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"errors":/)
    expect(prompt).toMatch(/"screenshot":/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `scenarioRunner.mjs`**

In `buildScenarioPrompt`, append the same screenshot + usage sidecar blocks (re-use the helper functions from `objectCreatorBuilder.mjs` if convenient — extract them into `unitContainer.mjs` or a new `unitPromptBlocks.mjs` module if both files end up duplicating). The result-output JSON example gains an `errors[]` block:

```js
// Replace the trailing "Output a JSON summary" example with:
\`\`\`json
{
  "scenario_id": "${scenario.id}",
  "status": "pass|fail|blocked",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know",
  "observations": ["observation 1"],
  "errors": [
    {
      "component": "step-3",
      "code": "",
      "message": "Selector ... not found",
      "screenshot": "scenarios/${scenario.id}/screenshots/047-step3-fail.png",
      "captured_at": "<ISO-8601>"
    }
  ]
}
\`\`\`
```

Replace `buildScenarioManifest`:

```js
export function buildScenarioManifest(runDir, scenario, prompt) {
  const containerDir = scenarioContainerDir(runDir, scenario.id)
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: unitResultPath(containerDir),
            output_format: 'json',
          },
          env: {
            QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
            QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
            QA_BROWSER_UNIT_ID: scenario.id,
          },
        },
      },
    ],
  }
}
```

Add the imports at the top:

```js
import { scenarioContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from './unitContainer.mjs'
```

(If you want to share the screenshot+usage prompt blocks between object and scenario builders, extract them to `scripts/lib/unitPromptBlocks.mjs` exporting `screenshotBlock()` and `usageSidecarBlock(agentName)` — DRY pays off here.)

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`
Expected: PASS (4 new + existing).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs \
        skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs \
        skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs # if extracted
git commit -m "feat(qa-browser-test): per-unit container output for scenarioRunner"
```

### Task 5.3: Update `standaloneFileCreatorBuilder.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`

Standalone files stay at top-level `test-data/` (the file IS the deliverable), but the result sidecar moves from `standalone_result_<name>.json` at root to `test-data/<name>.result.json`, and gains a `test-data/<name>.usage.json` sidecar.

- [ ] **Step 1: Add failing tests**

```js
describe('buildStandaloneFileCreatorRequest (per-unit rework)', () => {
  it('writes the file content to test-data/<target_path>', () => {
    const req = buildStandaloneFileCreatorRequest(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', 0, { strategyTestRunDir: '/st' },
    )
    expect(req.openclaw.args.output_file).toBe('/runs/R/test-data/data.csv')
  })
  it('emits env with QA_BROWSER_USAGE_PATH = test-data/<name>.usage.json', () => {
    const req = buildStandaloneFileCreatorRequest(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', 0, { strategyTestRunDir: '/st' },
    )
    expect(req.openclaw.env.QA_BROWSER_USAGE_PATH).toBe('/runs/R/test-data/data.csv.usage.json')
    expect(req.openclaw.env.QA_BROWSER_UNIT_ID).toBe('data.csv')
  })
  it('prompt instructs subagent to write a JSON usage sidecar', () => {
    const prompt = buildStandaloneFileCreatorPrompt(
      { name: 'data.csv', target_path: 'test-data/data.csv', format: 'csv', creation_spec: {} },
      '/runs/R', { strategyTestRunDir: '/st' },
    )
    expect(prompt).toMatch(/Usage Sidecar/)
    expect(prompt).toMatch(/\$QA_BROWSER_USAGE_PATH/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`

- [ ] **Step 3: Update `standaloneFileCreatorBuilder.mjs`**

Add the env block + a Usage Sidecar prompt instruction:

```js
import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { usageSidecarBlock } from './unitPromptBlocks.mjs' // shared helper from Task 5.2

export function buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildStandaloneFileCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const absolutePath = join(runDir, fileEntry.target_path)
  const specJson = JSON.stringify(fileEntry.creation_spec || {}, null, 2)

  return `You are a test data file creator. Create the file described below and write it to the exact path specified.

${preamble}

## File to Create

**Name:** ${fileEntry.name}
**Format:** ${fileEntry.format || 'text'}
**Absolute path:** ${absolutePath}

## Content Specification

${specJson}

## Purpose

${fileEntry.when_to_use || 'Required for test execution.'}

## Instructions

1. Create the file content according to the specification above.
2. For CSV files: write header row + data rows, comma-separated.
3. For Excel (.xlsx) files: write CSV-compatible content (the test executor handles Excel imports).
4. For text files: write the specified content as plain text.
5. Write the file to the exact path: ${absolutePath}
6. The directory already exists; do not create it.

${usageSidecarBlock('qa-standalone-file-creator')}
`
}

export function buildStandaloneFileCreatorRequest(fileEntry, runDir, index, opts = {}) {
  const prompt = buildStandaloneFileCreatorPrompt(fileEntry, runDir, opts)
  const filePath = join(runDir, fileEntry.target_path)
  const usagePath = `${filePath}.usage.json`
  return {
    openclaw: {
      agentName: 'qa-standalone-file-creator',
      args: {
        label: `create-file-${index + 1}-${fileEntry.name}`,
        task: prompt,
        output_file: filePath,
        output_format: 'text',
      },
      env: {
        QA_BROWSER_USAGE_PATH: usagePath,
        QA_BROWSER_UNIT_ID: fileEntry.name,
      },
    },
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/standaloneFileCreatorBuilder.mjs \
        skills/qa-browser-test/scripts/test/standaloneFileCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): standalone file creator emits usage.json sidecar"
```

### Task 5.4: Update `.claude/agents/qa-object-creator.agent.md`

**Files:**
- Modify: `.claude/agents/qa-object-creator.agent.md`
- Modify: `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs` (existing — invert the assertion)

Drop the `## Usage` markdown clause; add `usage.json` sidecar contract; add `errors[]` shape; add `$QA_BROWSER_SCREENSHOT_DIR`.

- [ ] **Step 1: Replace the agent file body (after frontmatter)**

```markdown
You are a test object creator. Use `playwright-cli` (attached to Chrome via CDP) to create the specified test object in the test environment.

## Preflight (MANDATORY — do this before any other action)

1. Call `Skill({skill:"strategy-test"})` to load the topic map.
2. Read ONLY the topic files your object type requires:
   - Dashboard → `domain-skills/library/dashboard-authoring.md`
   - Report → `domain-skills/library/report-authoring.md`
   - Document → `domain-skills/library/document-authoring.md`
   - Prompt → `domain-skills/bi-web/prompt-authoring.md`
   - Also read `interaction-skills/login.md` and `interaction-skills/waits.md`.
3. Attach to Chrome: `playwright-cli attach --cdp=chrome`

The orchestrator supplies the absolute paths via three env vars on your subagent process:
- `$QA_BROWSER_SCREENSHOT_DIR` — write every screenshot here (`NNN-slug.png`).
- `$QA_BROWSER_USAGE_PATH` — write the JSON usage sidecar here as your final action.
- `$QA_BROWSER_UNIT_ID` — your object name (matches `objects_to_create.json[].name`).

## Per-object procedure

1. Navigate to the creation interface using `playwright-cli goto`.
2. Follow the creation steps provided in the task.
3. Take screenshots at key steps:
   `playwright-cli screenshot --filename="$QA_BROWSER_SCREENSHOT_DIR/NNN-slug.png"`.
4. Verify the object was created.
5. Record the object's location/ID for downstream scenarios.

If creation partially fails (e.g., container created but components failed):
- Take a screenshot of the failing area.
- Capture each failed component into `errors[]` (see Result Format below).
- Set `status: "partial"`.

If creation fully fails:
- Take a screenshot of the error state.
- Set `status: "failed"` with `errors[]`.

## Result Format

Write `result.json` (path supplied as the `output_file` arg). Required fields:

```json
{
  "object_name": "$QA_BROWSER_UNIT_ID",
  "status": "created" | "partial" | "failed",
  "location": "<path or ID where the object was saved>",
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
```

When `status` is `partial` or `failed`, also include:

```json
"errors": [
  {
    "component": "<which component>",
    "code": "<error code or empty>",
    "message": "<short reason>",
    "screenshot": "objects/<unit>/screenshots/NNN-<slug>.png",
    "captured_at": "<ISO-8601>"
  }
]
```

## Usage Sidecar (REQUIRED — final action)

Write `$QA_BROWSER_USAGE_PATH` with:

```json
{
  "agent": "qa-object-creator",
  "object_name": "$QA_BROWSER_UNIT_ID",
  "input_tokens": 0,
  "output_tokens": 0,
  "cache_read_tokens": 0,
  "cache_creation_tokens": 0,
  "tool_uses": 0,
  "duration_ms": 0,
  "model": "<model id>"
}
```

Use 0 for any field you cannot determine. Do NOT append a `## Usage` markdown block — Stage 5 result files are JSON; usage lives in the sidecar.
```

- [ ] **Step 2: Update `agentObjectCreatorUsageClause.test.mjs`**

Replace the assertion that the markdown `## Usage` clause is *present* with one that asserts it is *absent*, and that the JSON sidecar contract is documented:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('qa-object-creator.agent.md', () => {
  const md = readFileSync(resolve(process.cwd(), '.claude/agents/qa-object-creator.agent.md'), 'utf8')

  it('does not instruct the subagent to write a markdown ## Usage block', () => {
    expect(md).not.toMatch(/Usage reporting \(REQUIRED\)/)
    expect(md).not.toMatch(/Always include the `## Usage` section/)
  })

  it('documents the QA_BROWSER_SCREENSHOT_DIR env var', () => {
    expect(md).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
  })

  it('documents the QA_BROWSER_USAGE_PATH env var and JSON sidecar shape', () => {
    expect(md).toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(md).toMatch(/"input_tokens"/)
  })

  it('documents the new errors[] shape with screenshot field', () => {
    expect(md).toMatch(/"status": "created" \| "partial" \| "failed"/)
    expect(md).toMatch(/"screenshot":/)
  })
})
```

- [ ] **Step 3: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add .claude/agents/qa-object-creator.agent.md \
        skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs
git commit -m "docs(qa-object-creator): document JSON usage sidecar + new errors[] result shape"
```

### Task 5.5: Update `.claude/agents/qa-scenario-executor.agent.md`

**Files:**
- Modify: `.claude/agents/qa-scenario-executor.agent.md`

Mirror Task 5.4: drop the `## Usage` markdown clause, add the usage sidecar contract, add `$QA_BROWSER_SCREENSHOT_DIR` instructions, add `errors[]` to the result schema.

- [ ] **Step 1: Add a lint test to mirror Task 5.4**

Create `skills/qa-browser-test/scripts/test/agentScenarioExecutorUsageClause.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('qa-scenario-executor.agent.md', () => {
  const md = readFileSync(resolve(process.cwd(), '.claude/agents/qa-scenario-executor.agent.md'), 'utf8')
  it('does not instruct the subagent to write a markdown ## Usage block', () => {
    expect(md).not.toMatch(/Always include the `## Usage` section/)
  })
  it('documents QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID', () => {
    expect(md).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
    expect(md).toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(md).toMatch(/\$QA_BROWSER_UNIT_ID/)
  })
  it('documents the errors[] shape for failed steps', () => {
    expect(md).toMatch(/"errors":/)
    expect(md).toMatch(/"screenshot":/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/agentScenarioExecutorUsageClause.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Edit the agent file**

Replace the body (after frontmatter) with the same template structure as Task 5.4 — preserve the Preflight section but rewrite the per-step procedure to reference `$QA_BROWSER_SCREENSHOT_DIR`, drop the `## Usage` markdown clause, append a Usage Sidecar section, and replace the result schema with one that adds `errors[]`. Keep the existing `lessons_in/lessons_out/observations` fields — those are scenario-specific.

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/agentScenarioExecutorUsageClause.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add .claude/agents/qa-scenario-executor.agent.md \
        skills/qa-browser-test/scripts/test/agentScenarioExecutorUsageClause.test.mjs
git commit -m "docs(qa-scenario-executor): document usage sidecar + screenshot env var + errors[]"
```

### Task 5.6: Update `.claude/agents/qa-standalone-file-creator.agent.md`

**Files:**
- Modify: `.claude/agents/qa-standalone-file-creator.agent.md`

Document the `$QA_BROWSER_USAGE_PATH` env var and JSON sidecar.

- [ ] **Step 1: Add a lint test**

Create `skills/qa-browser-test/scripts/test/agentStandaloneFileCreatorClause.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('qa-standalone-file-creator.agent.md', () => {
  const md = readFileSync(resolve(process.cwd(), '.claude/agents/qa-standalone-file-creator.agent.md'), 'utf8')
  it('documents QA_BROWSER_USAGE_PATH and the JSON sidecar shape', () => {
    expect(md).toMatch(/\$QA_BROWSER_USAGE_PATH/)
    expect(md).toMatch(/"tool_uses"/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/agentStandaloneFileCreatorClause.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Edit the agent file** to append a Usage Sidecar section identical in spirit to Task 5.4 (sub the `agent: "qa-standalone-file-creator"` value).

- [ ] **Step 4: Run tests + commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/agentStandaloneFileCreatorClause.test.mjs
git add .claude/agents/qa-standalone-file-creator.agent.md \
        skills/qa-browser-test/scripts/test/agentStandaloneFileCreatorClause.test.mjs
git commit -m "docs(qa-standalone-file-creator): document JSON usage sidecar"
```

### Task 5.7: Mirror agent file changes in `.github/agents/` if those copies exist

**Files:**
- Possibly modify: `.github/agents/qa-object-creator.agent.md`, `.github/agents/qa-scenario-executor.agent.md`, `.github/agents/qa-standalone-file-creator.agent.md`

The repo's CLAUDE.md notes that copilot runtime reads agents from `.github/agents/`. From the recon `ls .github/agents/` only `qa-plan-eval-case-runner.agent.md` exists today — so there are no mirrors to update. **Verify** with:

```bash
ls .github/agents/qa-object-creator.agent.md .github/agents/qa-scenario-executor.agent.md .github/agents/qa-standalone-file-creator.agent.md 2>&1
```

If any of these exist, copy the `.claude/agents/` content over and commit. If none exist (current state), no action needed.

- [ ] **Step 1: Run the verification command above and confirm.** If new files appear, copy + commit:

```bash
cp .claude/agents/qa-object-creator.agent.md .github/agents/qa-object-creator.agent.md
git add .github/agents/qa-object-creator.agent.md
git commit -m "docs(qa-object-creator): mirror per-unit rework into .github/agents/"
```

---

## Phase 6 — `runObjectCreation` + `runExecution` Rewiring

After this phase, the orchestrator's per-unit responsibility shrinks to three CLI calls: `mark-object-dispatched` → spawn → `write-object-meta`. Stage handlers stop touching `spawn_history`, drop the legacy `created` boolean check, and emit the new manifest shape with `env` blocks (already added by builders in Phase 5).

### Task 6.1: Rewire `runObjectCreation` for the per-unit container manifest

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:634-773` (`runObjectCreation`)
- Modify: `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs` (existing — adjust assertions)

Replace `created: boolean` filter with `status` enum filter; emit per-unit `env` blocks (already in builders); drop `appendSpawnHistory` calls; drop the `taskWithItems` block (reconciler maintains `items_*`).

- [ ] **Step 1: Update assertions in `runStageObjectCreationManifest.test.mjs`**

The existing test asserts that `created: false` items become spawn manifest entries. Replace with `status: pending` + `status: in_progress`:

```js
// Replace the existing fixture with:
const objectsToCreate = {
  strategy_objects: [
    { name: 'QA-A', status: 'pending', creation_steps: '...', target_location: '/x', env_info: {} },
    { name: 'QA-B', status: 'created' },
    { name: 'QA-C', status: 'partial', creation_steps: '...', target_location: '/x', env_info: {} },
  ],
  standalone_files: [
    { name: 'data.csv', target_path: 'test-data/data.csv', status: 'pending', creation_spec: {} },
  ],
}

// Expectations:
// - Spawn manifest contains only A, C, and data.csv (B is created → skipped).
// - Each strategy entry's openclaw.env carries QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID.
// - Standalone entry's openclaw.env carries QA_BROWSER_USAGE_PATH only.
```

Add new tests:

```js
it('skips entries with status: created', async () => { /* assert manifest length */ })
it('retries entries with status: partial / failed (re-dispatch)', async () => { /* assert they appear */ })
it('does not write run.spawn_history (deleted)', async () => {
  /* call runObjectCreation, then read run.json — assert no spawn_history field */
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Rewrite `runObjectCreation` (in `runStage.mjs`)**

Replace the body that filters by `f.created` / `o.created` with a status-enum filter:

```js
  const isPending = (e) => !['created', 'in_progress'].includes(e.status)
  const standaloneFiles = (objectsToCreate.standalone_files || []).filter(isPending)
  const strategyObjects = (objectsToCreate.strategy_objects || []).filter(isPending)
```

Remove the `taskWithItems` block — reconciler is the only writer. Remove every `appendSpawnHistory` call. The `runWithHistory` variable disappears entirely; `saveState` receives the unmodified `run`.

Drop the `collectZeroFindingObjectEntries` block too — that logic now lives in the reconciler (or re-implement against `objects_to_create.json[].errors[]` if zero-finding prompts are still desired; if so, keep it but read from the new schema).

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
Expected: PASS.

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall (un-skip more tests from Phase 1 Step 6 if their gates have been removed by this rewrite).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
git commit -m "refactor(qa-browser-test): runObjectCreation uses status enum + per-unit manifest"
```

### Task 6.2: Rewire `runExecution` to drop `spawn_history`, use the reconciler for status

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:827-1077` (`runExecution`)
- Modify: `skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs`, `runStageRetry.test.mjs`, `runStageReviewLoop.test.mjs`

`runExecution` currently:
- Reads `scenario_result_<id>.json` from root (move to `scenarios/<id>/result.json`).
- Calls `verifyScenarioMeta` (deleted in Phase 4 — replace with reading `scenarios/<id>/meta.json` directly to detect `fallback_used: true`).
- Tracks attempts via `run.spawn_history` (replace with `events.jsonl` filter on `spawn` events).
- Calls `appendSpawnHistory` (delete).

- [ ] **Step 1: Adjust the existing tests**

Update fixture writes from `runDir/scenario_result_<id>.json` to `runDir/scenarios/<id>/result.json` (use `unitContainer.scenarioContainerDir` so changes are mechanical).

Replace `verifyScenarioMeta` mocks with reading `scenarios/<id>/meta.json` directly.

Replace `run.spawn_history` assertions with `events.jsonl` filtering for `spawn` events:

```js
const events = await readEvents(runDir)
const spawnEvents = events.filter(e => e.kind === 'spawn' && e.subagent === 'qa-scenario-executor')
expect(spawnEvents.length).toBe(2)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs skills/qa-browser-test/scripts/test/runStageRetry.test.mjs skills/qa-browser-test/scripts/test/runStageReviewLoop.test.mjs`

- [ ] **Step 3: Rewrite the affected sections of `runExecution`**

- Replace `join(opts.runDir, \`scenario_result_${scenario.id}.json\`)` with `unitResultPath(scenarioContainerDir(opts.runDir, scenario.id))`.
- Replace `verifyScenarioMeta(...)` with a small inline read:

  ```js
  const metaPath = unitMetaPath(scenarioContainerDir(opts.runDir, scenario.id))
  const meta = await readJson(metaPath, null)
  const fallbackUsed = !!meta?.fallback_used
  const allowFallback = process.env.ALLOW_FALLBACK === '1'
  const degraded = fallbackUsed && !allowFallback
  ```
- Replace the `(stagedRun.spawn_history || []).filter(e => e.stage === 'execution' && e.scenario_id === s.id).length` attempt counter with:

  ```js
  const events = await readEvents(opts.runDir)
  const execAttempts = events.filter(e => e.kind === 'spawn' && e.stage === 'execution' && e.subagent === 'qa-scenario-executor').filter(/* match scenario_id via spawn_manifest_exec_<id>.json path */).length
  ```

  Or simplify by reading `scenarios/<id>/meta.json.attempt` once per scenario and comparing.
- Delete `appendSpawnHistory(stagedRun, ...)` and the `runWithHistory` variable; pass `stagedRun` straight to `saveState`.
- The `progress` event call still works (`appendProgressEvent`) — keep it but compute `resumeCount` from `events.jsonl` instead of `run.spawn_history`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall, including the previously-skipped tests that depend on `runExecution`.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/
git commit -m "refactor(qa-browser-test): runExecution reads per-unit containers + events.jsonl spawns"
```

### Task 6.3: End-to-end test — Stage 5 + Stage 6 with fake subagents

**Files:**
- Test: `skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs`

Drives the full pipeline through `runStage.mjs` using fake subagents that just write the expected `result.json`/`usage.json`. Asserts no PNGs at run-dir root, all units are `created`/`pass`, `run_usage.json.totals` non-zero, `events.jsonl` has matched `object_start`/`object_end` pairs, and `objects_to_create.json` mirrors `errors[]` for the partial subagent.

- [ ] **Step 1: Replace the it.todo block with the integration test**

```js
// skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

// A fake subagent runner: writes a result.json + usage.json into the unit container,
// then exits 0. The orchestrator's spawn point is simulated via direct file writes
// (we are not exercising the spawn manifest dispatcher here — only runStage's logic).
function simulateObjectSubagent(runDir, name, { status = 'created', errors = [], makeStrayPng = false } = {}) {
  const dir = join(runDir, 'objects', name)
  mkdirSync(join(dir, 'screenshots'), { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    object_name: name, status, errors, started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
  }))
  writeFileSync(join(dir, 'usage.json'), JSON.stringify({
    agent: 'qa-object-creator', object_name: name,
    input_tokens: 50, output_tokens: 25, tool_uses: 3, duration_ms: 1500,
  }))
  if (makeStrayPng) writeFileSync(join(runDir, `screenshot-stray-${name}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
}

function makeFakeStrategyTestCli(dir) {
  const binDir = join(dir, 'fake-bin')
  mkdirSync(binDir, { recursive: true })
  const cli = join(binDir, 'strategy-test-run')
  writeFileSync(cli, `#!/bin/sh\necho '{"ok":true,"applied_files":[],"already_promoted":[]}'\nexit 0\n`)
  chmodSync(cli, 0o755)
  return dirname(binDir)
}

function seed(runDir) {
  mkdirSync(join(runDir, 'st'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress' } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [
      { name: 'QA-Foo', status: 'pending' },
      { name: 'QA-Bar', status: 'pending' },
    ],
    standalone_files: [],
  }))
}

function runCli(args, env) {
  return spawnSync(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: 15000,
    env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

describe('runStage end-to-end (per-unit rework)', () => {
  let runDir, repoRoot
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'e2e-'))
    seed(runDir)
    repoRoot = makeFakeStrategyTestCli(runDir)
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function commitObject(name) {
    runCli(['mark-object-dispatched', runDir, name, '--subagent', 'qa-object-creator', '--manifest-path', '/m'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
    // ...the real subagent would run here; we simulate via direct disk writes...
    runCli(['write-object-meta', runDir, name, '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
  }

  it('Stage 5 with fake subagents leaves no PNGs at run-dir root', () => {
    simulateObjectSubagent(runDir, 'QA-Foo', { makeStrayPng: true })
    simulateObjectSubagent(runDir, 'QA-Bar', { makeStrayPng: true })
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const rootPngs = readdirSync(runDir).filter(f => f.endsWith('.png'))
    expect(rootPngs).toHaveLength(0)
  })

  it('all units report status: created after the commit', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    expect(manifest.strategy_objects.map(o => o.status)).toEqual(['created', 'created'])
  })

  it('events.jsonl has matched object_start/object_end pairs for every unit', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    for (const name of ['QA-Foo', 'QA-Bar']) {
      expect(events.find(e => e.kind === 'object_start' && e.id === name)).toBeDefined()
      expect(events.find(e => e.kind === 'object_end' && e.id === name)).toBeDefined()
    }
  })

  it('run_usage.json.totals are non-zero', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.canonical.totals.total_tokens).toBeGreaterThan(0)
    expect(usage.canonical.coverage_status).toBe('complete')
  })

  it('objects_to_create.json mirrors errors[] for the partial subagent', () => {
    simulateObjectSubagent(runDir, 'QA-Foo', {
      status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'boom', screenshot: 'objects/QA-Foo/screenshots/047.png', captured_at: '2026-05-04T00:00:30Z' }],
    })
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    const foo = manifest.strategy_objects.find(o => o.name === 'QA-Foo')
    expect(foo.status).toBe('partial')
    expect(foo.errors).toHaveLength(1)
    expect(foo.errors[0].screenshot).toBe('objects/QA-Foo/screenshots/047.png')
  })
})
```

- [ ] **Step 2: Run the test**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/runStageEndToEnd.test.mjs
git commit -m "test(qa-browser-test): end-to-end Stage 5 commit with fake subagents"
```

---

## Phase 7 — Status / Report / Suggestion-Agent Read-Side Updates

These changes are read-only — they consume the new schemas without changing the writers.

### Task 7.1: Update `showStatus.mjs` — reconcile first, surface objects + errors + usage

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/showStatus.mjs`
- Modify: `skills/qa-browser-test/scripts/test/showStatus.test.mjs`

`showStatus`:
1. Calls `reconcileFromDisk(runDir)` first (delegates I/O to the new module).
2. Reads `objects/<name>/meta.json` and `scenarios/<id>/meta.json` instead of root-level `*_meta_*.json`.
3. Adds an Objects table parallel to Scenarios.
4. Surfaces `objects_to_create.json[].errors[].length` so partial failures are visible.
5. Reads `run_usage.json.canonical.totals` and prints `tokens / tool_uses / duration_ms`.

- [ ] **Step 1: Add failing tests in `showStatus.test.mjs`**

Append:

```js
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SHOW = resolve(SCRIPT_DIR, '../lib/showStatus.mjs')

describe('showStatus (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ss-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seed() {
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      run_id: 'R', status: 'in_progress',
      stages: { object_creation: { status: 'in_progress' }, execution: { status: 'pending' } },
      scenarios: [{ id: 'scenario-01', title: 'one', status: 'pass', steps_pass: 3 }],
    }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z' }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [
        { name: 'QA-Foo', status: 'created' },
        { name: 'QA-Bar', status: 'partial', errors: [{ component: 'cg', code: 'X', message: 'm' }] },
      ],
      standalone_files: [],
    }))
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/meta.json'), JSON.stringify({ object_name: 'QA-Foo', agent_runtime: 'claude' }))
    writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
      canonical: { totals: { total_tokens: 1234, tool_uses: 7, duration_ms: 9999 }, coverage_status: 'partial' },
    }))
  }

  it('prints an Objects table with error counts', () => {
    seed()
    const r = spawnSync(process.execPath, [SHOW, runDir], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Objects:/)
    expect(r.stdout).toMatch(/QA-Foo/)
    expect(r.stdout).toMatch(/QA-Bar/)
    expect(r.stdout).toMatch(/errors:1/)
  })

  it('prints run_usage totals', () => {
    seed()
    const r = spawnSync(process.execPath, [SHOW, runDir], { encoding: 'utf8' })
    expect(r.stdout).toMatch(/Tokens:\s*1234/)
    expect(r.stdout).toMatch(/Tool uses:\s*7/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/showStatus.test.mjs -t "per-unit rework"`
Expected: FAIL.

- [ ] **Step 3: Update `showStatus.mjs`**

Add reconcile-first call inside `main()`:

```js
async function main() {
  // ... existing argv parsing ...
  if (!jsonMode) {
    try {
      const { reconcileFromDisk } = await import('./reconciler.mjs')
      await reconcileFromDisk(runDir)
    } catch (err) {
      if (/^LEGACY_LAYOUT/.test(err.message)) {
        console.error(err.message)
        process.exit(2)
      }
      throw err
    }
  }
  // ... continue with the existing reads ...
```

Add a new `formatObjectsTable(manifest, metas)` helper:

```js
export function formatObjectsTable(manifest, metas) {
  const all = [
    ...(manifest?.strategy_objects || []),
    ...(manifest?.standalone_files || []),
  ]
  if (all.length === 0) return '  (no objects)'
  return all.map((o) => {
    const errs = (o.errors || []).length
    const fb = metas?.[o.name]?.fallback_used ? ' [fallback]' : ''
    return `  ${icon(o.status)} ${String(o.name).padEnd(34)} ${String(o.status).padEnd(12)} errors:${errs}${fb}`
  }).join('\n')
}
```

Add a usage block:

```js
function printUsage(usage) {
  if (!usage?.canonical) return
  const t = usage.canonical.totals
  console.log(`Usage: Tokens: ${t.total_tokens}  Tool uses: ${t.tool_uses}  Duration ms: ${t.duration_ms}  (${usage.canonical.coverage_status})`)
}
```

In the human-readable branch of `main()`, after the Scenarios table:

```js
const manifest = readJsonSync(join(runDir, 'objects_to_create.json'))
const objectMetas = loadObjectMetas(runDir, manifest)
console.log('\nObjects:')
console.log(formatObjectsTable(manifest, objectMetas))
const usage = readJsonSync(join(runDir, 'run_usage.json'))
printUsage(usage)
```

Add `loadObjectMetas`:

```js
function loadObjectMetas(runDir, manifest) {
  const out = {}
  const all = [
    ...(manifest?.strategy_objects || []),
    ...(manifest?.standalone_files || []),
  ]
  for (const o of all) {
    const metaPath = join(runDir, 'objects', o.name, 'meta.json')
    if (existsSync(metaPath)) out[o.name] = readJsonSync(metaPath)
  }
  return out
}
```

Update `loadMetas` (scenarios) to read `scenarios/<id>/meta.json` instead of `scenario_meta_<id>.json`:

```js
function loadMetas(runDir, scenarios) {
  const metas = {}
  for (const s of scenarios) {
    const metaPath = join(runDir, 'scenarios', s.id, 'meta.json')
    if (existsSync(metaPath)) {
      const meta = readJsonSync(metaPath)
      if (meta) metas[s.id] = meta
    }
  }
  return metas
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/showStatus.test.mjs`
Expected: PASS overall.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/showStatus.mjs \
        skills/qa-browser-test/scripts/test/showStatus.test.mjs
git commit -m "feat(qa-browser-test): showStatus reconciles + surfaces objects table + usage"
```

### Task 7.2: Update `finalReportBuilder.mjs` — point report agent at new layout, add Per-object outcomes section

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`

The prompt needs to know:
1. Scenario results live at `scenarios/<id>/result.json` (was `scenario_result_<id>.json`).
2. Object results live at `objects/<name>/result.json`.
3. A new "Per-object outcomes" section should surface `partial`/`failed` objects with their `errors[]`.

- [ ] **Step 1: Add failing tests in `finalReportBuilder.test.mjs`**

```js
it('points the report agent at scenarios/<id>/result.json paths', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
    scenarioResults: [{ scenario_id: 'scenario-01', status: 'pass', steps_pass: 3, steps_total: 3 }],
    outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).toMatch(/scenarios\/<scenario-id>\/result\.json/)
  expect(prompt).not.toMatch(/scenario_result_/)
})

it('points the report agent at objects/<name>/result.json paths', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).toMatch(/objects\/<name>\/result\.json/)
})

it('asks the agent to emit a Per-Object Outcomes section listing partial/failed objects', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).toMatch(/## Per-Object Outcomes/)
  expect(prompt).toMatch(/partial|failed/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Edit `finalReportBuilder.mjs`**

In `buildFinalReportPrompt`, replace the Inputs bullets:

```js
- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenarios/<scenario-id>/result.json\` (one per scenario) under ${runDir} — authoritative per-scenario data
- \`scenarios/<scenario-id>/screenshots/\` — referenceable screenshots
- \`objects/<name>/result.json\` — Stage 5 object outcomes (status, location, errors[])
- \`objects_to_create.json\` — entries carry status + errors[] mirrored from the result files
${costReportEntry}
```

Add a new section to "Required output":

```markdown
## Per-Object Outcomes

(For every object in objects_to_create.json with status partial or failed, list:
 the object name, status, the count of errors[], and a one-line summary of the most
 severe error. If all objects are status:created, emit "All Stage 5 objects created
 cleanly." instead.)
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs \
        skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs
git commit -m "feat(qa-browser-test): finalReportBuilder points at per-unit layout + Per-Object Outcomes"
```

### Task 7.3: Update `suggestionAgent.mjs` to know the new layout

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/suggestionAgent.mjs`
- Modify: `skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`

The suggestion agent's prompt currently references root-level result files; switch to per-unit container paths and mention `objects_to_create.json[].errors[]` as an additional input.

- [ ] **Step 1: Add a failing test**

```js
it('prompt mentions the per-unit container layout (objects/<name>/result.json)', () => {
  const prompt = buildSuggestionPrompt({ runDir: '/runs/R', costReportPath: '/cr.json' })
  expect(prompt).toMatch(/objects\/<name>\/result\.json/)
  expect(prompt).toMatch(/scenarios\/<id>\/result\.json/)
  expect(prompt).toMatch(/objects_to_create\.json/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs`

- [ ] **Step 3: Update `suggestionAgent.mjs`** to mention the new paths in its prompt body.

- [ ] **Step 4: Run tests + commit**

```bash
npx vitest run skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs
git add skills/qa-browser-test/scripts/lib/suggestionAgent.mjs \
        skills/qa-browser-test/scripts/test/suggestionAgent.test.mjs
git commit -m "feat(qa-browser-test): suggestionAgent prompt references per-unit layout"
```

---

## Phase 8 — SKILL.md + Templates Rewrite

Doc-only; lands last so docs match shipped code.

### Task 8.1: Rewrite Stage 5 protocol + Cost Tracking + pipeline table in `SKILL.md`

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

Changes:
1. Pipeline table row 5 (`Object Creation`) Output column → `objects/<name>/{result,meta,usage}.json + screenshots/`.
2. Stage 5 Protocol section: shrink to the three CLI calls (`mark-object-dispatched`, spawn, `write-object-meta`). Drop the prose-only `bin/strategy-test-run sync-findings` instruction (the atomic commit calls it).
3. Cost Tracking section: replace the markdown-only narrative with the new triple of triggers (commit-time, status-time, Stage 8) + JSON sidecar reference.
4. Add a brief "Filesystem layout" subsection pointing at `objects/`, `scenarios/`, `_orphan_screenshots/`.
5. Add a changelog entry near the top: *"2026-05-04 — per-unit rework. Existing run dirs not resumable; re-run from `--qa-plan`."*

- [ ] **Step 1: Add failing test for the new SKILL.md shape**

Update `skillMdLineCount.test.mjs` and add a content-spec test:

```js
// skills/qa-browser-test/scripts/test/skillMdContent.test.mjs (new)
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('SKILL.md (per-unit rework)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('does not instruct callers to run bin/strategy-test-run sync-findings manually', () => {
    expect(md).not.toMatch(/strategy-test-run sync-findings/)
  })

  it('Stage 5 protocol mentions mark-object-dispatched + write-object-meta', () => {
    expect(md).toMatch(/mark-object-dispatched/)
    expect(md).toMatch(/write-object-meta/)
  })

  it('mentions the per-unit container layout', () => {
    expect(md).toMatch(/objects\/<name>\/result\.json/)
    expect(md).toMatch(/scenarios\/<id>\/result\.json/)
  })

  it('does not mention spawn_history (removed)', () => {
    expect(md).not.toMatch(/spawn_history/)
  })

  it('mentions the 2026-05-04 per-unit rework changelog', () => {
    expect(md).toMatch(/2026-05-04.*per-unit rework/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Edit `SKILL.md`**

For each occurrence of `object_result_<name>.json` / `scenario_result_<id>.json`, replace with the per-unit path. Replace the entire "### Findings Capture (Stage 5 — per object)" subsection with:

```markdown
### Findings Capture (Stage 5 — per object)

Findings sync is automatic — `write-object-meta` calls
`bin/strategy-test-run sync-findings --json` internally and records the synced
files into `objects/<name>/meta.json.findings_synced_files`. Do NOT call
`sync-findings` from the orchestrator. If `update-meta --nothing-durable true`
is needed (intentional zero-finding), call it before `write-object-meta`.
```

Replace the "## Stage 5 Protocol" body:

```markdown
For each entry in `requests[]`, the orchestrator runs three commands in order:

1. `node skills/qa-browser-test/scripts/lib/runStage.mjs mark-object-dispatched <runDir> <name> --subagent qa-object-creator --manifest-path <path>`
2. Spawn the subagent (existing dispatch logic).
3. `node skills/qa-browser-test/scripts/lib/runStage.mjs write-object-meta <runDir> <name> --agent-name qa-object-creator --agent-runtime claude --fallback-used false`

The third command is the atomic per-unit commit. It:
- Reads `objects/<name>/result.json`,
- Mirrors `errors[]` and `status` into `objects_to_create.json[]`,
- Writes `objects/<name>/meta.json`,
- Appends `object_end` to `events.jsonl`,
- Calls `bin/strategy-test-run sync-findings --json` if new findings landed,
- Refreshes `run_usage.json` from per-unit usage sidecars,
- Reconciles `task.json.stages.object_creation.items_*` from disk,
- Audits stray PNGs into `objects/<name>/screenshots/`.

Resume semantics: items already `status: created` are skipped. Killing the
orchestrator mid-stage and resuming only re-runs uncreated items (the on-disk
reconciler reconstructs status from each unit's `result.json`).
```

Update the Cost Tracking section to point at JSON sidecars + the three trigger points.

Add a Filesystem layout subsection just below the pipeline table.

Add a changelog at the top:

```markdown
**Changelog:** 2026-05-04 — per-unit rework. Existing run dirs are not resumable;
re-run from `--qa-plan`. See [docs/superpowers/specs/2026-05-04-qa-browser-test-per-unit-rework-design.md](../../docs/superpowers/specs/2026-05-04-qa-browser-test-per-unit-rework-design.md).
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/SKILL.md \
        skills/qa-browser-test/scripts/test/skillMdContent.test.mjs \
        skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs
git commit -m "docs(qa-browser-test): rewrite Stage 5 protocol + Cost Tracking for per-unit rework"
```

### Task 8.2: Update `templates/objects_to_create.md`

**Files:**
- Modify: `skills/qa-browser-test/templates/objects_to_create.md`

Document the new `status` enum, `errors[]`, `result_path`, `attempts`, `last_attempt_at`, `findings_synced_files`. Replace the schema example.

- [ ] **Step 1: Replace the Schema section**

```markdown
## Schema

```json
{
  "standalone_files": [
    {
      "name": "test_prompt_3col.csv",
      "target_path": "test-data/test_prompt_3col.csv",
      "format": "csv",
      "creation_spec": { "columns": ["year", "month", "day"], "rows": [["2024","01","01"]] },
      "when_to_use": "Used by scenario-12.",
      "scenarios": ["scenario-12"],
      "status": "pending"
    }
  ],
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "target_location": "/Shared Reports/BCED-4945/",
      "when_to_use": "Used by scenario-08.",
      "creation_steps": "Create dashboard with category attribute import grid.",
      "scenarios": ["scenario-08"],
      "env_info": {},
      "status": "pending",
      "result_path": null,
      "errors": [],
      "attempts": 0,
      "last_attempt_at": null,
      "findings_synced_files": []
    }
  ]
}
```

## Status enum

- `pending` — Stage 5 has not dispatched a subagent yet.
- `in_progress` — Subagent dispatched; result file not on disk yet.
- `created` — Object exists; no errors.
- `partial` — Object container exists but one or more components failed (see `errors[]`).
- `failed` — Object could not be created.

## errors[] shape

Each entry: `{ component, code, message, screenshot, captured_at }`. The
`screenshot` path is relative to the run-dir root so the run dir is portable as
a tarball.
```

- [ ] **Step 2: Update the Naming Rules section**

Drop the line `created: false everywhere from Stage 2`; replace with `status: "pending" everywhere from Stage 2`. The reconciler is the only writer of `status` after that.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/templates/objects_to_create.md
git commit -m "docs(qa-browser-test): document new status enum + errors[] in objects_to_create template"
```

### Task 8.3: Update `templates/test_progress.md`

**Files:**
- Modify: `skills/qa-browser-test/templates/test_progress.md`

Add a one-paragraph note that scenario screenshots, results, and meta land in `scenarios/<id>/`.

- [ ] **Step 1: Add the note near the existing "Screenshots" reference**

```markdown
> **Note (per-unit rework, 2026-05-04):** Each scenario's outputs land in
> `scenarios/<scenario-id>/` — `result.json`, `meta.json`, `usage.json`, and a
> `screenshots/` directory. The orchestrator pins the screenshot directory via
> `$QA_BROWSER_SCREENSHOT_DIR` on the subagent process. Strays at the run-dir
> root will be swept into the responsible scenario folder by `write-meta`.
```

- [ ] **Step 2: Commit**

```bash
git add skills/qa-browser-test/templates/test_progress.md
git commit -m "docs(qa-browser-test): note per-unit scenario container in test_progress template"
```

---

## Phase 9 — `progress*` Consolidation (deferred)

This phase audits the four `progress*.mjs` modules now that the reconciler is load-bearing. Decision deferred from §code map; only land if the audit reveals genuine redundancy.

### Task 9.1: Audit the four progress modules

**Files:**
- Read: `skills/qa-browser-test/scripts/lib/progressBuilder.mjs`
- Read: `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs`
- Read: `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`
- Read: `skills/qa-browser-test/scripts/lib/progressTracker.mjs`

`progressMdWriter.mjs` writes the user-facing `test_progress.md` checklist — keep. The other three are partly redundant with the new reconciler. Decide for each module whether to (a) keep, (b) fold its useful behaviour into `reconciler.mjs`, or (c) delete.

- [ ] **Step 1: Read each module + its test file** and write a short note in this plan task's commit body summarising the decision per module.

- [ ] **Step 2: For each module marked (b) or (c), make the change in a separate commit, with the rationale in the message.** Update or delete the corresponding test files.

- [ ] **Step 3: Run the full suite to confirm no regression**

Run: `npx vitest run skills/qa-browser-test/scripts/test/`
Expected: PASS overall.

- [ ] **Step 4: Confirm `test_progress.md` still updates correctly during a real run**

This requires running an end-to-end QA scenario manually (or via the reference run `output/qa-browser-test/BCDA-8653/` retried with the new code). If `test_progress.md` no longer ticks step boxes, restore the deleted/folded code.

- [ ] **Step 5: Commit each decision separately**

Example:

```bash
git add skills/qa-browser-test/scripts/lib/progressReconciler.mjs \
        skills/qa-browser-test/scripts/lib/reconciler.mjs \
        skills/qa-browser-test/scripts/test/progressReconciler.test.mjs
git commit -m "refactor(qa-browser-test): fold progressReconciler into reconciler"
```

---

## Final Verification

After every phase has landed:

- [ ] Run the full vitest suite from the worktree root: `npx vitest run`
- [ ] Confirm zero `it.skip` remain with the `// TODO(per-unit-rework Phase X)` marker by `grep -n "TODO(per-unit-rework" skills/qa-browser-test/scripts/test/`. Re-enable any stragglers.
- [ ] Smoke-test a real run end-to-end (e.g. against the BCDA-8653 reference qa_plan): `bash skills/qa-browser-test/scripts/run.sh --qa-plan output/qa-plan-orchestrator/BCDA-8653/qa_plan_final.md --skip-confirm`. Verify in the resulting run dir:
  - No `*.png` at the run-dir root.
  - Every Stage 5 object has `objects/<name>/{result,meta,usage}.json + screenshots/`.
  - Every Stage 6 scenario has `scenarios/<id>/{result,meta,usage}.json + screenshots/`.
  - `objects_to_create.json` shows the right `status` for each object; partial failures expose `errors[]`.
  - `events.jsonl` has matched `object_start`/`object_end` and `scenario_start`/`scenario_end` pairs for every unit, plus `spawn` events.
  - `run_usage.json.canonical.totals` is non-zero with `coverage_status: complete`.
  - `final_report.md` contains the new "Per-Object Outcomes" section.
- [ ] Push the branch and open a PR (with explicit user confirmation): `git push -u origin claude/angry-hoover-e4f9d9 && gh pr create ...`. Then run `/code-review:code-review`.

