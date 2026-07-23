// Task 5 (checklist 2, fix A4) — pure-function coverage for objectRequirements.mjs, the
// module extracted out of eligibility.mjs to keep the object-component gate's sourcing/
// lookup/satisfaction logic out of the per-reason-code precedence chain. eligibility.test.mjs
// covers the WIRING (evaluateUnitEligibility's OBJECT_COMPONENT_NOT_READY gate and its
// precedence); this file covers each exported pure function directly.
import { describe, it, expect } from 'vitest'
import {
  resolveRequirements, buildObjectEntryLookup, findUnmetObjectRequirement,
} from '../../lib/coverage-contract/objectRequirements.mjs'
import { adaptLegacyEntry } from '../../lib/object-provisioning/legacyObjectAdapter.mjs'

function readyComponent(componentId, verifiedField, overrides = {}) {
  return {
    component_id: componentId,
    verified_field: verifiedField,
    observed_value: 1,
    verified_at: '2026-07-01T00:00:00Z',
    status: 'ready',
    evidence_ref: `objects/obj-A/${componentId}.png`,
    ...overrides,
  }
}

function failedComponent(componentId, verifiedField, overrides = {}) {
  return {
    component_id: componentId,
    verified_field: verifiedField,
    verified_at: '2026-07-01T00:00:00Z',
    status: 'failed',
    evidence_ref: `objects/obj-A/${componentId}.png`,
    ...overrides,
  }
}

// A PARTIAL object: 'toolbar' verified ready, 'grid' verified failed — the exact shape
// binding requirement 3's contract sentence names ("a PARTIAL object with the NAMED
// component ready UNBLOCKS consumers of that component ... while failed siblings keep
// other consumers blocked").
function partialEntry() {
  return {
    name: 'obj-A',
    status: 'partial',
    components: [
      readyComponent('toolbar', 'toolbar_rendered'),
      failedComponent('grid', 'row_count'),
    ],
  }
}

describe('resolveRequirements — manifest wins over the scenario\'s own field (frozen > parsed)', () => {
  it('returns the manifest unit\'s requirements when present, even if the scenario also declares its own', () => {
    const scenario = { id: 'unit-a', requires_object_components: [{ object: 'obj-B' }] }
    const manifestUnit = { id: 'unit-a', requires_object_components: [{ object: 'obj-A', component_id: 'grid' }] }
    expect(resolveRequirements(scenario, manifestUnit)).toEqual([{ object: 'obj-A', component_id: 'grid' }])
  })

  it('falls back to the scenario\'s own field when the manifest unit carries none', () => {
    const scenario = { id: 'unit-a', requires_object_components: [{ object: 'obj-B' }] }
    expect(resolveRequirements(scenario, { id: 'unit-a' })).toEqual([{ object: 'obj-B' }])
    expect(resolveRequirements(scenario, undefined)).toEqual([{ object: 'obj-B' }])
  })

  it('returns [] (gate inert) when neither source declares anything — the regression pin', () => {
    expect(resolveRequirements({ id: 'unit-a' }, { id: 'unit-a' })).toEqual([])
    expect(resolveRequirements({ id: 'unit-a' }, undefined)).toEqual([])
    expect(resolveRequirements(undefined, undefined)).toEqual([])
  })

  it('ignores a non-array requires_object_components on either source', () => {
    const scenario = { id: 'unit-a', requires_object_components: 'not-an-array' }
    const manifestUnit = { id: 'unit-a', requires_object_components: null }
    expect(resolveRequirements(scenario, manifestUnit)).toEqual([])
  })
})

describe('buildObjectEntryLookup — id/name -> entry, both manifest shapes', () => {
  it('keys legacy strategy_objects/standalone_files entries by name', () => {
    const manifest = {
      strategy_objects: [{ name: 'obj-A', status: 'created' }],
      standalone_files: [{ name: 'file-B', status: 'pending' }],
    }
    const lookup = buildObjectEntryLookup(manifest)
    expect(lookup.get('obj-A')).toEqual({ name: 'obj-A', status: 'created' })
    expect(lookup.get('file-B')).toEqual({ name: 'file-B', status: 'pending' })
  })

  it('keys sub-object-v1 objects[] entries by id', () => {
    const manifest = { schema_version: 'sub-object-v1', objects: [{ id: 'V1_2', name: 'Attr', status: 'created' }] }
    const lookup = buildObjectEntryLookup(manifest)
    expect(lookup.get('V1_2')).toEqual({ id: 'V1_2', name: 'Attr', status: 'created' })
  })

  it('returns an empty lookup for a missing or malformed manifest — never throws', () => {
    expect(buildObjectEntryLookup(null).size).toBe(0)
    expect(buildObjectEntryLookup(undefined).size).toBe(0)
    expect(buildObjectEntryLookup('not-an-object').size).toBe(0)
    expect(buildObjectEntryLookup({}).size).toBe(0)
  })
})

