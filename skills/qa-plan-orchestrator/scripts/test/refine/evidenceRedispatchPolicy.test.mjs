// Fix round 1, Finding 1: wires risk/evidenceStateContract.mjs's shouldRetryEvidenceOnRefine
// (dead code before this fix) into --refine's own evidence-source selection. Pure: given
// context/evidence_state_<KEY>.json, which recorded sources must be re-dispatched this
// round. Nonterminal sources (unavailable/pre_implementation) are ALWAYS retried,
// regardless of freshness; a terminal source is retried only when a fresh update marker
// is supplied and shows the artifact fingerprint predates it (freshUpdateMarkers is {}
// by default — no live jira/github "last updated" source is wired into this repo yet, so
// today only the nonterminal branch fires; see task-2-report.md Fix round 1).
import { describe, it, expect } from 'vitest'
import { selectEvidenceSourcesToRedispatch } from '../../lib/refine/evidenceRedispatchPolicy.mjs'

describe('selectEvidenceSourcesToRedispatch', () => {
  it('always flags a source recorded as unavailable, regardless of its update_marker', () => {
    const evidenceState = {
      sources: {
        github: { status: 'unavailable', update_marker: '2026-07-01T00:00:00.000Z' },
      },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual(['github'])
  })

  it('always flags a source recorded as pre_implementation', () => {
    const evidenceState = { sources: { github: { status: 'pre_implementation', update_marker: null } } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual(['github'])
  })

  it('does not flag a terminal (available) source when no fresh update marker is supplied', () => {
    const evidenceState = { sources: { github: { status: 'available', update_marker: '2026-07-01T00:00:00.000Z' } } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual([])
  })

  it('does not flag a terminal (legitimately_empty) source when no fresh update marker is supplied', () => {
    const evidenceState = { sources: { github: { status: 'legitimately_empty', update_marker: '2026-07-01T00:00:00.000Z' } } }
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual([])
  })

  it('flags a terminal source whose artifact fingerprint predates a supplied fresh update marker', () => {
    const evidenceState = { sources: { github: { status: 'available', update_marker: '2026-01-01T00:00:00.000Z' } } }
    const result = selectEvidenceSourcesToRedispatch(evidenceState, { github: '2026-02-01T00:00:00.000Z' })
    expect(result).toEqual(['github'])
  })

  it('does not flag a terminal source whose artifact fingerprint postdates a supplied fresh update marker', () => {
    const evidenceState = { sources: { github: { status: 'available', update_marker: '2026-03-01T00:00:00.000Z' } } }
    const result = selectEvidenceSourcesToRedispatch(evidenceState, { github: '2026-02-01T00:00:00.000Z' })
    expect(result).toEqual([])
  })

  it('evaluates every source independently across a multi-source document', () => {
    const evidenceState = {
      sources: {
        jira: { status: 'available', update_marker: '2026-07-01T00:00:00.000Z' },
        github: { status: 'unavailable', update_marker: null },
      },
    }
    expect(selectEvidenceSourcesToRedispatch(evidenceState)).toEqual(['github'])
  })

  it('returns [] for a missing or empty evidence state document rather than throwing', () => {
    expect(selectEvidenceSourcesToRedispatch(null)).toEqual([])
    expect(selectEvidenceSourcesToRedispatch({})).toEqual([])
    expect(selectEvidenceSourcesToRedispatch({ sources: {} })).toEqual([])
  })
})
