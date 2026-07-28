import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest,
  updateEntryStatus, summarizeStatus, isValidStatus,
  STATUSES, incompleteObjectsAtHandoff, partialObjectsComponentGaps,
  updateObjectsManifest, qualifiedObjectKey, resolveQualifiedObject,
} from '../../lib/object-provisioning/objectsManifest.mjs'
import { replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { isSubObjectV1 } from '../../lib/test-plan/subObjectV1.mjs'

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
      pending: 1, in_progress: 1, created: 1, partial: 1, failed: 1, out_of_scope: 0,
    })
  })

  // Task 4, Part B: once STATUSES includes 'out_of_scope' (Part A), isValidStatus
  // treats it as valid on the legacy branch, so `s = 'out_of_scope'` and
  // `counts[s] += 1` executes against a key that must exist on the count-object
  // literal — otherwise counts.out_of_scope is undefined and `undefined + 1`
  // silently produces NaN in the returned summary instead of throwing.
  it('counts an out_of_scope entry as its own bucket, never NaN, and keeps total correct', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'out_of_scope' },
      ],
      standalone_files: [],
    }
    const counts = summarizeStatus(manifest)
    expect(counts.out_of_scope).toBe(1)
    expect(Number.isNaN(counts.out_of_scope)).toBe(false)
    expect(counts.total).toBe(2)
  })

  it('isValidStatus rejects unknown values', () => {
    expect(isValidStatus('created')).toBe(true)
    expect(isValidStatus('partial')).toBe(true)
    expect(isValidStatus('done')).toBe(false)
    expect(isValidStatus(undefined)).toBe(false)
  })

  it('STATUSES is the exhaustive enum list', () => {
    expect(STATUSES).toEqual(['pending', 'in_progress', 'created', 'partial', 'failed', 'out_of_scope'])
  })

  // Dead facade export removed (release review): objectsManifest.mjs no
  // longer re-exports `writeObjectsManifest` as an alias for
  // objectsRepository.mjs's `replaceObjectsManifest` — that alias had zero
  // production callers and, if ever used, would bypass
  // OBJECTS_MIGRATION_REQUIRED for legacy-only runs. Roundtrip coverage for
  // the real writer lives in objectsRepository.test.mjs's
  // `describe('replaceObjectsManifest', ...)` block; this test only pins
  // the alias's absence from the facade.
  it('does not export a writeObjectsManifest alias', async () => {
    const objectsManifestModule = await import('../../lib/object-provisioning/objectsManifest.mjs')
    expect(objectsManifestModule.writeObjectsManifest).toBeUndefined()
  })
})

