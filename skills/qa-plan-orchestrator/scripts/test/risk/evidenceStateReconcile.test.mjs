// Fix round 1, Finding 2: pure builder for the reconciled per-source
// evidence_state_<KEY>.json entry once a phase-1 (or --refine re-dispatch) artifact has
// actually landed on disk. I/O (reading the artifact, hashing it, writing the document)
// lives at the callers — risk/evidenceStateArtifactIO.mjs.
import { describe, it, expect } from 'vitest'
import { buildReconciledEvidenceEntry } from '../../lib/risk/evidenceStateReconcile.mjs'

describe('buildReconciledEvidenceEntry', () => {
  it('adopts the parsed Evidence-Status marker as the new status', () => {
    const entry = buildReconciledEvidenceEntry({
      existingEntry: { status: 'available', cutoff: '2026-01-01T00:00:00.000Z', update_marker: null, artifact_digest: null, failure_reason: null },
      artifactText: 'Evidence-Status: legitimately_empty\n\nNo matches.',
      artifactDigest: 'abc123',
      updateMarker: '2026-07-23T00:00:00.000Z',
    })
    expect(entry).toEqual({
      status: 'legitimately_empty',
      cutoff: '2026-01-01T00:00:00.000Z',
      update_marker: '2026-07-23T00:00:00.000Z',
      artifact_digest: 'abc123',
      failure_reason: null,
    })
  })

  it('clears a stale failure_reason once the marker reports a non-unavailable status', () => {
    const entry = buildReconciledEvidenceEntry({
      existingEntry: { status: 'unavailable', failure_reason: 'gh auth status failed' },
      artifactText: 'Evidence-Status: available',
      artifactDigest: 'digest',
      updateMarker: '2026-07-23T00:00:00.000Z',
    })
    expect(entry.status).toBe('available')
    expect(entry.failure_reason).toBeNull()
  })

  it('falls back to unavailable with a diagnosable reason when no marker is present', () => {
    const entry = buildReconciledEvidenceEntry({
      existingEntry: { status: 'available' },
      artifactText: '# GitHub Diff Summary\n\nNo marker written.',
      artifactDigest: 'digest2',
      updateMarker: '2026-07-23T00:00:00.000Z',
    })
    expect(entry.status).toBe('unavailable')
    expect(entry.failure_reason).toBe('evidence_status_marker_missing_or_invalid')
  })

  it('falls back to unavailable when the marker value is unrecognized', () => {
    const entry = buildReconciledEvidenceEntry({
      existingEntry: {},
      artifactText: 'Evidence-Status: bogus_state',
      artifactDigest: 'digest3',
      updateMarker: '2026-07-23T00:00:00.000Z',
    })
    expect(entry.status).toBe('unavailable')
    expect(entry.failure_reason).toBe('evidence_status_marker_missing_or_invalid')
  })

  it('preserves the prior failure_reason when the marker itself reports unavailable', () => {
    const entry = buildReconciledEvidenceEntry({
      existingEntry: { status: 'unavailable', failure_reason: 'gh auth status failed' },
      artifactText: 'Evidence-Status: unavailable\n\nrate limited mid-fetch',
      artifactDigest: 'digest4',
      updateMarker: '2026-07-23T00:00:00.000Z',
    })
    expect(entry.status).toBe('unavailable')
    expect(entry.failure_reason).toBe('gh auth status failed')
  })

  it('never mutates the existingEntry object passed in', () => {
    const existingEntry = { status: 'available', cutoff: 'x' }
    const frozen = { ...existingEntry }
    buildReconciledEvidenceEntry({ existingEntry, artifactText: 'Evidence-Status: unavailable', artifactDigest: 'd', updateMarker: 'm' })
    expect(existingEntry).toEqual(frozen)
  })

  it('defaults existingEntry to {} when omitted', () => {
    const entry = buildReconciledEvidenceEntry({ artifactText: 'Evidence-Status: available', artifactDigest: 'd', updateMarker: 'm' })
    expect(entry.status).toBe('available')
    expect(entry.failure_reason).toBeNull()
  })
})
