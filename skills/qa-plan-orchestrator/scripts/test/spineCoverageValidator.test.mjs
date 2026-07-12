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
})

describe('validateSpineCoverage', () => {
  const spine = {
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    interactions: [{ id: 'subtotal-x-hierarchy' }],
  }
  it('passes when every value + interaction maps to a scenario or a justified disposition', () => {
    const mapping = { 'metric-data-type:Integer': 'Sort integer metric', 'subtotal-x-hierarchy': 'Subtotal inside hierarchical sort' }
    const spineWithDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithDisp, [], mapping).ok).toBe(true)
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

  it('passes (as today) a disposed row that carries a non-empty reason', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithGoodDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithGoodDisp, [], mapping).ok).toBe(true)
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
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithKebabKey = { ...spine, 'out-of-scope': [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    expect(validateSpineCoverage(spineWithKebabKey, [], mapping).ok).toBe(true)
  })
})
