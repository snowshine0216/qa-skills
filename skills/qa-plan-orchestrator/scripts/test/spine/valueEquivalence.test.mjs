import { describe, expect, it } from 'vitest'
import {
  executableValues,
  partitionDimension,
  validateDimension,
} from '../../lib/spine/valueEquivalence.mjs'

const metricTypes = {
  id: 'metric-data-type',
  values: [
    { value: 'Integer', class_id: 'numeric', authorable: true, observability: { status: 'verified' } },
    { value: 'Long', class_id: 'numeric', authorable: false, observability: { status: 'verified' } },
    { value: 'Date', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
    { value: 'Text', class_id: 'textual', authorable: true, observability: { status: 'verified' } },
  ],
}

describe('value equivalence', () => {
  it('substitutes an authorable representative instead of scheduling a block', () => {
    const result = partitionDimension(metricTypes, {
      priority: 'P1',
      representatives: { numeric: 'Integer', temporal: 'Date', textual: 'Text' },
      collapse_evidence: { numeric: { evidence_ids: ['CHG-7'], supports: 'shared-path' } },
      promotions: {},
    })

    expect(executableValues(result)).toEqual(['Integer', 'Date', 'Text'])
    expect(result.values.find(({ value }) => value === 'Long')).toMatchObject({
      role: 'collapsed',
      collapsed_into: 'Integer',
      covered_by_class: 'numeric',
    })
  })

  it('preserves a context-critical datetime value and its zero-falsy boundary', () => {
    const result = partitionDimension({
      id: 'element-data-type',
      values: [
        { value: 'Date', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
        { value: 'DateTime', class_id: 'temporal', authorable: true, observability: { status: 'verified' } },
      ],
    }, {
      priority: 'P1',
      representatives: { temporal: 'Date' },
      collapse_evidence: { temporal: { evidence_ids: ['CHG-9'], supports: 'shared-path' } },
      promotions: {
        DateTime: {
          promotion_reasons: ['R1', 'R2'],
          evidence_refs: ['github-diff#nan-guard', 'boundary-class#zero-falsy'],
          boundaries: ['zero-falsy'],
        },
      },
    })

    expect(result.values.find(({ value }) => value === 'DateTime')).toMatchObject({
      role: 'promoted',
      promotion_reasons: ['R1', 'R2'],
      boundaries: ['zero-falsy'],
    })
  })

  it('rejects ungrounded promotion, collapse, and degenerate representatives', () => {
    expect(() => validateDimension({ values: [{ value: 'DateTime', role: 'promoted', promotion_reasons: [] }] })).toThrow(/promotion reason/i)
    expect(() => validateDimension({ values: [{ value: 'Long', role: 'collapsed', collapsed_into: 'Integer', evidence_ids: [] }] })).toThrow(/collapse evidence/i)
    expect(() => validateDimension({ values: [{ value: 'CurrentDate', role: 'representative', observability: { status: 'failed' } }] })).toThrow(/observable/i)
  })

  it('blocks unresolved P1 equivalence but samples unresolved P2 safely', () => {
    expect(() => partitionDimension(metricTypes, {
      priority: 'P1', representatives: { numeric: 'Integer' }, collapse_evidence: {}, promotions: {},
    })).toThrow(/unresolved equivalence/i)
    const p2 = partitionDimension({ id: 'enum', values: [
      { value: 'Known', class_id: 'enum', authorable: true, observability: { status: 'verified' } },
      { value: 'Fallback', class_id: 'enum', authorable: true, observability: { status: 'verified' } },
    ] }, {
      priority: 'P2', representatives: { enum: 'Known' }, collapse_evidence: {}, promotions: {},
      boundary_canaries: { enum: 'Fallback' },
    })
    expect(p2.equivalence_status).toBe('unverified')
  })
})

// Finding 1 (review round 1): the frozen-inventory evidence resolver
// (`evidenceResolver` in valueEquivalence.mjs) accepts Set/Map/array/function/
// has-object inventories, but the verbatim Step-1 suite above never supplies
// one. These focused cases exercise the injection point itself — the exact
// place documented in the module header note — for the Set and function
// forms, both when ids resolve (collapse accepted) and when they don't
// (P1 throws / P2 records unverified).
describe('evidenceResolver — frozen-inventory injection at the pure boundary', () => {
  const twoMemberDimension = {
    id: 'inventory-check',
    values: [
      { value: 'Alpha', class_id: 'group', authorable: true, observability: { status: 'verified' } },
      { value: 'Beta', class_id: 'group', authorable: true, observability: { status: 'verified' } },
    ],
  }

  const decisionsFor = (priority) => ({
    priority,
    representatives: { group: 'Alpha' },
    collapse_evidence: { group: { evidence_ids: ['eng-42'], supports: 'shared-path' } },
    promotions: {},
    boundary_canaries: {},
  })

  it('resolves collapse evidence against a supplied Set inventory and accepts the collapse (P1)', () => {
    const inventory = new Set(['eng-42'])
    const result = partitionDimension(twoMemberDimension, decisionsFor('P1'), inventory)
    expect(result.equivalence_status).toBe('verified')
    expect(result.values.find(({ value }) => value === 'Beta')).toMatchObject({
      role: 'collapsed',
      collapsed_into: 'Alpha',
      equivalence_status: 'verified',
    })
  })

  it('throws when a P1 collapse cites an id absent from the Set inventory', () => {
    const inventory = new Set(['some-other-id'])
    expect(() => partitionDimension(twoMemberDimension, decisionsFor('P1'), inventory))
      .toThrow(/unresolved|collapse evidence/i)
  })

  it('records unverified (no throw) when a P2 collapse cites an id absent from the Set inventory', () => {
    const inventory = new Set(['some-other-id'])
    const result = partitionDimension(twoMemberDimension, decisionsFor('P2'), inventory)
    expect(result.equivalence_status).toBe('unverified')
    expect(result.values.find(({ value }) => value === 'Beta')).toMatchObject({
      role: 'collapsed',
      equivalence_status: 'unverified',
    })
  })

  it('resolves collapse evidence against a supplied function inventory and accepts the collapse (P1)', () => {
    const known = new Set(['eng-42'])
    const inventoryFn = (id) => known.has(id)
    const result = partitionDimension(twoMemberDimension, decisionsFor('P1'), inventoryFn)
    expect(result.equivalence_status).toBe('verified')
  })

  it('throws when a P1 collapse is unresolvable against a function inventory', () => {
    const inventoryFn = () => false
    expect(() => partitionDimension(twoMemberDimension, decisionsFor('P1'), inventoryFn))
      .toThrow(/unresolved|collapse evidence/i)
  })

  it('records unverified (no throw) when a P2 collapse is unresolvable against a function inventory', () => {
    const inventoryFn = () => false
    const result = partitionDimension(twoMemberDimension, decisionsFor('P2'), inventoryFn)
    expect(result.equivalence_status).toBe('unverified')
  })
})
