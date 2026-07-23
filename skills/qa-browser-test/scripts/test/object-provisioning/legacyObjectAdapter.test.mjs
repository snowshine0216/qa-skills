// Task 3 (checklist 2, fix A4) — TDD red-first coverage for
// legacyObjectAdapter.mjs: real legacy.json entries adapt losslessly,
// sub-object-v1 objects[] entries (both `created` boolean flavors and every
// off-enum authoring status) adapt with provenance: 'legacy_advisory', the
// adapter's output NEVER satisfies componentReady (advisory != authoritative
// — the entire point of A4), it never throws on any legacy shape, and it
// never mutates its input (deep-clone before/after comparison).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { adaptLegacyResult, adaptLegacyEntry } from '../../lib/object-provisioning/legacyObjectAdapter.mjs'
import { componentReady } from '../../lib/object-provisioning/componentReadiness.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURES = join(HERE, '..', 'fixtures', 'subObjectV1')

const legacyFixture = () => JSON.parse(readFileSync(join(FIXTURES, 'legacy.json'), 'utf8'))
const matrixFixture = () => JSON.parse(readFileSync(join(FIXTURES, 'matrix.json'), 'utf8'))

function findLegacyEntry(name) {
  return legacyFixture().strategy_objects.find((o) => o.name === name)
}

function findMatrixObject(id) {
  return matrixFixture().objects.find((o) => o.id === id)
}

describe('adaptLegacyEntry — real legacy.json entries adapt losslessly', () => {
  it('preserves every original field on a "created" entry (spread, not mutation)', () => {
    const entry = findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const view = adaptLegacyEntry(entry)
    for (const [key, value] of Object.entries(entry)) {
      expect(view[key]).toEqual(value)
    }
    expect(view.provenance).toBe('legacy_advisory')
  })

  it('maps a "created" entry to ONE unverified synthetic component keyed by name', () => {
    const entry = findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const view = adaptLegacyEntry(entry)
    expect(view.components).toEqual([
      { component_id: 'QA-BCED4819-FreeformGroup12-Dashboard', status: 'unverified', verification: null },
    ])
  })

  it('preserves partial_reason verbatim and maps "partial" to unverified (GlobalLegendCohort, ~legacy.json:603)', () => {
    const entry = findLegacyEntry('QA-BCED4819-GlobalLegendCohort-Dashboard')
    expect(entry.partial_reason).toMatch(/Legend Selector target binding refused/)
    const view = adaptLegacyEntry(entry)
    expect(view.partial_reason).toBe(entry.partial_reason)
    expect(view.errors).toEqual(entry.errors)
    expect(view.components).toEqual([
      { component_id: 'QA-BCED4819-GlobalLegendCohort-Dashboard', status: 'unverified', verification: null },
    ])
  })

  it('maps status "failed" to a failed synthetic component EVEN THOUGH created:true (ResponsiveGroup2 — status wins over the stale created flag)', () => {
    const entry = findLegacyEntry('QA-BCED4819-ResponsiveGroup2-Dashboard')
    expect(entry.created).toBe(true)
    expect(entry.status).toBe('failed')
    const view = adaptLegacyEntry(entry)
    expect(view.components).toEqual([
      { component_id: 'QA-BCED4819-ResponsiveGroup2-Dashboard', status: 'failed', verification: null },
    ])
  })

  it('maps a skipped, never-created entry to unverified (no live evidence either way)', () => {
    const entry = findLegacyEntry('QA-BCED4819-ResponsiveGroupSingle-Dashboard')
    expect(entry.created).toBe(false)
    expect(entry.status).toBe('skipped')
    const view = adaptLegacyEntry(entry)
    expect(view.components).toEqual([
      { component_id: 'QA-BCED4819-ResponsiveGroupSingle-Dashboard', status: 'unverified', verification: null },
    ])
  })

  it('carries forward classifyAdvisoryClaims for the same real entry (location + result_path)', () => {
    const entry = findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const view = adaptLegacyEntry(entry)
    expect(view.advisory).toContainEqual({ field: 'location', value: entry.location, reason: 'no_live_evidence' })
    expect(view.advisory).toContainEqual({ field: 'result_path', value: entry.result_path, reason: 'no_live_evidence' })
  })
})

