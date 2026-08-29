import { describe, it, expect } from 'vitest'
import { selectEvidenceSourcesToRedispatch } from '../../lib/refine/evidenceRedispatchPolicy.mjs'

const LIVE = { generator: 'simplified' }
const COMP = { generator: 'comprehensive' }
const FROZEN = { frozenBound: true, generator: 'simplified' }

const available = (update_marker = '2026-07-01T00:00:00.000Z') => ({
  status: 'available', update_marker,
})
const empty = (update_marker = '2026-07-01T00:00:00.000Z') => ({
  status: 'legitimately_empty', update_marker,
})
const unavailable = (update_marker = null) => ({
  status: 'unavailable', update_marker,
})
const preImpl = { status: 'pre_implementation', update_marker: null }

describe('selectEvidenceSourcesToRedispatch', () => {
  it('returns [] for a missing or empty evidence state document rather than throwing', () => {
    expect(selectEvidenceSourcesToRedispatch(null)).toEqual([])
    expect(selectEvidenceSourcesToRedispatch({})).toEqual([])
    expect(selectEvidenceSourcesToRedispatch({ sources: {} })).toEqual([])
    expect(selectEvidenceSourcesToRedispatch({ sources: {} }, {}, LIVE)).toEqual([])
    expect(selectEvidenceSourcesToRedispatch(null, {}, LIVE)).toEqual([])
  })

  it('live simplified always selects jira then github when status is available', () => {
    const evidenceState = { sources: { github: available(), jira: available() } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, LIVE)).toEqual(['jira', 'github'])
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual(['jira', 'github'])
  })

  it('live simplified always selects jira then github when status is legitimately_empty', () => {
    const evidenceState = { sources: { github: empty(), jira: empty() } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, LIVE)).toEqual(['jira', 'github'])
  })

  it('live simplified always selects jira then github when status is unavailable or pre_implementation', () => {
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: unavailable(), jira: preImpl } }, {}, LIVE,
    )).toEqual(['jira', 'github'])
  })

  it('live simplified includes jira then github even when those keys are missing from sources', () => {
    const evidenceState = { sources: { confluence: available() } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, LIVE)).toEqual(['jira', 'github'])
  })

  it('live simplified still selects github when jira is available (no Jira-changed gate)', () => {
    const evidenceState = {
      sources: { jira: available(), github: available() },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, LIVE)).toEqual(['jira', 'github'])
  })

  it('live simplified appends other families after jira/github using nonterminal-only retry', () => {
    const evidenceState = {
      sources: {
        confluence: unavailable(),
        figma: available(),
        jira: available(),
        github: empty(),
      },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, LIVE)).toEqual([
      'jira', 'github', 'confluence',
    ])
  })

  it('frozen-bound never selects jira or github, even when unavailable or pre_implementation', () => {
    const evidenceState = {
      sources: {
        jira: unavailable(),
        github: preImpl,
        confluence: unavailable(),
        figma: available(),
      },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, FROZEN)).toEqual(['confluence'])
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: unavailable(), jira: unavailable() } }, {}, FROZEN,
    )).toEqual([])
  })

  it('frozen-bound still retries other nonterminal families and ignores jira/github freshness', () => {
    const evidenceState = {
      sources: {
        jira: available('2026-01-01T00:00:00.000Z'),
        github: available('2026-01-01T00:00:00.000Z'),
        figma: unavailable(),
      },
    }
    const markers = { jira: '2026-02-01T00:00:00.000Z', github: '2026-02-01T00:00:00.000Z' }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, markers, FROZEN)).toEqual(['figma'])
  })

  it('comprehensive leftover retries only nonterminal families, including jira/github', () => {
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: unavailable() } }, {}, COMP,
    )).toEqual(['github'])
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: preImpl } }, {}, COMP,
    )).toEqual(['github'])
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: available() } }, {}, COMP,
    )).toEqual([])
    expect(selectEvidenceSourcesToRedispatch(
      { sources: { github: empty() } }, {}, COMP,
    )).toEqual([])
  })

  it('comprehensive leftover retries a terminal source whose artifact fingerprint predates a fresh marker', () => {
    const evidenceState = { sources: { github: available('2026-01-01T00:00:00.000Z') } }
    const result = selectEvidenceSourcesToRedispatch(
      evidenceState, { github: '2026-02-01T00:00:00.000Z' }, COMP,
    )
    expect(result).toEqual(['github'])
  })

  it('comprehensive leftover does not retry a terminal source whose fingerprint postdates a fresh marker', () => {
    const evidenceState = { sources: { github: available('2026-03-01T00:00:00.000Z') } }
    const result = selectEvidenceSourcesToRedispatch(
      evidenceState, { github: '2026-02-01T00:00:00.000Z' }, COMP,
    )
    expect(result).toEqual([])
  })

  it('comprehensive leftover evaluates every source independently', () => {
    const evidenceState = {
      sources: {
        jira: available(),
        github: unavailable(),
        confluence: preImpl,
      },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState, {}, COMP)).toEqual([
      'github', 'confluence',
    ])
  })

  it('frozen-bound wins over comprehensive leftover and still recaptures neither jira nor github', () => {
    const evidenceState = {
      sources: { jira: unavailable(), github: unavailable(), confluence: unavailable() },
    }
    expect(selectEvidenceSourcesToRedispatch(
      evidenceState, {}, { frozenBound: true, generator: 'comprehensive' },
    )).toEqual(['confluence'])
  })

  it('does not throw from the pure selector', () => {
    expect(() => selectEvidenceSourcesToRedispatch(undefined)).not.toThrow()
    expect(() => selectEvidenceSourcesToRedispatch({ sources: { github: null } }, {}, LIVE)).not.toThrow()
  })
})