describe('objectsManifest — sub-object-v1 (matrix) mode', () => {
  const matrixManifest = () => ({
    schema_version: 'sub-object-v1',
    objects: [
      { id: 'DB1', type: 'dashboard', status: 'planned', created: false },
      { id: 'V1_1', type: 'viz', status: 'planned', created: true },
      { id: 'S1_1', type: 'selector', status: 'pending', created: false },
    ],
  })
  it('updateEntryStatus updates by id, immutably, on a matrix manifest', () => {
    const m = matrixManifest()
    const next = updateEntryStatus(m, 'S1_1', { status: 'created', created: true })
    expect(next).not.toBe(m)
    expect(m.objects.find(o => o.id === 'S1_1').status).toBe('pending')
    expect(next.objects.find(o => o.id === 'S1_1')).toMatchObject({ status: 'created', created: true })
    expect(next.objects.find(o => o.id === 'V1_1').created).toBe(true) // untouched
  })
  it('summarizeStatus counts matrix objects by status', () => {
    const counts = summarizeStatus(matrixManifest())
    expect(counts.total).toBe(3)
    // 'planned' (DB1, V1_1) maps to pending bucket; 'pending' (S1_1) too → pending 3
    expect(counts.pending).toBe(3)
  })

  // Task 4, Part B: sub-object-v1 objects can never carry iteration_fixture_bindings or be
  // routed through reconcileObjectsToCreate (verified: the matrix path in object-provisioning/objectCreationStage.mjs's
  // runObjectCreation returns/throws-spawn-signal before the v3 reconcile block ever runs,
  // and reconcileObjectsToCreate only ever maps strategy_objects[]/standalone_files[]), so
  // 'out_of_scope' can never appear in RUNTIME_TERMINAL's input here in practice. The
  // out_of_scope:0 key is still added to this branch's count-object literal defensively, for
  // a uniform summarizeStatus output shape across both branches — pinned here.
  it('summarizeStatus always includes an out_of_scope key on the matrix branch, even with none present (uniform shape)', () => {
    const counts = summarizeStatus(matrixManifest())
    expect(counts.out_of_scope).toBe(0)
  })
  it('legacy manifests still work unchanged', () => {
    const legacy = { strategy_objects: [{ name: 'A', status: 'created' }], standalone_files: [] }
    expect(summarizeStatus(legacy)).toMatchObject({ total: 1, created: 1 })
    expect(updateEntryStatus(legacy, 'A', { status: 'failed' }).strategy_objects[0].status).toBe('failed')
  })

  // F2 — matrix branch must validate status and throw on unknown id
  it('F2: updateEntryStatus on matrix manifest throws on invalid status', () => {
    const m = matrixManifest()
    expect(() => updateEntryStatus(m, 'S1_1', { status: 'done' }))
      .toThrow(/invalid status "done"/i)
  })
  it('F2: updateEntryStatus on matrix manifest throws on unknown id (does not silently return unchanged)', () => {
    const m = matrixManifest()
    expect(() => updateEntryStatus(m, 'GHOST', { status: 'created' }))
      .toThrow(/unknown.*id.*"GHOST"/i)
  })
  it('F2: updateEntryStatus on legacy manifest still throws on invalid status', () => {
    const legacy = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    expect(() => updateEntryStatus(legacy, 'A', { status: 'typo' }))
      .toThrow(/invalid status "typo"/i)
  })
})

// Checklist 2 / Task 4 (fix A4): component-authoritative status derivation through the
// updateEntryStatus choke-point, plus the sub-object-v1 page-id gap fix.
function componentEntry(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

const MATRIX_FX = new URL('../fixtures/subObjectV1/matrix.json', import.meta.url).pathname
const MATRIX_CONTENT = JSON.parse(readFileSync(MATRIX_FX, 'utf8'))

describe('updateEntryStatus — Task 4: derivation from components[]', () => {
  it('derives top-level status "created" from an all-ready components[] on a legacy entry', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', { components: [componentEntry('panel', 'ready')] })
    expect(next.strategy_objects[0].status).toBe('created')
    expect(next.strategy_objects[0].components).toHaveLength(1)
  })

  it('derives "partial" when some components are ready and some failed', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', {
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
    })
    expect(next.strategy_objects[0].status).toBe('partial')
  })

  // Binding requirement 1: a direct fields.status is validated against the derivation —
  // mismatch means derivation WINS silently (defense in depth; C2.2 already rejects the
  // conflict at commit time, so this path is never hit by a well-formed production write).
  it('a conflicting direct fields.status is silently overridden by the derivation', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', {
      status: 'created',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
    })
    expect(next.strategy_objects[0].status).toBe('partial')
  })

  it('an empty components[] does NOT trigger derivation — legacy direct-status behavior unchanged (regression pin)', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', { status: 'created', components: [] })
    expect(next.strategy_objects[0].status).toBe('created')
  })

  it('an entry with no components key at all keeps legacy direct-status behavior (regression pin)', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', { status: 'failed' })
    expect(next.strategy_objects[0].status).toBe('failed')
    expect(next.strategy_objects[0].components).toBeUndefined()
  })

  it('derives status on a matrix (by-id) entry too', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [{ id: 'S1_1', type: 'selector', status: 'planned', created: false }],
    }
    const next = updateEntryStatus(manifest, 'S1_1', { components: [componentEntry('panel', 'ready')] })
    expect(next.objects[0].status).toBe('created')
  })
})

