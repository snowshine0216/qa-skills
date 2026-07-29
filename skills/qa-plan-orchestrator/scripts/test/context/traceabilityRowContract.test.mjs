// Mirrored leaf test for scripts/lib/context/traceabilityRowContract.mjs.
//
// BCIN-8194 backtest fix 1. `context/github_traceability_BCIN-8194.md` line 36
// held the literal cell `PR-16224 + PR-16279`. The phase-1 contract says one
// row per matched change with `change_id` exactly as it appears in GitHub, so
// the combined cell made BOTH ids unresolvable against the frozen evidence
// inventory — and the spine's `evidence_ids: ["PR-16224"]` then failed the
// phase-5a fixture-feasibility gate THREE PHASES DOWNSTREAM, naming the spine
// value rather than the traceability row that caused it. These cases pin the
// rejection at phase 1, where the cause is still visible.
import { describe, it, expect } from 'vitest'
import { validateTraceabilityChangeIdCells } from '../../lib/context/traceabilityRowContract.mjs'

const table = (...changeIdCells) => [
  '## GitHub Traceability',
  '',
  '| change_id | source | component |',
  '| --- | --- | --- |',
  ...changeIdCells.map((cell) => `| ${cell} | pull_request | grid |`),
  '',
].join('\n')

describe('validateTraceabilityChangeIdCells — one id per row', () => {
  it('accepts a table whose every change_id cell holds exactly one id', () => {
    const { failures } = validateTraceabilityChangeIdCells(table('PR-16224', 'PR-16279', 'a1b2c3d'))
    expect(failures).toEqual([])
  })

  it('rejects the exact BCIN-8194 cell — two PR ids joined by a plus', () => {
    const { failures } = validateTraceabilityChangeIdCells(table('PR-16224 + PR-16279'))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('PR-16224 + PR-16279')
    expect(failures[0]).toContain('exactly one')
    // The failure must name BOTH ids, so the operator can split the row without
    // re-reading the artifact.
    expect(failures[0]).toContain('PR-16224')
    expect(failures[0]).toContain('PR-16279')
  })

  it.each([
    ['comma-separated', 'PR-16224, PR-16279'],
    ['prose-joined', 'PR-16224 and PR-16279'],
    ['slash-separated', 'PR-16224/PR-16279'],
    ['two short SHAs', 'a1b2c3d f4e5d6c'],
    ['a PR plus a SHA', 'PR-16224 (a1b2c3d)'],
  ])('rejects a multi-id change_id cell (%s)', (_label, cell) => {
    const { failures } = validateTraceabilityChangeIdCells(table(cell))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain(cell)
  })

  it('reports every offending row, not just the first', () => {
    const { failures } = validateTraceabilityChangeIdCells(
      table('PR-1 + PR-2', 'PR-3', 'PR-4, PR-5')
    )
    expect(failures).toHaveLength(2)
  })

  it('leaves a single-id cell alone even when it carries surrounding prose', () => {
    // The rule is "one id", not "no other words" — a `commit abc1234` cell is a
    // single change and must not be rejected.
    const { failures } = validateTraceabilityChangeIdCells(table('commit a1b2c3d'))
    expect(failures).toEqual([])
  })

  it('is silent on the legitimately-empty artifact (header only, no rows)', () => {
    const { failures } = validateTraceabilityChangeIdCells(
      '## GitHub Traceability\n\n_no matching changes found_\n'
    )
    expect(failures).toEqual([])
  })

  it('is silent on an empty / absent artifact', () => {
    expect(validateTraceabilityChangeIdCells('').failures).toEqual([])
    expect(validateTraceabilityChangeIdCells(null).failures).toEqual([])
    expect(validateTraceabilityChangeIdCells(undefined).failures).toEqual([])
  })

  it('does not read the header or separator rows as change_id cells', () => {
    const { failures } = validateTraceabilityChangeIdCells(table())
    expect(failures).toEqual([])
  })

  it('does not reject an em-dash placeholder cell', () => {
    const { failures } = validateTraceabilityChangeIdCells(table('—'))
    expect(failures).toEqual([])
  })
})

// Adversarial pre-landing review (A3). The first cut counted raw token matches,
// so three shapes that name exactly ONE change were rejected — and a
// false-positive gate that halts a healthy run at phase 1 is as costly as the
// defect it was built to catch. All three are real artifact spellings.
describe('validateTraceabilityChangeIdCells — one change written several ways is still one change', () => {
  it('does not reject a cell repeating the SAME id', () => {
    const { failures } = validateTraceabilityChangeIdCells(table('PR-16224, backport PR-16224'))
    expect(failures).toEqual([])
  })

  it('does not read a date or build number as a second id', () => {
    expect(validateTraceabilityChangeIdCells(table('PR-16224 merged 20260714')).failures).toEqual([])
    expect(validateTraceabilityChangeIdCells(table('PR-16224 (build 20260714.1)')).failures).toEqual([])
  })

  it('does not reject a GitHub-verbatim link whose short SHA prefixes the full one', () => {
    const cell = '[a1b2c3d](https://github.com/o/r/commit/a1b2c3d4e5f67890)'
    expect(validateTraceabilityChangeIdCells(table(cell)).failures).toEqual([])
  })

  it('still rejects two genuinely distinct ids', () => {
    expect(validateTraceabilityChangeIdCells(table('PR-16224 + PR-16279')).failures).toHaveLength(1)
    expect(validateTraceabilityChangeIdCells(table('a1b2c3d f4e5d6c')).failures).toHaveLength(1)
  })

  it('rejects a PR paired with a separate commit SHA — downstream the whole cell is the id, so neither resolves', () => {
    const { failures } = validateTraceabilityChangeIdCells(table('PR-16224 (a1b2c3d)'))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatch(/exactly one change id/)
  })
})

// Pre-landing code review (P1, false NEGATIVE). The first cut only recognised
// fully-prefixed ids, so the defect's own shape slipped through whenever the
// second id was written bare — `PR-16224 + 16279` scored one token and
// `16224 + 16279` scored none. Both are exactly what this gate exists to catch.
describe('validateTraceabilityChangeIdCells — a bare second id is still a second id', () => {
  it.each([
    ['PR then bare', 'PR-16224 + 16279'],
    ['both bare', '16224 + 16279'],
    ['comma-joined bare', 'PR-16224, 16279'],
    ['slash-joined bare', '16224/16279'],
  ])('rejects a multi-id cell whose second id is unprefixed (%s)', (_label, cell) => {
    expect(validateTraceabilityChangeIdCells(table(cell)).failures).toHaveLength(1)
  })

  it('accepts a single bare id — one number is one change', () => {
    expect(validateTraceabilityChangeIdCells(table('16224')).failures).toEqual([])
  })

  it('does not read a trailing date as a joined second id (no separator)', () => {
    expect(validateTraceabilityChangeIdCells(table('PR-16224 merged 20260714')).failures).toEqual([])
  })
})
