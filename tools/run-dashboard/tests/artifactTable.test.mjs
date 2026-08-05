import { describe, expect, it } from 'vitest'
import { ORIGIN_TAG, scanFailureSummary, scanFailureTitle } from '../static/views/artifact-table.mjs'
import { artifactExplanationText } from '../static/views/artifact-links.mjs'

describe('artifact origin vocabulary', () => {
  it('labels compatibility ownership as historical rather than trace-declared', () => {
    expect(ORIGIN_TAG['producer-attributed']).toMatchObject({
      label: 'producer-attributed (historical)',
      countKey: 'producer_attributed',
    })
  })

  it('explains run-system files without assigning them to a phase', () => {
    expect(ORIGIN_TAG['run-system']).toMatchObject({
      label: 'run-system',
      countKey: 'run_system',
    })
  })

  it('keeps historical ownership visible in phase output explanations', () => {
    expect(artifactExplanationText(null, {
      origin: 'producer-attributed',
      ownership_source: 'producer_contract',
      ownership_reason: 'phase7 finalization record',
    })).toContain('producer-attributed (historical)')
  })

  it('names the rejected destination for a relocated source', () => {
    expect(artifactExplanationText(null, {
      relocated_to: '/run/context/review.md.rejected-20260804_160841Z',
    })).toContain('relocated to: /run/context/review.md.rejected-20260804_160841Z')
  })

  it('does not describe an ownership-classification failure as a hidden directory', () => {
    const summary = scanFailureSummary({
      errors: [{ code: 'OWNERSHIP_RESOLUTION_FAILED' }],
      truncated: null,
    })
    expect(summary).toContain('visible but unexplained')
    expect(summary).not.toContain('directories')
    expect(scanFailureTitle({ errors: [{ code: 'OWNERSHIP_RESOLUTION_FAILED' }], truncated: null }))
      .toBe('Artifact ownership is incomplete. ')
  })
})