describe('adaptLegacyEntry — sub-object-v1 objects[] entries (matrix.json)', () => {
  it('keys the synthetic component on `id`, not `name`, and maps created:true to unverified (V1_1: created:true, status:"planned")', () => {
    const obj = findMatrixObject('V1_1')
    expect(obj.created).toBe(true)
    expect(obj.status).toBe('planned')
    const view = adaptLegacyEntry(obj)
    expect(view.components).toEqual([{ component_id: 'V1_1', status: 'unverified', verification: null }])
    expect(view.name).toBe(obj.name) // name preserved on the view, just not used as the key
  })

  it('maps status "planned" (created:false) to unverified', () => {
    const obj = findMatrixObject('S1_1')
    expect(obj.created).toBe(false)
    expect(obj.status).toBe('planned')
    expect(adaptLegacyEntry(obj).components[0]).toEqual({ component_id: 'S1_1', status: 'unverified', verification: null })
  })

  it('maps status "insert_verified" to unverified (still just a claim, not a component-level verification record)', () => {
    const obj = findMatrixObject('S4_1')
    expect(obj.status).toBe('insert_verified')
    expect(adaptLegacyEntry(obj).components[0]).toEqual({ component_id: 'S4_1', status: 'unverified', verification: null })
  })

  it('maps status "creation_recipe_unverified" to unverified', () => {
    const obj = findMatrixObject('IMG7_1')
    expect(obj.status).toBe('creation_recipe_unverified')
    expect(adaptLegacyEntry(obj).components[0]).toEqual({ component_id: 'IMG7_1', status: 'unverified', verification: null })
  })

  it('maps status "product_gap" to failed (known limited/blocked in-product — not a bare unverified claim)', () => {
    const obj = { id: 'X9_9', name: 'Synthetic product-gap fixture', status: 'product_gap', created: false }
    expect(adaptLegacyEntry(obj).components[0]).toEqual({ component_id: 'X9_9', status: 'failed', verification: null })
  })
})

describe('adaptLegacyResult — legacy per-object result.json shape', () => {
  it('maps object_name/status "created" to an unverified synthetic component and tags provenance', () => {
    const result = { object_name: 'QA-Foo', status: 'created', started_at: '2026-05-04T00:00:00Z' }
    const view = adaptLegacyResult(result)
    expect(view.provenance).toBe('legacy_advisory')
    expect(view.components).toEqual([{ component_id: 'QA-Foo', status: 'unverified', verification: null }])
    expect(view.started_at).toBe(result.started_at) // original fields preserved
  })

  it('maps status "partial" to unverified (still a claim, not a failure)', () => {
    const result = { object_name: 'QA-Bar', status: 'partial' }
    expect(adaptLegacyResult(result).components[0].status).toBe('unverified')
  })

  it('maps status "failed" to failed (the creator itself said it failed)', () => {
    const result = { object_name: 'QA-Baz', status: 'failed', errors: [{ code: 'X', message: 'boom' }] }
    const view = adaptLegacyResult(result)
    expect(view.components).toEqual([{ component_id: 'QA-Baz', status: 'failed', verification: null }])
    expect(view.errors).toEqual(result.errors)
  })

  it('classifies advisory claims from cached result fields (location/result_path/row_count)', () => {
    const result = { object_name: 'QA-Grid', status: 'created', location: '/app/FAKE', row_count: 86 }
    const view = adaptLegacyResult(result)
    expect(view.advisory).toContainEqual({ field: 'location', value: '/app/FAKE', reason: 'no_live_evidence' })
    expect(view.advisory).toContainEqual({ field: 'row_count', value: 86, reason: 'no_live_evidence' })
  })
})

