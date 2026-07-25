// Item 4 (Gap 4) — capability crediting must prove CONSUMPTION IN CONTEXT.
//
// The defect: deriveCapabilityAccounting reported `used` when any spine
// dimension's ID matched a stanza id — never checking that the dimension cited
// or reproduced the article. `object-type` is simultaneously a taxonomy axis and
// an article stanza id, so a taxonomy-authored `object-type` dimension credited
// the article and vacuously satisfied the parity-evidence gate.
//
// A bare citation token is not enough either (that is spoofable by copying a
// token onto an unrelated dimension). Consumption requires all three:
//   token slug+stanza match  AND  dimension id ∈ {stanza id, per-axis expansion}
//   AND  emitted values are a non-empty SUBSET of that stanza's values.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { validateCapabilityProvenance } from '../../lib/capability/capabilityProvenance.mjs'

afterEach(() => vi.restoreAllMocks())

const SLUG = 'capability-matrix-advanced-sort'
const STANZAS = [
  { id: 'metric-data-type', values: ['Integer', 'Long', 'Float', 'Text', 'HTML'], axes: ['rows', 'columns'] },
  { id: 'platform-leg', values: ['Library-Report', 'BI-Web-Report', 'Workstation', 'Developer', 'old-Web'], axes: [] },
  { id: 'grid-metric-position', values: ['top', 'bottom'], axes: [] },
]
const run = (spine) => validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })

describe('rejects everything that does not prove consumption', () => {
  // The operator's spoof case — the first pin.
  it('REJECTS a copied token on an unrelated dimension (id mismatch, values not a subset)', () => {
    const { consumed, errors } = run({ dimensions: [{ id: 'unrelated-security-mode', values: ['fabricated'], source: `capability:${SLUG}#metric-data-type` }] })
    expect(consumed).toEqual([])
    expect(errors).toEqual([expect.objectContaining({ dimensionId: 'unrelated-security-mode', reason: expect.stringMatching(/id-mismatch/) })])
  })

  it('REJECTS a right-id dimension whose values are not a subset of the stanza values', () => {
    const { consumed, errors } = run({ dimensions: [{ id: 'metric-data-type-rows', values: ['Integer', 'Fabricated'], source: `capability:${SLUG}#metric-data-type` }] })
    expect(consumed).toEqual([])
    expect(errors[0].reason).toMatch(/values-not-subset/)
  })

  // The exact Gap 4 vacuous credit: a taxonomy-authored dimension whose id
  // happens to collide with a stanza id, carrying no citation at all.
  it('REJECTS a taxonomy-authored dimension that merely shares a stanza id (no token)', () => {
    const { consumed, errors } = run({ dimensions: [{ id: 'object-type', values: ['metric'], source: 'taxonomy backstop' }] })
    expect(consumed).toEqual([])
    expect(errors).toEqual([])
  })

  it.each([
    ['wrong-slug', { id: 'metric-data-type', values: ['Integer'], source: 'capability:capability-matrix-other#metric-data-type' }, /wrong-slug/],
    ['unknown-stanza', { id: 'metric-data-type', values: ['Integer'], source: `capability:${SLUG}#no-such-stanza` }, /unknown-stanza/],
    ['values-empty', { id: 'metric-data-type', values: [], source: `capability:${SLUG}#metric-data-type` }, /values-empty/],
    ['values-empty (absent values)', { id: 'metric-data-type', source: `capability:${SLUG}#metric-data-type` }, /values-empty/],
  ])('REJECTS %s', (_label, dim, reason) => {
    const { consumed, errors } = run({ dimensions: [dim] })
    expect(consumed).toEqual([])
    expect(errors[0].reason).toMatch(reason)
  })

  // A row is accepted or rejected atomically — a valid token does not launder an
  // invalid one on the same dimension.
  it('rejects a mixed valid/invalid token row atomically', () => {
    const { consumed, errors } = run({
      dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: `capability:${SLUG}#metric-data-type and capability:${SLUG}#no-such-stanza` }],
    })
    expect(consumed).toEqual([])
    expect(errors.some((e) => /unknown-stanza/.test(e.reason))).toBe(true)
  })

  it('never credits a value that was subtracted as unconfirmed upstream', () => {
    // `middle` is gone from the post-subtraction stanza, so citing it fails.
    const { consumed, errors } = run({ dimensions: [{ id: 'grid-metric-position', values: ['middle'], source: `capability:${SLUG}#grid-metric-position` }] })
    expect(consumed).toEqual([])
    expect(errors[0].reason).toMatch(/values-not-subset/)
  })
})

