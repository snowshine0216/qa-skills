import { describe, expect, it } from 'vitest'
import {
  parseFixtureLine,
  parseProvidesLine,
  parseRequiresLine,
  isCapabilityAnnotationLine,
  satisfiesRequirements,
  explicitAxisCardinality,
  collectCapabilityDiagnostics,
} from '../fixture-capabilities.mjs'

describe('parseFixtureLine', () => {
  it('parses a bare Fixture line', () => {
    expect(parseFixtureLine('Fixture: FX_Sales')).toEqual({ name: 'FX_Sales' })
  })

  it('tolerates a leading "-" list marker', () => {
    expect(parseFixtureLine('- Fixture: FX_Sales')).toEqual({ name: 'FX_Sales' })
  })

  it('tolerates a leading "*" list marker', () => {
    expect(parseFixtureLine('* Fixture: FX_Sales')).toEqual({ name: 'FX_Sales' })
  })

  it('tolerates markdown table-cell pipe context', () => {
    expect(parseFixtureLine('| Fixture: FX_Sales |')).toEqual({ name: 'FX_Sales' })
  })

  it('tolerates surrounding whitespace', () => {
    expect(parseFixtureLine('   Fixture: FX_Sales   ')).toEqual({ name: 'FX_Sales' })
  })

  it('tolerates a list marker combined with table-cell pipes', () => {
    expect(parseFixtureLine('| - Fixture: FX_Sales |')).toEqual({ name: 'FX_Sales' })
  })

  it('returns null when the anchor is missing', () => {
    expect(parseFixtureLine('Fixture FX_Sales')).toBeNull()
  })

  it('returns null for an unrelated line', () => {
    expect(parseFixtureLine('Some other text')).toBeNull()
  })

  it('returns null when the name is empty', () => {
    expect(parseFixtureLine('Fixture:')).toBeNull()
    expect(parseFixtureLine('Fixture:    ')).toBeNull()
  })
})

describe('parseProvidesLine', () => {
  it('parses mixed flag and numeric tokens', () => {
    expect(parseProvidesLine('Provides fixture capabilities: column-axis; axis-cardinality=2; attribute-on-column-axis'))
      .toEqual({
        capabilities: [
          { token: 'column-axis' },
          { token: 'axis-cardinality', value: 2 },
          { token: 'attribute-on-column-axis' },
        ],
      })
  })

  it('is whitespace-tolerant around tokens and the anchor', () => {
    expect(parseProvidesLine('Provides fixture capabilities:   column-axis  ;  axis-cardinality=2  '))
      .toEqual({ capabilities: [{ token: 'column-axis' }, { token: 'axis-cardinality', value: 2 }] })
  })

  it('tolerates a leading list marker', () => {
    expect(parseProvidesLine('- Provides fixture capabilities: column-axis'))
      .toEqual({ capabilities: [{ token: 'column-axis' }] })
  })

  it('tolerates table-cell pipe context', () => {
    expect(parseProvidesLine('| Provides fixture capabilities: column-axis |'))
      .toEqual({ capabilities: [{ token: 'column-axis' }] })
  })

  it('returns null when the anchor is missing', () => {
    expect(parseProvidesLine('Provides capabilities: column-axis')).toBeNull()
  })

  it('drops a non-numeric axis-cardinality value rather than throwing', () => {
    expect(parseProvidesLine('Provides fixture capabilities: axis-cardinality=x')).toEqual({ capabilities: [] })
  })

  it('drops a non-numeric-token-with-value ("foo=3") rather than throwing', () => {
    expect(parseProvidesLine('Provides fixture capabilities: foo=3')).toEqual({ capabilities: [] })
  })

  it('drops a bare axis-cardinality flag (numeric-only token used without a value)', () => {
    expect(parseProvidesLine('Provides fixture capabilities: axis-cardinality')).toEqual({ capabilities: [] })
  })

  it('drops ">=" used on a Provides line (that is the Requires floor operator)', () => {
    expect(parseProvidesLine('Provides fixture capabilities: axis-cardinality>=2')).toEqual({ capabilities: [] })
  })

  it('keeps well-formed tokens alongside a dropped malformed one', () => {
    expect(parseProvidesLine('Provides fixture capabilities: column-axis; axis-cardinality=x'))
      .toEqual({ capabilities: [{ token: 'column-axis' }] })
  })
})