describe('never throws on any legacy shape', () => {
  const uglyShapes = [null, undefined, {}, 'a bare string', 42, true, [], ['array', 'shaped', 'legacy?']]

  it.each(uglyShapes)('adaptLegacyResult does not throw on %j', (shape) => {
    expect(() => adaptLegacyResult(shape)).not.toThrow()
  })

  it.each(uglyShapes)('adaptLegacyEntry does not throw on %j', (shape) => {
    expect(() => adaptLegacyEntry(shape)).not.toThrow()
  })

  it('adaptLegacyResult on a nullish/non-object input still yields a well-formed advisory view', () => {
    for (const shape of [null, undefined, 'oops', 7]) {
      const view = adaptLegacyResult(shape)
      expect(view.provenance).toBe('legacy_advisory')
      expect(view.components).toEqual([{ component_id: 'unknown', status: 'unverified', verification: null }])
      expect(view.advisory).toEqual([])
    }
  })

  it('adaptLegacyEntry on an entry with neither id nor name defaults component_id to "unknown"', () => {
    const view = adaptLegacyEntry({ status: 'created' })
    expect(view.components).toEqual([{ component_id: 'unknown', status: 'unverified', verification: null }])
  })

  it('adaptLegacyEntry on a completely empty object never throws and defaults sensibly', () => {
    const view = adaptLegacyEntry({})
    expect(view.components).toEqual([{ component_id: 'unknown', status: 'unverified', verification: null }])
    expect(view.advisory).toEqual([])
  })

  it('missing status (undefined) defaults to unverified, not failed', () => {
    expect(adaptLegacyEntry({ name: 'X' }).components[0].status).toBe('unverified')
    expect(adaptLegacyResult({ object_name: 'X' }).components[0].status).toBe('unverified')
  })

  it('an unrecognized/garbage status string defaults to unverified', () => {
    expect(adaptLegacyEntry({ name: 'X', status: 'bogus-status-xyz' }).components[0].status).toBe('unverified')
  })
})

