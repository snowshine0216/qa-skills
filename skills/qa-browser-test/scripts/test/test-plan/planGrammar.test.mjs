import { describe, it, expect } from 'vitest'
import {
  parseIteratesLine, parseMatrixLine, collectDeclarationDiagnostics,
  isCapabilityAnnotationLine, parseFixtureLine, parseProvidesLine, parseRequiresLine,
} from '../../lib/test-plan/planGrammar.mjs'

describe('parseIteratesLine', () => {
  it('splits dimension and values on the first "=", trimming each value', () => {
    expect(parseIteratesLine('Iterates: metric-data-type = Date; String; Char')).toEqual({
      dimension: 'metric-data-type',
      values: ['Date', 'String', 'Char'],
    })
  })

  it('returns null when the line has no "="', () => {
    expect(parseIteratesLine('Iterates: bad')).toBeNull()
  })
})

describe('parseMatrixLine', () => {
  it('parses "surface/mode; surface/mode" pairs, splitting only on the first "/"', () => {
    expect(parseMatrixLine('Applies to: Library-Report/authoring; BIWeb-Dashboard/consumption')).toEqual([
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'BIWeb-Dashboard', mode: 'consumption' },
    ])
  })
})

describe('collectDeclarationDiagnostics', () => {
  it('flags a malformed Iterates leaf (zero values) with its 1-indexed line number', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Iterates: x =',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toContainEqual({ line: 5, kind: 'malformed_iterates', text: 'Iterates: x =' })
  })

  it('flags a matrix line that repeats the same surface/mode tuple', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Applies to: Library-Report/authoring; Library-Report/authoring',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toContainEqual({
      line: 5,
      kind: 'duplicate_matrix_tuple',
      text: 'Applies to: Library-Report/authoring; Library-Report/authoring',
    })
  })

  it('finds both issues, each at its own line, in a single plan', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario A <P1>',
      '            - Iterates: x =',
      '            - Step',
      '                - Result',
      '        - Scenario B <P2>',
      '            - Applies to: Library-Report/authoring; Library-Report/authoring',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toEqual([
      { line: 5, kind: 'malformed_iterates', text: 'Iterates: x =' },
      {
        line: 9,
        kind: 'duplicate_matrix_tuple',
        text: 'Applies to: Library-Report/authoring; Library-Report/authoring',
      },
    ])
  })

  it('flags a matrix tuple missing its "/" as malformed_matrix', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Applies to: Library-Report',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toEqual([{ line: 5, kind: 'malformed_matrix', text: 'Applies to: Library-Report' }])
  })

  it('flags a stray ";;" in an Iterates value list as empty_member (parse still succeeds)', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Iterates: dim = A;;B',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toEqual([{ line: 5, kind: 'empty_member', text: 'Iterates: dim = A;;B' }])
  })

  it('flags a stray ";;" in a matrix line as empty_member', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Applies to: Library-Report/authoring;;BIWeb-Dashboard/consumption',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    expect(diagnostics).toEqual([{
      line: 5,
      kind: 'empty_member',
      text: 'Applies to: Library-Report/authoring;;BIWeb-Dashboard/consumption',
    }])
  })

  it('emits multiple diagnostic kinds for one line that is malformed, empty-member, and a duplicate tuple', () => {
    // Trailing ";" is the stray-member trigger (a bare "Library-Report; Library-Report"
    // has no empty raw part — hasEmptyMember needs an actual blank segment). Both tuples
    // also lack "/" (malformed_matrix) and collide on the same surface/mode key
    // (duplicate_matrix_tuple), so this single line locks in all three diagnostic kinds
    // co-occurring for one line — the multi-kind-per-line contract Tasks 2/3/5 rely on.
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Applies to: Library-Report; Library-Report;',
      '            - Step',
      '                - Result',
    ].join('\n')

    const diagnostics = collectDeclarationDiagnostics(plan)
    const text = 'Applies to: Library-Report; Library-Report;'
    expect(diagnostics).toEqual([
      { line: 5, kind: 'malformed_matrix', text },
      { line: 5, kind: 'empty_member', text },
      { line: 5, kind: 'duplicate_matrix_tuple', text },
    ])
  })

  it('returns [] for a plan with no declaration lines', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')

    expect(collectDeclarationDiagnostics(plan)).toEqual([])
  })

  it('returns [] for empty input', () => {
    expect(collectDeclarationDiagnostics('')).toEqual([])
  })
})

// Task 2 (upstream fixture capability grammar, B1/B2): planGrammar.mjs must
// RECOGNIZE the three capability annotation forms and DELEGATE their actual
// parsing to lib/fixture-capabilities.mjs — never reimplement the grammar.
// These tests pin that the re-exports are the real thing (not stubs/copies)
// by exercising the exact behaviors lib/tests/fixture-capabilities.test.mjs
// pins upstream.
describe('capability annotation recognition + delegation (Fixture: / Provides: / Requires:)', () => {
  it('isCapabilityAnnotationLine recognizes all three forms and rejects plain text', () => {
    expect(isCapabilityAnnotationLine('Fixture: FX_ColumnAxis')).toBe(true)
    expect(isCapabilityAnnotationLine('Provides fixture capabilities: column-axis')).toBe(true)
    expect(isCapabilityAnnotationLine('Requires fixture capabilities: column-axis')).toBe(true)
    expect(isCapabilityAnnotationLine('Open the sort dialog')).toBe(false)
  })

  it('parseFixtureLine delegates to lib/fixture-capabilities.mjs (tolerates bullet + pipe decoration)', () => {
    expect(parseFixtureLine('- Fixture: FX_ColumnAxis')).toEqual({ name: 'FX_ColumnAxis' })
    expect(parseFixtureLine('Not a fixture line')).toBeNull()
  })

  it('parseProvidesLine delegates flag + numeric axis-cardinality token parsing', () => {
    expect(parseProvidesLine('Provides fixture capabilities: column-axis; axis-cardinality=2')).toEqual({
      capabilities: [{ token: 'column-axis' }, { token: 'axis-cardinality', value: 2 }],
    })
  })

  it('parseRequiresLine delegates bare-flag and ">=" floor token parsing', () => {
    expect(parseRequiresLine('Requires fixture capabilities: column-axis; axis-cardinality>=2')).toEqual({
      requirements: [
        { token: 'column-axis', op: '=' },
        { token: 'axis-cardinality', op: '>=', value: 2 },
      ],
    })
  })
})
