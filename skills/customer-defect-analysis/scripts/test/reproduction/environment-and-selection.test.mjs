import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ENVIRONMENT_ID,
  resolveEnvironmentId,
} from '../../lib/reproduction/environment.mjs'
import {
  buildObjectSelection,
  canCreateObject,
} from '../../lib/reproduction/object-selection.mjs'

const candidates = [
  { name: 'Revenue dossier', folder_path: '/Shared', object_type: 'dossier', capabilities: ['filter-panel'] },
]

describe('in-house environment', () => {
  it('uses tec-l-1183620 unless an explicit override is supplied', () => {
    expect(DEFAULT_ENVIRONMENT_ID).toBe('tec-l-1183620')
    expect(resolveEnvironmentId({})).toBe('tec-l-1183620')
    expect(resolveEnvironmentId({ envId: 'qa-west-1' })).toBe('qa-west-1')
  })

  it('rejects an empty environment override', () => {
    expect(() => resolveEnvironmentId({ envId: '   ' })).toThrow('environment override')
  })
  it('uses only a canonical string for inventory keyword criteria', () => {
    expect(buildObjectSelection({ candidates, criteria: { keywords: 'revenue filter' } }).outcome).toBe('selected')
    expect(buildObjectSelection({ candidates, criteria: { keywords: ['revenue', 'filter'] } }).outcome).toBe('invalid')
    expect(buildObjectSelection({ candidates, criteria: { keywords: 42 } }).outcome).toBe('invalid')
  })
})