describe('findUnmetObjectRequirement — the contract sentence (binding requirement 3)', () => {
  it('returns null (inert) for an empty or absent requirements list', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    expect(findUnmetObjectRequirement([], lookup)).toBe(null)
    expect(findUnmetObjectRequirement(undefined, lookup)).toBe(null)
  })

  it('a PARTIAL object with the NAMED component ready is satisfied (component-level)', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    const requirements = [{ object: 'obj-A', component_id: 'toolbar' }]
    expect(findUnmetObjectRequirement(requirements, lookup)).toBe(null)
  })

  it('a PARTIAL object with the NAMED component failed is unmet, naming component AND object status', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    const requirements = [{ object: 'obj-A', component_id: 'grid' }]
    expect(findUnmetObjectRequirement(requirements, lookup)).toEqual({
      object: 'obj-A', component_id: 'grid', component_status: 'failed', object_status: 'partial',
    })
  })

  it('component_id absent -> object-LEVEL: a partial object never satisfies it', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    const requirements = [{ object: 'obj-A' }]
    expect(findUnmetObjectRequirement(requirements, lookup)).toEqual({
      object: 'obj-A', component_status: null, object_status: 'partial',
    })
  })

  it('object-LEVEL requirement is satisfied once every component is ready (derived status created)', () => {
    const manifest = {
      strategy_objects: [{
        name: 'obj-C',
        components: [readyComponent('grid', 'row_count'), readyComponent('toolbar', 'toolbar_rendered')],
      }],
      standalone_files: [],
    }
    const lookup = buildObjectEntryLookup(manifest)
    expect(findUnmetObjectRequirement([{ object: 'obj-C' }], lookup)).toBe(null)
  })

  it('capability match: satisfied iff a READY component\'s verified_field equals the capability', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    expect(findUnmetObjectRequirement([{ object: 'obj-A', capability: 'toolbar_rendered' }], lookup)).toBe(null)
  })

  it('capability miss: a FAILED component sharing the verified_field never satisfies the capability', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    // 'grid' carries verified_field 'row_count' but is FAILED, not ready — narrow
    // interpretation: capability must be backed by a READY component, not merely one
    // that once claimed the field.
    expect(findUnmetObjectRequirement([{ object: 'obj-A', capability: 'row_count' }], lookup)).toEqual({
      object: 'obj-A', capability: 'row_count', component_status: null, object_status: 'partial',
    })
  })

  it('a legacy entry adapted via adaptLegacyEntry NEVER satisfies a component requirement, regardless of its cached status', () => {
    // adaptLegacyEntry's synthetic component never passes validateComponentRecord (no
    // verified_field/verified_at/evidence_ref/observed_value) — componentReady is false by
    // construction, even though the legacy record claims created: true / status: 'created'.
    const legacyView = adaptLegacyEntry({ name: 'obj-B', status: 'created', created: true })
    const lookup = new Map([['obj-B', legacyView]])
    const requirement = { object: 'obj-B', component_id: 'obj-B' }
    const result = findUnmetObjectRequirement([requirement], lookup)
    expect(result).not.toBe(null)
    expect(result.object).toBe('obj-B')
    expect(result.component_id).toBe('obj-B')
  })

  it('a legacy entry adapted via adaptLegacyEntry never satisfies an object-level requirement either', () => {
    const legacyView = adaptLegacyEntry({ name: 'obj-B', status: 'created', created: true })
    const lookup = new Map([['obj-B', legacyView]])
    expect(findUnmetObjectRequirement([{ object: 'obj-B' }], lookup)).not.toBe(null)
  })

  it('a requirement naming an object entirely absent from the lookup is unmet, never throws', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [], standalone_files: [] })
    const result = findUnmetObjectRequirement([{ object: 'ghost-object', component_id: 'grid' }], lookup)
    expect(result).toEqual({ object: 'ghost-object', component_id: 'grid', component_status: null, object_status: 'failed' })
  })

  it('reports the FIRST unmet requirement in declaration order when several are unmet', () => {
    const lookup = buildObjectEntryLookup({ strategy_objects: [partialEntry()], standalone_files: [] })
    const requirements = [
      { object: 'obj-A', component_id: 'grid' },
      { object: 'obj-A', capability: 'row_count' },
    ]
    expect(findUnmetObjectRequirement(requirements, lookup).component_id).toBe('grid')
  })
})
