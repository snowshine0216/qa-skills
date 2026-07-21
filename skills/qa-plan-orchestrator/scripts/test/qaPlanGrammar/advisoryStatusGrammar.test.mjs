import { describe, it, expect } from 'vitest'
import {
  getAdvisorySection,
  getAdvisoryCheckpointSection,
  parseAdvisoryFindings,
  extractResolvedAdvisoryIds,
  extractBypassEntries,
  ADVISORY_TERMINAL,
  BLOCKING_TERMINAL,
} from '../../lib/qaPlanGrammar/advisoryStatusGrammar.mjs'

// Focused unit tests for the advisory-status-grammar leaf extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('getAdvisorySection', () => {
  it('prefers the current heading', () => {
    expect(getAdvisorySection('## Advisory Findings Resolution\nbody')).toBe('body')
  })

  it('falls back to the legacy heading', () => {
    expect(getAdvisorySection('## Non-Blocking Findings Resolution\nlegacy body')).toBe('legacy body')
  })
})

describe('getAdvisoryCheckpointSection', () => {
  it('extracts the advisory checkpoint section', () => {
    expect(getAdvisoryCheckpointSection('## Advisory Checkpoint Resolution\nrows')).toBe('rows')
  })
})

describe('parseAdvisoryFindings', () => {
  it('parses AF-* finding ids', () => {
    const content = '## Advisory Findings\n### AF-1 Something\n### AF-2 Other'
    expect(parseAdvisoryFindings(content)).toEqual([{ findingId: 'AF-1' }, { findingId: 'AF-2' }])
  })
})

describe('extractResolvedAdvisoryIds', () => {
  it('resolves an id with a terminal status', () => {
    const { resolved, failures } = extractResolvedAdvisoryIds('| AF-1 | summary | resolved |')
    expect(resolved.has('AF-1')).toBe(true)
    expect(failures).toEqual([])
  })

  it('requires reviewer id and reason for bypass-review', () => {
    const { resolved, failures } = extractResolvedAdvisoryIds('| AF-1 | summary | bypass-review |')
    expect(resolved.has('AF-1')).toBe(false)
    expect(failures[0]).toContain('reviewer ID and reason')
  })
})

describe('extractBypassEntries', () => {
  it('extracts a well-formed bypass-review entry', () => {
    const entries = extractBypassEntries('| AF-1 | summary | bypass-review | reviewer-x | because reasons |')
    expect(entries).toEqual([{ findingId: 'AF-1', reviewerId: 'reviewer-x', reason: 'because reasons' }])
  })
})

describe('ADVISORY_TERMINAL / BLOCKING_TERMINAL', () => {
  it('advisory terminal set includes bypass-review', () => {
    expect(ADVISORY_TERMINAL.has('bypass-review')).toBe(true)
  })

  it('blocking terminal set is exactly resolved/blocked', () => {
    expect([...BLOCKING_TERMINAL].sort()).toEqual(['blocked', 'resolved'])
  })
})