describe('inventory-first object selection', () => {
  it('records an adequate selected inventory object before reuse', () => {
    expect(buildObjectSelection({
      candidates,
      criteria: { keywords: 'revenue filter', type: 'dossier', requiredCapabilities: ['filter-panel'] },
    })).toEqual(expect.objectContaining({
      outcome: 'selected',
      selected: expect.objectContaining({ name: 'Revenue dossier' }),
      candidates,
    }))
  })

  it('permits creation only after a recorded inventory miss', () => {
    const selected = buildObjectSelection({ candidates, criteria: { requiredCapabilities: ['filter-panel'] } })
    const missed = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'revenue' },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
        type: null, feature: null, limit: 20,
      },
    })
    expect(canCreateObject(selected)).toBe(false)
    expect(canCreateObject(missed)).toBe(true)
  })

  it('fails closed when inventory output or criteria are malformed', () => {
    const malformedInventory = buildObjectSelection({ candidates: { objects: [] }, criteria: { keywords: 'revenue' } })
    const malformedCriteria = buildObjectSelection({ candidates: [], criteria: { requiredCapabilities: 'filter-panel' } })
    expect(malformedInventory.outcome).toBe('invalid')
    expect(malformedCriteria.outcome).toBe('invalid')
    expect(canCreateObject(malformedInventory)).toBe(false)
    expect(canCreateObject(malformedCriteria)).toBe(false)
  })

  it('accepts canonical inventory candidates with empty optional capability arrays', () => {
    const decision = buildObjectSelection({
      candidates: [{
        name: 'Empty metadata report', object_type: 'report', capabilities: [], feature_tags: [],
      }],
      criteria: { type: 'report' },
    })
    expect(decision.outcome).toBe('selected')
  })

  it('accepts empty optional criteria arrays for a normal keyword/type lookup', () => {
    const decision = buildObjectSelection({
      candidates: [{ name: 'Revenue report', object_type: 'report', capabilities: [], feature_tags: [] }],
      criteria: { keywords: 'revenue', type: 'report', requiredCapabilities: [], requiredFeatures: [] },
    })
    expect(decision.outcome).toBe('selected')
  })

  it('rejects malformed optional inventory metadata arrays', () => {
    const decision = buildObjectSelection({
      candidates: [{ name: 'Malformed report', object_type: 'report', capabilities: ['ok', 4], feature_tags: [] }],
      criteria: { type: 'report' },
    })
    expect(decision.outcome).toBe('invalid')
  })

  it('rejects malformed optional criteria arrays', () => {
    const decision = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'revenue', requiredCapabilities: ['filter', 4] },
    })
    expect(decision.outcome).toBe('invalid')
  })

  it('requires explicit validated inventory query provenance before creation', () => {
    const missWithoutQuery = buildObjectSelection({ candidates: [], criteria: { keywords: 'revenue' } })
    const missWithMalformedQuery = buildObjectSelection({
      candidates: [], criteria: { keywords: 'revenue' }, envId: 'tec-l-1183620',
      inventoryQuery: { command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: [] },
    })
    expect(missWithoutQuery.outcome).toBe('no-match')
    expect(canCreateObject(missWithoutQuery)).toBe(false)
    expect(missWithMalformedQuery.outcome).toBe('invalid')
    expect(canCreateObject(missWithMalformedQuery)).toBe(false)
  })

  it('rejects an inventory query whose normalized terms do not exactly match criteria keywords', () => {
    const unmatched = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'revenue' },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['unrelated'],
      },
    })
    expect(unmatched.outcome).toBe('invalid')
    expect(canCreateObject(unmatched)).toBe(false)
  })

  it('uses normalized, ordered keyword terms for canonical inventory provenance', () => {
    const matching = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'Revenue filter' },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue', 'filter'],
        type: null, feature: null, limit: 20,
      },
    })
    const reordered = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'Revenue filter' },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['filter', 'revenue'],
        type: null, feature: null, limit: 20,
      },
    })
    expect(matching.outcome).toBe('no-match')
    expect(canCreateObject(matching)).toBe(true)
    expect(reordered.outcome).toBe('invalid')
  })

  it.each([
    ['type', { type: 'dashboard' }],
    ['feature', { feature: 'unrelated-feature' }],
    ['limit', { limit: 1 }],
  ])('rejects a query with a mismatched %s filter', (_, mismatch) => {
    const decision = buildObjectSelection({
      candidates: [],
      criteria: { keywords: 'revenue', type: 'report', requiredFeatures: ['export-pdf'] },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
        type: 'report', feature: 'export-pdf', limit: 20, ...mismatch,
      },
    })
    expect(decision.outcome).toBe('invalid')
    expect(canCreateObject(decision)).toBe(false)
  })

  it('persists a selected adequacy rationale only when it is substantive and evidence-backed', () => {
    const adequacyRationale = {
      statement: 'The existing revenue report matches the requested type and export capability.',
      evidence: ['ticket/description.md'],
    }
    const decision = buildObjectSelection({
      candidates: [{ name: 'Revenue report', object_type: 'report', feature_tags: ['export-pdf'] }],
      criteria: { keywords: 'revenue', type: 'report', requiredFeatures: ['export-pdf'] },
      envId: 'tec-l-1183620',
      inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
        type: 'report', feature: 'export-pdf', limit: 20,
      },
      adequacyRationale,
    })
    expect(decision).toEqual(expect.objectContaining({ outcome: 'selected', adequacyRationale }))
  })

  it('records no-match instead of selecting an inadequate candidate', () => {
    const decision = buildObjectSelection({
      candidates,
      criteria: { requiredCapabilities: ['prompt'] },
    })
    expect(decision.outcome).toBe('no-match')
    expect(decision.selected).toBeNull()
    expect(decision.noMatchReason).toMatch(/capabilit/i)
  })

  it.each([
    { type: 'report' },
    { keywords: 'inventory' },
    { requiredFeatures: ['export-pdf'] },
  ])('rejects a candidate that misses declared criteria: %o', (criteria) => {
    const decision = buildObjectSelection({ candidates, criteria })
    expect(decision.outcome).toBe('no-match')
  })
})

describe('inventory grid layout in object selection', () => {
  const gridCandidate = {
    name: 'RPT_Grid', folder_path: '/Shared', object_type: 'report', capabilities: [],
    grid: { rows: [{ name: 'Age Groups', kind: 'custom-group' }] },
  }

  it('selects a candidate whose keyword match comes from its recorded grid layout', () => {
    expect(buildObjectSelection({ candidates: [gridCandidate], criteria: { keywords: 'age groups', type: 'report' } }).outcome).toBe('selected')
  })
})