describe('updateEntryStatus — Task 4: sub-object-v1 page-id commits (the page-id gap)', () => {
  // The exact live repro named in the C2.2 review: a real matrix manifest, keyed by object
  // ids, committed at the PAGE level (unitId = page id "1.2" — see
  // objectCreatorBuilder.mjs's buildPageBuilderRequest, which sets QA_BROWSER_UNIT_ID to the
  // page id). Previously this threw `unknown object id "1.2"` because no manifest.objects[]
  // entry has id === "1.2" — a page has no manifest row of its own.
  it('page-level commit (unitId="1.2") no longer throws — updates the page\'s own objects via fields.objects', () => {
    const next = updateEntryStatus(MATRIX_CONTENT, '1.2', {
      status: 'created',
      objects: [
        { id: 'PS1_2', status: 'created', components: [componentEntry('panel-stack', 'ready')] },
        { id: 'V1_2', status: 'created' },
        { id: 'S1_2', status: 'failed', errors: [{ code: 'X', message: 'bind failed' }] },
      ],
    })
    expect(next.objects.find((o) => o.id === 'PS1_2')).toMatchObject({ status: 'created' })
    expect(next.objects.find((o) => o.id === 'V1_2')).toMatchObject({ status: 'created' })
    expect(next.objects.find((o) => o.id === 'S1_2')).toMatchObject({ status: 'failed' })
    // an object on a DIFFERENT page is untouched
    expect(next.objects.find((o) => o.id === 'V1_1').status).toBe('planned')
  })

  it('an id in fields.objects that does not belong to the committed page is ignored', () => {
    const next = updateEntryStatus(MATRIX_CONTENT, '1.2', {
      status: 'created',
      objects: [{ id: 'V1_1', status: 'created' }], // V1_1 belongs to page 1.1, not 1.2
    })
    expect(next.objects.find((o) => o.id === 'V1_1').status).toBe('planned')
  })

  it('a page commit with no fields.objects is a safe no-op (never throws)', () => {
    const next = updateEntryStatus(MATRIX_CONTENT, '1.2', { status: 'created' })
    expect(next.objects.find((o) => o.id === 'PS1_2').status).toBe('planned')
  })

  it('an id matching neither an object nor a page still throws (unknown-everything)', () => {
    expect(() => updateEntryStatus(MATRIX_CONTENT, 'NOT-A-PAGE-OR-OBJECT', { status: 'created' }))
      .toThrow(/unknown.*id.*"NOT-A-PAGE-OR-OBJECT"/i)
  })

  it('an unknown object id still throws even though chapters[] exist (regression pin)', () => {
    expect(() => updateEntryStatus(MATRIX_CONTENT, 'GHOST', { status: 'created' }))
      .toThrow(/unknown.*id.*"GHOST"/i)
  })
})