describe('parseRequiresLine', () => {
  it('parses a bare flag and a numeric floor', () => {
    expect(parseRequiresLine('Requires fixture capabilities: column-axis; axis-cardinality>=2')).toEqual({
      requirements: [
        { token: 'column-axis', op: '=' },
        { token: 'axis-cardinality', op: '>=', value: 2 },
      ],
    })
  })

  it('is whitespace-tolerant', () => {
    expect(parseRequiresLine('Requires fixture capabilities:   column-axis  ;  axis-cardinality>=2  ')).toEqual({
      requirements: [
        { token: 'column-axis', op: '=' },
        { token: 'axis-cardinality', op: '>=', value: 2 },
      ],
    })
  })

  it('tolerates a leading list marker and table-cell pipes', () => {
    expect(parseRequiresLine('- Requires fixture capabilities: column-axis'))
      .toEqual({ requirements: [{ token: 'column-axis', op: '=' }] })
    expect(parseRequiresLine('| Requires fixture capabilities: column-axis |'))
      .toEqual({ requirements: [{ token: 'column-axis', op: '=' }] })
  })

  it('returns null when the anchor is missing', () => {
    expect(parseRequiresLine('Requires capabilities: column-axis')).toBeNull()
  })

  it('drops a non-numeric floor rather than throwing', () => {
    expect(parseRequiresLine('Requires fixture capabilities: axis-cardinality>=x')).toEqual({ requirements: [] })
  })

  it('drops "=" used on a Requires line (only ">=" carries a numeric value there)', () => {
    expect(parseRequiresLine('Requires fixture capabilities: axis-cardinality=2')).toEqual({ requirements: [] })
  })

  it('drops a bare axis-cardinality flag (numeric-only token used without an operator)', () => {
    expect(parseRequiresLine('Requires fixture capabilities: axis-cardinality')).toEqual({ requirements: [] })
  })

  it('drops ">=" used on a non-axis-cardinality token', () => {
    expect(parseRequiresLine('Requires fixture capabilities: column-axis>=2')).toEqual({ requirements: [] })
  })
})

describe('isCapabilityAnnotationLine', () => {
  it('is true for all three annotation forms, decorated or plain', () => {
    expect(isCapabilityAnnotationLine('Fixture: FX_Sales')).toBe(true)
    expect(isCapabilityAnnotationLine('- Provides fixture capabilities: column-axis')).toBe(true)
    expect(isCapabilityAnnotationLine('| Requires fixture capabilities: column-axis |')).toBe(true)
  })

  it('is false for unrelated text', () => {
    expect(isCapabilityAnnotationLine('Just a plain step')).toBe(false)
    expect(isCapabilityAnnotationLine('')).toBe(false)
  })
})

describe('explicitAxisCardinality', () => {
  it('returns null when no explicit axis-cardinality capability is present', () => {
    expect(explicitAxisCardinality({ capabilities: [{ token: 'column-axis' }] })).toBeNull()
    expect(explicitAxisCardinality({ capabilities: [] })).toBeNull()
  })

  it('returns the numeric value when present', () => {
    expect(explicitAxisCardinality({ capabilities: [{ token: 'axis-cardinality', value: 2 }] })).toBe(2)
  })

  it('resolves CONFLICTING explicit values to unknown, never to an arbitrary winner', () => {
    // First-wins let a misattributed value decide a deterministic gate. An
    // author who omits one fixture's `Fixture:` line makes the next fixture's
    // Provides attach to the previous name, so one entry ends up holding both
    // cardinalities; picking either one is a guess, and a guess must never
    // produce a deterministic failure. Unknown routes to the reviewer instead.
    expect(explicitAxisCardinality({
      capabilities: [{ token: 'axis-cardinality', value: 1 }, { token: 'axis-cardinality', value: 2 }],
    })).toBeNull()
  })

  it('still resolves a repeated but AGREEING explicit value', () => {
    expect(explicitAxisCardinality({
      capabilities: [{ token: 'axis-cardinality', value: 3 }, { token: 'axis-cardinality', value: 3 }],
    })).toBe(3)
  })
})