describe('accepts genuine consumption and returns the consumed PAIRS', () => {
  it('ACCEPTS a per-axis expansion with a value subset, returning the consumed pair', () => {
    const { consumed, errors } = run({ dimensions: [{ id: 'metric-data-type-rows', values: ['Integer', 'Text'], source: `capability:${SLUG}#metric-data-type (producthelp …)` }] })
    expect(errors).toEqual([])
    expect(consumed).toEqual([{ stanzaId: 'metric-data-type', dimensionId: 'metric-data-type-rows', values: ['Integer', 'Text'] }])
  })

  it('ACCEPTS the bare stanza id as the dimension id', () => {
    const { consumed } = run({ dimensions: [{ id: 'grid-metric-position', values: ['top'], source: `capability:${SLUG}#grid-metric-position` }] })
    expect(consumed).toEqual([{ stanzaId: 'grid-metric-position', dimensionId: 'grid-metric-position', values: ['top'] }])
  })

  it('maps platform provenance onto the platform stanza via the entry token', () => {
    const { consumed } = run({ platform_matrix: [{ token: 'Library-Report', provenance: `capability:${SLUG}#platform-leg` }] })
    expect(consumed).toEqual([{ stanzaId: 'platform-leg', dimensionId: 'platform:Library-Report', values: ['Library-Report'] }])
  })

  it('rejects a platform entry whose token is not a stanza value', () => {
    const { consumed, errors } = run({ platform_matrix: [{ token: 'Invented-Surface', provenance: `capability:${SLUG}#platform-leg` }] })
    expect(consumed).toEqual([])
    expect(errors[0].reason).toMatch(/values-not-subset/)
  })

  it('matches values case/whitespace-insensitively while preserving DISPLAY values', () => {
    const { consumed } = run({ dimensions: [{ id: 'metric-data-type', values: ['  integer '], source: `capability:${SLUG}#metric-data-type` }] })
    expect(consumed).toEqual([{ stanzaId: 'metric-data-type', dimensionId: 'metric-data-type', values: ['  integer '] }])
  })

  it('dedupes duplicate tokens so they cannot inflate consumed rows', () => {
    const { consumed } = run({
      dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: `capability:${SLUG}#metric-data-type capability:${SLUG}#metric-data-type` }],
    })
    expect(consumed).toHaveLength(1)
  })

  it('credits dimensions and platform entries together over the full spine', () => {
    const { consumed, errors } = run({
      dimensions: [{ id: 'metric-data-type-columns', values: ['HTML'], source: `capability:${SLUG}#metric-data-type` }],
      platform_matrix: [{ token: 'Workstation', provenance: `capability:${SLUG}#platform-leg` }],
    })
    expect(errors).toEqual([])
    expect(consumed).toHaveLength(2)
  })
})

describe('shape + purity', () => {
  it.each([
    ['an empty spine', {}],
    ['a null spine', null],
    ['a spine with no tokens anywhere', { dimensions: [{ id: 'x', values: ['v'], source: 'figma' }] }],
  ])('returns no consumed rows and no errors for %s', (_label, spine) => {
    expect(validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })).toEqual({ consumed: [], errors: [] })
  })

  it('returns no consumed rows when there is no slug (the lane is gated off)', () => {
    expect(validateCapabilityProvenance({ spine: { dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: `capability:${SLUG}#metric-data-type` }] }, slug: null, stanzas: STANZAS }))
      .toEqual({ consumed: [], errors: [] })
  })

  it('is pure — never logs, never mutates the spine', () => {
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const spine = Object.freeze({ dimensions: Object.freeze([Object.freeze({ id: 'metric-data-type', values: Object.freeze(['Integer']), source: `capability:${SLUG}#metric-data-type` })]) })
    expect(run(spine).consumed).toHaveLength(1)
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})

// BCIN-8194 follow-up: dimensions[].values[] entries are bare strings (legacy)
// OR value-metadata objects (coverageSpine.mjs, Task 4B — role/equivalence
// fields). carryingRows passed d.values straight through, so checkRow's
// `normalizeValue(v)` stringified any rich object to the literal
// "[object Object]" -> "objectobject" — never a genuine stanza-value match —
// so checkRow rejected EVERY rich-object-shaped row at `values-not-subset`,
// regardless of whether the underlying value was actually on the stanza menu.
// (dedupeConsumed's own `values.map(normalizeValue)` key-building has the same
// coercion shape, but is unreachable via this path: a rejected row never
// reaches `consumed`, so dedupeConsumed never sees a rich-object value pre-fix
// either way.)
describe('rich value-metadata objects (Task 4B shape) — spineValueString unwrapping', () => {
  it('ACCEPTS a rich-object-shaped dimension value that is a genuine subset of the stanza (not rejected as values-empty/values-not-subset)', () => {
    const { consumed, errors } = run({
      dimensions: [{
        id: 'metric-data-type',
        values: [{ value: 'Integer', role: 'representative', reason: 'default' }],
        source: `capability:${SLUG}#metric-data-type`,
      }],
    })
    expect(errors).toEqual([])
    expect(consumed).toEqual([{ stanzaId: 'metric-data-type', dimensionId: 'metric-data-type', values: ['Integer'] }])
  })

  it('still REJECTS a genuinely off-stanza rich-object value (values-not-subset) — the unwrap does not vacuously accept everything', () => {
    const { consumed, errors } = run({
      dimensions: [{
        id: 'metric-data-type',
        values: [{ value: 'Fabricated', role: 'representative' }],
        source: `capability:${SLUG}#metric-data-type`,
      }],
    })
    expect(consumed).toEqual([])
    expect(errors[0].reason).toMatch(/values-not-subset/)
  })

  it('recognizes two DIFFERENT rich-object-shaped values on the same dimension id as two distinct consumed rows (not merged/dropped)', () => {
    const { consumed, errors } = run({
      dimensions: [
        { id: 'metric-data-type', values: [{ value: 'Integer', role: 'representative' }], source: `capability:${SLUG}#metric-data-type` },
        { id: 'metric-data-type', values: [{ value: 'Long', role: 'representative' }], source: `capability:${SLUG}#metric-data-type` },
      ],
    })
    expect(errors).toEqual([])
    expect(consumed).toEqual(expect.arrayContaining([
      { stanzaId: 'metric-data-type', dimensionId: 'metric-data-type', values: ['Integer'] },
      { stanzaId: 'metric-data-type', dimensionId: 'metric-data-type', values: ['Long'] },
    ]))
    expect(consumed).toHaveLength(2)
  })
})
