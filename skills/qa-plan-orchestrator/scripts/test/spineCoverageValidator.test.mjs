import { describe, it, expect } from 'vitest'
import { validateVocabulary, validateSpineCoverage, SPINE_DISPOSITION_KEYS } from '../lib/spineCoverageValidator.mjs'

const platformMatrix = [
  { token: 'Library-Report', modes: ['authoring', 'consumption'], def: '…' },
  { token: 'Workstation-Report', modes: ['authoring'], def: '…' },
]

describe('validateVocabulary', () => {
  it('passes legal (token, mode) tuples', () => {
    const scen = [{ matrix: [{ surface: 'Library-Report', mode: 'authoring' }] }]
    expect(validateVocabulary(scen, platformMatrix)).toEqual({ ok: true, failures: [] })
  })
  it('fails a mode not in the token modes (phantom pair)', () => {
    const scen = [{ matrix: [{ surface: 'Workstation-Report', mode: 'consumption' }] }]
    const r = validateVocabulary(scen, platformMatrix)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/Workstation-Report\/consumption/)
  })
  it('fails a token absent from the menu', () => {
    const scen = [{ matrix: [{ surface: 'BIWeb-Report', mode: 'consumption' }] }]
    expect(validateVocabulary(scen, platformMatrix).ok).toBe(false)
  })

  const dimensions = [{ id: 'object-type', values: ['Metric', 'Attribute'] }]

  it('passes an on-menu Iterates dimension + values', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateVocabulary(scen, platformMatrix, dimensions)).toEqual({ ok: true, failures: [] })
  })
  it('hard-fails an off-menu Iterates dimension id', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'not-a-dimension', values: ['Metric'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/not-a-dimension/)
  })
  it('hard-fails an on-menu dimension with an off-menu value', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Consolidation'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type = Consolidation/)
  })
})

describe('validateSpineCoverage', () => {
  const spine = {
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    interactions: [{ id: 'subtotal-x-hierarchy' }],
  }
  it('passes when every value + interaction maps to a scenario that PROVES the value or a justified disposition', () => {
    const scenarios = [{ title: 'Sort integer metric', steps: [{ action: 'sort an Integer metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'metric-data-type:Integer': 'Sort integer metric', 'subtotal-x-hierarchy': 'Subtotal inside hierarchical sort' }
    const spineWithDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithDisp, scenarios, mapping).ok).toBe(true)
  })
  it('fails an unmapped, undisposed value row', () => {
    const mapping = { 'metric-data-type:Integer': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML|subtotal-x-hierarchy/)
  })

  // Item 1: spec §4 requires unconfirmed/out-of-scope/deferred dispositions to
  // be JUSTIFIED (mirrors coveragePreservationAudit.mjs's `if (!row.reason)
  // failures.push('missing reason')`). A disposed row with no/empty reason
  // must fail — not silently count as covered.
  it('fails a disposed row with no reason (unjustified disposition), naming the row id and the missing reason', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithBadDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML' }] }
    const r = validateSpineCoverage(spineWithBadDisp, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
    expect(r.failures.join(' ')).toMatch(/reason/i)
  })

  it('fails a disposed row with an empty-string reason (unjustified disposition)', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithBadDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: '' }] }
    const r = validateSpineCoverage(spineWithBadDisp, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
    expect(r.failures.join(' ')).toMatch(/reason/i)
  })

  it('passes (as today) a disposed row alongside an enumerated value row', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithGoodDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithGoodDisp, scenarios, mapping).ok).toBe(true)
  })

  // Item 2: spec §4 / CONTEXT.md / the sidecar enum consistently use kebab-case
  // disposition keys (`out-of-scope`), not snake_case. Exact keys only — no
  // dual acceptance of `out_of_scope`.
  it('recognizes exactly the spec §4 kebab-case disposition key set', () => {
    expect(SPINE_DISPOSITION_KEYS).toEqual(['unconfirmed', 'out-of-scope', 'deferred'])
  })

  it('does NOT recognize the snake_case out_of_scope key (kebab-case out-of-scope only)', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithSnakeKey = { ...spine, out_of_scope: [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    const r = validateSpineCoverage(spineWithSnakeKey, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
  })

  it('recognizes the kebab-case out-of-scope key', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithKebabKey = { ...spine, 'out-of-scope': [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    expect(validateSpineCoverage(spineWithKebabKey, scenarios, mapping).ok).toBe(true)
  })
})

describe('validateSpineCoverage — per-value proof (item 003, ADR 0018)', () => {
  const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], interactions: [{ id: 'subtotal-x-hierarchy' }] }

  it('accepts a value row iterated by a live mapped scenario', () => {
    const scenarios = [{ title: 'Sort every object type', steps: [{ action: 'for each declared value, sort', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric', 'Attribute'] }] }]
    const mapping = { 'object-type:Metric': 'Sort every object type', 'object-type:Attribute': 'Sort every object type', 'subtotal-x-hierarchy': 'Sort every object type' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('accepts a value row enumerated (value named verbatim in a step) by a live mapped scenario', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'Sort Metric' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('REJECTS a mapped-but-undeclared value row with a distinct message', () => {
    const scenarios = [{ title: 'Sort something', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort something', 'object-type:Attribute': 'Sort something', 'subtotal-x-hierarchy': 'Sort something' }
    const r = validateSpineCoverage(spine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric.*Sort something.*neither names nor iterates/)
  })

  it('REJECTS a value row whose mapping title matches no live scenario (placeholder id-as-title)', () => {
    const mapping = { 'object-type:Metric': 'object-type:Metric', 'object-type:Attribute': 'object-type:Attribute', 'subtotal-x-hierarchy': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric/)
  })

  it('accepts a disposition row when the mapping fails to prove it (disposition rescues)', () => {
    const scenarios = [{ title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'subtotal-x-hierarchy': 'Sort Metric' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'legacy only' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })

  it('keeps interaction rows on the mapping-presence rule (no per-value proof required)', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'any placeholder title' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  // Review finding 2 (latent, item 003): per-value proof must be robust to duplicate
  // scenario titles. A naive `Map(scens.map(s => [s.title, s]))` keeps only the LAST
  // scenario with a given title (last-write-wins), so correctness would depend on Map
  // insertion order rather than on which same-titled scenario the mapping intended.
  // Both orderings below must accept the row — proof must come from ANY scenario
  // sharing the mapped title, not just whichever one happens to win the Map slot.
  it('accepts a value row proven by the SECOND of two identically-titled scenarios (the ordering last-write-wins would happen to pass)', () => {
    const scenarios = [
      { title: 'Sort duplicate', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort duplicate', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort duplicate', 'object-type:Attribute': 'x', 'subtotal-x-hierarchy': 'Sort duplicate' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'not needed' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })

  it('accepts a value row proven by the FIRST of two identically-titled scenarios (the mirror ordering last-write-wins would FAIL)', () => {
    const scenarios = [
      { title: 'Sort duplicate', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort duplicate', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort duplicate', 'object-type:Attribute': 'x', 'subtotal-x-hierarchy': 'Sort duplicate' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'not needed' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })
})