// Checklist 2 / Task 6 (fix A4): a retry commit's components[] MERGES with the entry's
// PRIOR components[] rather than replacing it outright — the retry prompt
// (objectCreatorBuilder.mjs) scopes the subagent to ONLY the previously-failed
// component(s), so its result may omit every already-ready component entirely.
describe("updateEntryStatus — Task 6: retry commit merges components[] with the entry's prior set", () => {
  it('a retry reporting ONLY the previously-failed component preserves the previously-ready one verbatim', () => {
    const manifest = {
      strategy_objects: [{
        name: 'A', status: 'partial',
        components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', {
      components: [componentEntry('grid', 'ready', { verified_at: '2026-05-04T00:05:00Z' })],
    })
    const components = next.strategy_objects[0].components
    expect(components).toHaveLength(2)
    const panel = components.find((c) => c.component_id === 'panel')
    const grid = components.find((c) => c.component_id === 'grid')
    expect(panel).toEqual(componentEntry('panel', 'ready')) // untouched, byte-identical
    expect(grid.status).toBe('ready')
    expect(grid.verification.verified_at).toBe('2026-05-04T00:05:00Z')
    expect(next.strategy_objects[0].status).toBe('created') // all components now ready
  })

  it('an incoming component REPLACES the prior record for the same component_id (never duplicated)', () => {
    const manifest = {
      strategy_objects: [{
        name: 'A', status: 'failed',
        components: [componentEntry('grid', 'failed', { observed_value: 'stale' })],
      }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', {
      components: [componentEntry('grid', 'failed', { observed_value: 'fresh' })],
    })
    expect(next.strategy_objects[0].components).toHaveLength(1)
    expect(next.strategy_objects[0].components[0].verification.observed_value).toBe('fresh')
  })

  it('a first-ever commit (no prior components) is unaffected by the merge (identity case, regression pin)', () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    const next = updateEntryStatus(manifest, 'A', { components: [componentEntry('panel', 'ready')] })
    expect(next.strategy_objects[0].components).toEqual([componentEntry('panel', 'ready')])
  })

  it('merges on a matrix (sub-object-v1) by-id entry too', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [{
        id: 'S1_1', status: 'partial',
        components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      }],
    }
    const next = updateEntryStatus(manifest, 'S1_1', { components: [componentEntry('grid', 'ready')] })
    expect(next.objects[0].components).toHaveLength(2)
    expect(next.objects[0].status).toBe('created')
  })

  it('merges across two successive matrix PAGE-level commits (fields.objects) too', () => {
    const firstAttempt = updateEntryStatus(MATRIX_CONTENT, '1.2', {
      status: 'partial',
      objects: [
        { id: 'PS1_2', status: 'partial', components: [componentEntry('panel-stack', 'ready'), componentEntry('grid-bind', 'failed')] },
      ],
    })
    const retried = updateEntryStatus(firstAttempt, '1.2', {
      status: 'created',
      objects: [
        { id: 'PS1_2', status: 'created', components: [componentEntry('grid-bind', 'ready')] },
      ],
    })
    const ps12 = retried.objects.find((o) => o.id === 'PS1_2')
    expect(ps12.components).toHaveLength(2)
    expect(ps12.components.find((c) => c.component_id === 'panel-stack')).toEqual(componentEntry('panel-stack', 'ready'))
    expect(ps12.components.find((c) => c.component_id === 'grid-bind').status).toBe('ready')
    expect(ps12.status).toBe('created')
  })
})

