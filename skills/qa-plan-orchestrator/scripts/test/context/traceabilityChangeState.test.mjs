import { describe, expect, it } from 'vitest'
import {
  hasStateColumn,
  mergedChangeIds,
  validateTraceabilityChangeStates,
  validateTraceabilityRowDistinctness,
} from '../../lib/context/traceabilityChangeState.mjs'

const HEADER = '| change_id | source | state | component | regression_oracle |'
const SEP = '| --- | --- | --- | --- | --- |'
const table = (...rows) => ['## GitHub Traceability', '', HEADER, SEP, ...rows].join('\n')

// The real BCIN-8194 pair: PR-16260 was cited as collapse evidence for a
// cross-surface fold while it was never merged, and its duplicate PR-16262
// carried the same string and did merge.
const MERGED = '| PR-16262 | pull_request | merged | productstrings 1193 | locale pass on the Workstation column |'
const OPEN = '| PR-16260 | pull_request | open | productstrings 1193 | re-check at test time whether this merged |'

describe('mergedChangeIds — only a landed change can prove anything about the product', () => {
  it('keeps merged ids and drops unmerged ones', () => {
    const ids = mergedChangeIds(table(MERGED, OPEN))
    expect([...ids]).toEqual(['PR-16262'])
  })

  it('falls back to EVERY id when the artifact has no state column', () => {
    // Legacy runs (every artifact written before this column existed) must keep
    // resolving. The resolver reads whatever is on disk; only what phase 1
    // WRITES is held to the new contract.
    const legacy = [
      '| change_id | source | component |', '| --- | --- | --- |',
      '| PR-16260 | pull_request | productstrings 1193 |',
      '| PR-16262 | pull_request | productstrings 1193 |',
    ].join('\n')
    expect(hasStateColumn(legacy)).toBe(false)
    expect([...mergedChangeIds(legacy)].sort()).toEqual(['PR-16260', 'PR-16262'])
  })

  it('is empty, not throwing, on an artifact with no table at all', () => {
    expect([...mergedChangeIds('')]).toEqual([])
  })
})

describe('validateTraceabilityChangeStates', () => {
  it('rejects a closed-unmerged row outright — abandoned code never shipped', () => {
    const closed = '| PR-999 | pull_request | closed | thing | oracle |'
    const { failures } = validateTraceabilityChangeStates(table(MERGED, closed))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('PR-999')
    expect(failures[0]).toMatch(/closed/)
  })

  it('accepts merged and open', () => {
    expect(validateTraceabilityChangeStates(table(MERGED, OPEN)).failures).toEqual([])
  })

  it('rejects an unknown state rather than guessing', () => {
    const bogus = '| PR-999 | pull_request | draft | thing | oracle |'
    const { failures } = validateTraceabilityChangeStates(table(bogus))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatch(/draft/)
  })

  it('requires the column on an artifact that has rows', () => {
    const stateless = [
      '| change_id | source | component |', '| --- | --- | --- |',
      '| PR-1 | pull_request | thing |',
    ].join('\n')
    const { failures } = validateTraceabilityChangeStates(stateless)
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatch(/state/)
  })

  it('is silent on an empty or header-only artifact', () => {
    expect(validateTraceabilityChangeStates('').failures).toEqual([])
    expect(validateTraceabilityChangeStates(table()).failures).toEqual([])
  })
})

describe('validateTraceabilityRowDistinctness — the PR-16224 defect', () => {
  // The 2026-07-28 run held ONE row reading `PR-16224 + PR-16279`, whose prose
  // described the PAIR. The repair split the cell per traceabilityRowContract's
  // rule and copied every other cell verbatim, producing a row that credits
  // PR-16224 with the rename PR-16279 actually performed. Identical non-id
  // cells across two rows is the mechanical signature of that split.
  it('flags two rows whose every non-id cell is byte-identical', () => {
    const a = '| PR-16224 | pull_request | merged | iOS 2718, key renamed | non-English pass |'
    const b = '| PR-16279 | pull_request | merged | iOS 2718, key renamed | non-English pass |'
    const { failures } = validateTraceabilityRowDistinctness(table(a, b))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('PR-16224')
    expect(failures[0]).toContain('PR-16279')
  })

  it('accepts two rows that differ anywhere outside the change_id', () => {
    const a = '| PR-16224 | pull_request | merged | iOS 2718 added as Email_Notification | non-English pass |'
    const b = '| PR-16279 | pull_request | merged | iOS 2718 key uppercased | non-English pass |'
    expect(validateTraceabilityRowDistinctness(table(a, b)).failures).toEqual([])
  })

  it('does not confuse two rows whose cells merely re-split the same text', () => {
    // A separator that can occur inside a cell would make ["a b","c"] and
    // ["a","b c"] one fingerprint. These two rows share no cell.
    const a = '| PR-1 | pull_request | merged | a b | c |'
    const b = '| PR-2 | pull_request | merged | a | b c |'
    expect(validateTraceabilityRowDistinctness(table(a, b)).failures).toEqual([])
  })

  it('does not flag one row against itself', () => {
    expect(validateTraceabilityRowDistinctness(table(MERGED)).failures).toEqual([])
  })

  it('reports a three-way duplicate once, naming all three', () => {
    const row = (id) => `| ${id} | pull_request | merged | same thing | same oracle |`
    const { failures } = validateTraceabilityRowDistinctness(table(row('PR-1'), row('PR-2'), row('PR-3')))
    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain('PR-1')
    expect(failures[0]).toContain('PR-3')
  })
})
