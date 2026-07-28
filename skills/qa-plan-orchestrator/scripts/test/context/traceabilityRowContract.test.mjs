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