// CRITICAL invariant (A4's whole point): an advisory view's synthetic
// component must NEVER satisfy componentReady — componentReady only trusts
// entry.components[] records that pass validateComponentRecord (requiring
// verified_field/verified_at/evidence_ref/observed_value), and a synthetic
// record never carries those, regardless of which status it was mapped to.
describe('componentReady is NEVER satisfied by adapter output — for every mapping case', () => {
  const cases = [
    ['legacy created:true/status:created', () => findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard'), adaptLegacyEntry],
    ['legacy created:true/status:partial', () => findLegacyEntry('QA-BCED4819-GlobalLegendCohort-Dashboard'), adaptLegacyEntry],
    ['legacy created:true/status:failed (contradictory)', () => findLegacyEntry('QA-BCED4819-ResponsiveGroup2-Dashboard'), adaptLegacyEntry],
    ['legacy created:false/status:skipped', () => findLegacyEntry('QA-BCED4819-ResponsiveGroupSingle-Dashboard'), adaptLegacyEntry],
    ['sub-object-v1 created:true/status:planned', () => findMatrixObject('V1_1'), adaptLegacyEntry],
    ['sub-object-v1 created:false/status:planned', () => findMatrixObject('S1_1'), adaptLegacyEntry],
    ['sub-object-v1 status:insert_verified', () => findMatrixObject('S4_1'), adaptLegacyEntry],
    ['sub-object-v1 status:creation_recipe_unverified', () => findMatrixObject('IMG7_1'), adaptLegacyEntry],
    ['synthetic status:product_gap', () => ({ id: 'X9_9', name: 'gap', status: 'product_gap', created: false }), adaptLegacyEntry],
    ['empty entry (no fields at all)', () => ({}), adaptLegacyEntry],
    ['legacy result status:created', () => ({ object_name: 'QA-Foo', status: 'created' }), adaptLegacyResult],
    ['legacy result status:partial', () => ({ object_name: 'QA-Bar', status: 'partial' }), adaptLegacyResult],
    ['legacy result status:failed', () => ({ object_name: 'QA-Baz', status: 'failed' }), adaptLegacyResult],
    ['legacy result, nullish input', () => null, adaptLegacyResult],
  ]

  it.each(cases)('%s never satisfies componentReady for the mapped component_id', (_label, buildInput, adapt) => {
    const view = adapt(buildInput())
    for (const component of view.components) {
      expect(componentReady(view, component.component_id)).toBe(false)
    }
  })

  // Checklist 2 / Task 6 (fix A4) — explicit pin that the invariant SURVIVES the
  // componentReady unwrap fix (`match?.verification ?? match`). A synthetic adapter
  // component always carries `verification: null`; `null ?? match` falls back to the
  // WRAPPER itself, which never carries verified_field/verified_at/evidence_ref/
  // observed_value — so it still fails validateComponentRecord regardless of what
  // `status` the wrapper claims. mapClaimStatus never actually emits 'ready' (see its
  // own doc comment), so this hand-forces status: 'ready' to prove the invariant holds
  // even in that hypothetical, not just for the 'failed'/'unverified' statuses the
  // adapter really produces.
  it('the never-satisfies invariant survives the unwrap fix, even for a hand-forced status: "ready"', () => {
    const view = { components: [{ component_id: 'X', status: 'ready', verification: null }] }
    expect(componentReady(view, 'X')).toBe(false)
  })
})

describe('purity — adapter never mutates its input', () => {
  it('adaptLegacyEntry leaves the original legacy.json entry byte-for-byte identical', () => {
    const entry = findLegacyEntry('QA-BCED4819-GlobalLegendCohort-Dashboard')
    const before = JSON.parse(JSON.stringify(entry))
    adaptLegacyEntry(entry)
    expect(entry).toEqual(before)
  })

  it('adaptLegacyEntry leaves a sub-object-v1 object untouched', () => {
    const obj = findMatrixObject('V1_1')
    const before = JSON.parse(JSON.stringify(obj))
    adaptLegacyEntry(obj)
    expect(obj).toEqual(before)
  })

  it('adaptLegacyResult leaves the original result record untouched, including nested errors[]', () => {
    const result = { object_name: 'QA-Baz', status: 'failed', errors: [{ code: 'X', message: 'boom', screenshot: 'a.png' }] }
    const before = JSON.parse(JSON.stringify(result))
    adaptLegacyResult(result)
    expect(result).toEqual(before)
  })

  it('two consecutive calls on the same input produce equal (not just similar) views — no accumulating side effect', () => {
    const entry = findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    expect(adaptLegacyEntry(entry)).toEqual(adaptLegacyEntry(entry))
  })
})

describe('passthrough — component-aware records are never clobbered', () => {
  it('adaptLegacyEntry on a modernEntry with valid ready component returns the entry unchanged (passthrough)', () => {
    const modernEntry = {
      id: 'ModernComponent-1',
      name: 'Already Verified Object',
      status: 'created',
      location: '/some/path',
      components: [
        {
          component_id: 'ModernComponent-1',
          status: 'ready',
          verified_field: 'location',
          verified_at: '2026-07-23T12:00:00Z',
          evidence_ref: 'screen-123',
          observed_value: '/some/path',
        },
      ],
    }
    const adapted = adaptLegacyEntry(modernEntry)
    expect(adapted).toEqual(modernEntry)
    expect(componentReady(adapted, 'ModernComponent-1')).toBe(true)
  })

  it('adaptLegacyResult on a modernResult with valid ready component returns the result unchanged (passthrough)', () => {
    const modernResult = {
      object_name: 'ModernResult-1',
      status: 'created',
      location: '/live/location',
      components: [
        {
          component_id: 'ModernResult-1',
          status: 'ready',
          verified_field: 'location',
          verified_at: '2026-07-23T13:00:00Z',
          evidence_ref: 'screen-456',
          observed_value: '/live/location',
        },
      ],
    }
    const adapted = adaptLegacyResult(modernResult)
    expect(adapted).toEqual(modernResult)
    expect(componentReady(adapted, 'ModernResult-1')).toBe(true)
  })

  it('idempotence: adaptLegacyEntry(adaptLegacyEntry(legacyEntry)) deep-equals adaptLegacyEntry(legacyEntry)', () => {
    const legacyEntry = findLegacyEntry('QA-BCED4819-FreeformGroup12-Dashboard')
    const once = adaptLegacyEntry(legacyEntry)
    const twice = adaptLegacyEntry(once)
    expect(twice).toEqual(once)
  })

  it('idempotence: adaptLegacyResult(adaptLegacyResult(legacyResult)) deep-equals adaptLegacyResult(legacyResult)', () => {
    const legacyResult = { object_name: 'QA-Baz', status: 'failed', errors: [{ code: 'X', message: 'boom' }] }
    const once = adaptLegacyResult(legacyResult)
    const twice = adaptLegacyResult(once)
    expect(twice).toEqual(once)
  })
})
