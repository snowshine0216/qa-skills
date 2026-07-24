// Fix round 1, Finding 2: the github phase-1 artifact contract now requires a
// machine-readable `Evidence-Status: <status>` marker line (promptDrafting/
// phase1ArtifactRequirements.mjs) so evidence-state reconciliation can classify a
// completed search's real outcome without re-parsing prose. This is the pure parser.
import { describe, it, expect } from 'vitest'
import { parseEvidenceStatusMarker } from '../../lib/risk/evidenceStatusMarker.mjs'

describe('parseEvidenceStatusMarker', () => {
  it('parses a valid marker line found anywhere in the artifact text', () => {
    const text = '# GitHub Diff Summary\n\nEvidence-Status: available\n\nSome prose.'
    expect(parseEvidenceStatusMarker(text)).toBe('available')
  })

  it('parses each of the four contract states', () => {
    for (const status of ['available', 'legitimately_empty', 'pre_implementation', 'unavailable']) {
      expect(parseEvidenceStatusMarker(`Evidence-Status: ${status}`)).toBe(status)
    }
  })

  it('returns null when no marker line is present', () => {
    expect(parseEvidenceStatusMarker('# GitHub Diff Summary\n\nNo marker here.')).toBeNull()
  })

  it('returns null for an unrecognized status value (never fabricates a state)', () => {
    expect(parseEvidenceStatusMarker('Evidence-Status: not_a_real_state')).toBeNull()
  })

  it('returns null for empty/missing input rather than throwing', () => {
    expect(parseEvidenceStatusMarker(null)).toBeNull()
    expect(parseEvidenceStatusMarker(undefined)).toBeNull()
    expect(parseEvidenceStatusMarker('')).toBeNull()
  })

  it('tolerates surrounding whitespace and trailing content on the marker line', () => {
    expect(parseEvidenceStatusMarker('Evidence-Status:   legitimately_empty  \n')).toBe('legitimately_empty')
  })
})