describe('satisfiesRequirements', () => {
  it('is ok when a required flag is present', () => {
    const provides = { capabilities: [{ token: 'column-axis' }] }
    const requires = { requirements: [{ token: 'column-axis', op: '=' }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({ ok: true, unmet: [] })
  })

  it('reports reason "absent" when a required flag is missing', () => {
    const provides = { capabilities: [] }
    const requires = { requirements: [{ token: 'column-axis', op: '=' }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({
      ok: false,
      unmet: [{ token: 'column-axis', reason: 'absent' }],
    })
  })

  it('reports reason "below" when explicit cardinality is under the floor', () => {
    const provides = { capabilities: [{ token: 'axis-cardinality', value: 1 }] }
    const requires = { requirements: [{ token: 'axis-cardinality', op: '>=', value: 2 }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({
      ok: false,
      unmet: [{ token: 'axis-cardinality', reason: 'below' }],
    })
  })

  it('is ok when explicit cardinality equals the floor', () => {
    const provides = { capabilities: [{ token: 'axis-cardinality', value: 2 }] }
    const requires = { requirements: [{ token: 'axis-cardinality', op: '>=', value: 2 }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({ ok: true, unmet: [] })
  })

  it('is ok when explicit cardinality exceeds the floor', () => {
    const provides = { capabilities: [{ token: 'axis-cardinality', value: 3 }] }
    const requires = { requirements: [{ token: 'axis-cardinality', op: '>=', value: 2 }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({ ok: true, unmet: [] })
  })

  it('reports reason "unknown", distinct from "below", when cardinality is never declared', () => {
    const provides = { capabilities: [{ token: 'column-axis' }] }
    const requires = { requirements: [{ token: 'axis-cardinality', op: '>=', value: 2 }] }
    expect(satisfiesRequirements(provides, requires)).toEqual({
      ok: false,
      unmet: [{ token: 'axis-cardinality', reason: 'unknown' }],
    })
  })

  it('collects unmet entries for multiple failing requirements, alongside met ones', () => {
    const provides = { capabilities: [{ token: 'column-axis' }] }
    const requires = {
      requirements: [
        { token: 'column-axis', op: '=' },
        { token: 'attribute-on-column-axis', op: '=' },
        { token: 'axis-cardinality', op: '>=', value: 2 },
      ],
    }
    expect(satisfiesRequirements(provides, requires)).toEqual({
      ok: false,
      unmet: [
        { token: 'attribute-on-column-axis', reason: 'absent' },
        { token: 'axis-cardinality', reason: 'unknown' },
      ],
    })
  })

  it('treats missing provides/requires objects as empty', () => {
    expect(satisfiesRequirements(undefined, undefined)).toEqual({ ok: true, unmet: [] })
  })
})

describe('collectCapabilityDiagnostics', () => {
  it('flags a non-numeric axis-cardinality value as malformed_capability', () => {
    const diagnostics = collectCapabilityDiagnostics(['Provides fixture capabilities: axis-cardinality=x'])
    expect(diagnostics).toEqual([{ line: 1, code: 'malformed_capability' }])
  })

  it('flags a non-numeric-token-with-value as malformed_capability', () => {
    const diagnostics = collectCapabilityDiagnostics(['Provides fixture capabilities: foo=3'])
    expect(diagnostics).toEqual([{ line: 1, code: 'malformed_capability' }])
  })

  it('flags ">=" used on a Provides line as malformed_capability', () => {
    const diagnostics = collectCapabilityDiagnostics(['Provides fixture capabilities: axis-cardinality>=2'])
    expect(diagnostics).toEqual([{ line: 1, code: 'malformed_capability' }])
  })

  it('flags "=" used on a Requires line as malformed_capability', () => {
    const diagnostics = collectCapabilityDiagnostics(['Requires fixture capabilities: axis-cardinality=2'])
    expect(diagnostics).toEqual([{ line: 1, code: 'malformed_capability' }])
  })

  it('flags a duplicated flag token as duplicate_capability', () => {
    const diagnostics = collectCapabilityDiagnostics(['Provides fixture capabilities: column-axis; column-axis'])
    expect(diagnostics).toEqual([{ line: 1, code: 'duplicate_capability' }])
  })

  it('flags a duplicated identical axis-cardinality value as duplicate_capability, not conflicting', () => {
    const diagnostics = collectCapabilityDiagnostics([
      'Provides fixture capabilities: axis-cardinality=2; axis-cardinality=2',
    ])
    expect(diagnostics).toEqual([{ line: 1, code: 'duplicate_capability' }])
  })

  it('flags conflicting axis-cardinality=1 and axis-cardinality=2 as conflicting_cardinality', () => {
    const diagnostics = collectCapabilityDiagnostics([
      'Provides fixture capabilities: axis-cardinality=1; axis-cardinality=2',
    ])
    expect(diagnostics).toEqual([{ line: 1, code: 'conflicting_cardinality' }])
  })

  it('flags at most one malformed_capability per line, even with 3 offending tokens', () => {
    const diagnostics = collectCapabilityDiagnostics([
      'Requires fixture capabilities: axis-cardinality=2; foo>=3; bar=1',
    ])
    expect(diagnostics).toEqual([{ line: 1, code: 'malformed_capability' }])
  })

  it('flags one malformed_capability and one conflicting_cardinality, not three, when both occur on a line', () => {
    const diagnostics = collectCapabilityDiagnostics([
      'Provides fixture capabilities: foo=3; axis-cardinality=1; axis-cardinality=2',
    ])
    expect(diagnostics).toEqual([
      { line: 1, code: 'malformed_capability' },
      { line: 1, code: 'conflicting_cardinality' },
    ])
  })

  it('suppresses duplicate_capability in favor of conflicting_cardinality across 3+ occurrences', () => {
    const diagnostics = collectCapabilityDiagnostics([
      'Provides fixture capabilities: axis-cardinality=1; axis-cardinality=2; axis-cardinality=1',
    ])
    expect(diagnostics).toEqual([{ line: 1, code: 'conflicting_cardinality' }])
  })

  it('flags a malformed_fixture for a Fixture line with an empty name', () => {
    expect(collectCapabilityDiagnostics(['Fixture:'])).toEqual([{ line: 1, code: 'malformed_fixture' }])
    expect(collectCapabilityDiagnostics(['Fixture:   '])).toEqual([{ line: 1, code: 'malformed_fixture' }])
  })

  it('returns [] for a clean Provides/Requires line', () => {
    expect(collectCapabilityDiagnostics(['Provides fixture capabilities: column-axis'])).toEqual([])
    expect(collectCapabilityDiagnostics(['Requires fixture capabilities: column-axis; axis-cardinality>=2'])).toEqual([])
  })

  it('returns [] for a Fixture line (no capability tokens to validate)', () => {
    expect(collectCapabilityDiagnostics(['Fixture: FX_Sales'])).toEqual([])
  })

  it('returns [] for empty input', () => {
    expect(collectCapabilityDiagnostics([])).toEqual([])
    expect(collectCapabilityDiagnostics('')).toEqual([])
  })

  it('accepts a full multi-line string, reporting 1-indexed line numbers', () => {
    const text = [
      'Fixture: FX_Sales',
      'Provides fixture capabilities: axis-cardinality=1; axis-cardinality=2',
    ].join('\n')
    expect(collectCapabilityDiagnostics(text)).toEqual([{ line: 2, code: 'conflicting_cardinality' }])
  })

  it('accepts an array of already-split lines, reporting each at its own 1-indexed position', () => {
    const lines = [
      'Fixture: FX_Sales',
      'Provides fixture capabilities: column-axis',
      'Requires fixture capabilities: axis-cardinality=2',
    ]
    expect(collectCapabilityDiagnostics(lines)).toEqual([{ line: 3, code: 'malformed_capability' }])
  })
})