// ── Final-review finding 3 — resolveEntryFields only ever derived when the ───
// INCOMING update carried components[], never consulting the entry's own. So a
// single component-less write (a legacy-shaped retry result, or reconciler's
// legacyResultStatus/matrixObjectStatus reading a component-less result.json off
// disk) overwrote a component-aware entry's derived status with whatever scalar
// status it claimed — silently re-accepting an object whose components[] still
// records a failed component. Once an entry is component-aware, components[] is
// the ONLY authoritative readiness signal (A4's headline promise), so a
// component-less update may never set status/created directly.
describe('updateEntryStatus — a component-less update may not overwrite a component-aware entry', () => {
  const PARTIAL_COMPONENTS = [componentEntry('grid', 'ready'), componentEntry('filter', 'failed')]

  it('keeps the derived "partial" status when a legacy component-less result claims "created"', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'partial', created: false, components: PARTIAL_COMPONENTS }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created', created: true })
    expect(next.strategy_objects[0].status).toBe('partial')
    expect(next.strategy_objects[0].created).toBe(false)
    expect(next.strategy_objects[0].components).toEqual(PARTIAL_COMPONENTS)
  })

  it('keeps the failed component visible to partialObjectsComponentGaps after the component-less update', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'partial', created: false, components: PARTIAL_COMPONENTS }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created', created: true })
    expect(partialObjectsComponentGaps(next)).toEqual([{ id: 'A', failed_component_ids: ['filter'] }])
  })

  it('applies on a matrix (by-id) entry too', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [{ id: 'S1_1', status: 'partial', created: false, components: PARTIAL_COMPONENTS }],
    }
    const next = updateEntryStatus(manifest, 'S1_1', { status: 'created', created: true })
    expect(next.objects[0].status).toBe('partial')
    expect(next.objects[0].created).toBe(false)
  })

  it('still lets a component-less update carry its OWN non-status fields through', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'partial', created: false, components: PARTIAL_COMPONENTS }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created', attempts: 3, result_path: 'objects/A/result.json' })
    expect(next.strategy_objects[0].attempts).toBe(3)
    expect(next.strategy_objects[0].result_path).toBe('objects/A/result.json')
  })

  it('promotes the entry to "created" once a retry supplies the missing component as ready', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'partial', created: false, components: PARTIAL_COMPONENTS }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { components: [componentEntry('filter', 'ready')] })
    expect(next.strategy_objects[0].status).toBe('created')
    expect(next.strategy_objects[0].created).toBe(true)
  })
})

describe('partialObjectsComponentGaps', () => {
  it('lists failed component ids for a partial legacy entry', () => {
    const manifest = {
      strategy_objects: [{
        name: 'A', status: 'partial',
        components: [
          { component_id: 'panel', status: 'ready' },
          { component_id: 'grid', status: 'failed' },
        ],
      }],
      standalone_files: [],
    }
    expect(partialObjectsComponentGaps(manifest)).toEqual([{ id: 'A', failed_component_ids: ['grid'] }])
  })

  it('skips entries with no components, empty components, or a non-partial status', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'partial' },
        { name: 'B', status: 'partial', components: [] },
        { name: 'C', status: 'created', components: [{ component_id: 'x', status: 'ready' }] },
      ],
      standalone_files: [],
    }
    expect(partialObjectsComponentGaps(manifest)).toEqual([])
  })

  it('works on sub-object-v1 (matrix) manifests, keyed by id', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [{
        id: 'S1_1', status: 'partial',
        components: [
          { component_id: 'panel', status: 'ready' },
          { component_id: 'grid', status: 'unverified' },
        ],
      }],
    }
    expect(partialObjectsComponentGaps(manifest)).toEqual([{ id: 'S1_1', failed_component_ids: ['grid'] }])
  })
})

// Cluster F: incompleteObjectsAtHandoff pure predicate
describe('incompleteObjectsAtHandoff', () => {
  it('returns empty array when all items are in terminal statuses (created/partial/failed)', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'partial' },
        { name: 'C', status: 'failed' },
      ],
      standalone_files: [
        { name: 'D.csv', status: 'created' },
      ],
    }
    expect(incompleteObjectsAtHandoff(manifest)).toEqual([])
  })

  it('flags objects with status=pending', () => {
    const manifest = {
      strategy_objects: [{ name: 'Pending-One', status: 'pending' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Pending-One', status: 'pending' })
  })

  it('flags objects with status=in_progress', () => {
    const manifest = {
      strategy_objects: [{ name: 'Stuck', status: 'in_progress' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Stuck', status: 'in_progress' })
  })

  it('flags objects with an off-enum status like "planned"', () => {
    const manifest = {
      strategy_objects: [{ name: 'C1.1 Grid', status: 'planned' }],
      standalone_files: [],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'C1.1 Grid', status: 'planned' })
  })

  it('does NOT flag created, partial, or failed objects', () => {
    const manifest = {
      strategy_objects: [
        { name: 'Done', status: 'created' },
        { name: 'Half', status: 'partial' },
        { name: 'Err',  status: 'failed' },
      ],
      standalone_files: [],
    }
    expect(incompleteObjectsAtHandoff(manifest)).toEqual([])
  })

  it('checks both strategy_objects and standalone_files', () => {
    const manifest = {
      strategy_objects: [{ name: 'SO', status: 'created' }],
      standalone_files: [{ name: 'file.csv', status: 'pending' }],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('file.csv')
  })

  it('works on sub-object-v1 matrix manifests (checks objects[])', () => {
    const manifest = {
      schema_version: 'sub-object-v1',
      objects: [
        { id: 'DB1', status: 'created', created: true },
        { id: 'V1_1', status: 'planned', created: false },
        { id: 'S1_1', status: 'pending', created: false },
      ],
    }
    const result = incompleteObjectsAtHandoff(manifest)
    expect(result).toHaveLength(2)
    expect(result.map(r => r.id)).toEqual(['V1_1', 'S1_1'])
  })

  it('returns an empty array for an empty manifest', () => {
    expect(incompleteObjectsAtHandoff({ strategy_objects: [], standalone_files: [] })).toEqual([])
    expect(incompleteObjectsAtHandoff({ schema_version: 'sub-object-v1', objects: [] })).toEqual([])
  })

  // Task 4, Part A: out_of_scope is a Task-3-introduced terminal status (a v3 reconcile
  // demotes an object whose bindings are unreachable against a fresh manifest crosswalk) —
  // it must be handled at handoff exactly like created/partial/failed, never flagged as
  // "left in non-terminal status". Confirmed live bug per f4b0399c's repro before this fix.
  it('does NOT flag an out_of_scope object as incomplete at handoff', () => {
    const manifest = {
      strategy_objects: [{ name: 'Stale-Fixture-Object', status: 'out_of_scope' }],
      standalone_files: [],
    }
    expect(incompleteObjectsAtHandoff(manifest)).toEqual([])
  })
})

// Task 4 — objectsManifest.mjs now retains only pure transforms; I/O and
// qualified-identity resolution live in objectsRepository.mjs and are
// re-exported here unchanged for caller compatibility. These tests prove
// the facade actually delegates, not just that the names exist.
describe('objectsManifest — repository re-exports (Increment 1 facade)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'om-facade-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('readObjectsManifest still resolves to null on a missing artifact (repository-native OBJECTS_MISSING is caught, not thrown)', async () => {
    expect(await readObjectsManifest(runDir)).toBeNull()
  })

  it('readObjectsManifest still fails closed with OBJECTS_LAYOUT_AMBIGUOUS when legacy and canonical coexist', async () => {
    await replaceObjectsManifest(runDir, { strategy_objects: [], standalone_files: [] })
    mkdirSync(join(runDir, 'objects_to_create'))

    await expect(readObjectsManifest(runDir)).rejects.toMatchObject({ code: 'OBJECTS_LAYOUT_AMBIGUOUS' })
  })

  // Task 8 activation: the repository's updateObjectsManifest no longer
  // auto-writes an existing legacy monolith — it requires migration first.
  // The facade re-export must surface that same OBJECTS_MIGRATION_REQUIRED
  // behavior unchanged, not swallow or translate it.
  it('updateObjectsManifest re-export surfaces OBJECTS_MIGRATION_REQUIRED for an existing legacy file', async () => {
    await replaceObjectsManifest(runDir, { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] })

    await expect(updateObjectsManifest(runDir, (current) => current)).rejects.toMatchObject({ code: 'OBJECTS_MIGRATION_REQUIRED' })
  })

  it('qualifiedObjectKey and resolveQualifiedObject re-exports work through the facade', () => {
    expect(qualifiedObjectKey('strategy_objects', { name: 'A' })).toBe('strategy_objects/A')
    const manifest = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    expect(resolveQualifiedObject(manifest, 'A')).toMatchObject({ collection: 'strategy_objects', key: 'strategy_objects/A' })
  })
})
