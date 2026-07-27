import { describe, it, expect } from 'vitest'
import { collectCollapseEvidenceTopicalityAdvisories } from '../../lib/spine/collapseEvidenceTopicality.mjs'

describe('collectCollapseEvidenceTopicalityAdvisories', () => {
  it('advises when a collapsed Dashboard claim cites a Document-only span', () => {
    const spine = {
      dimensions: [{
        id: 'authoring-surface',
        values: [{
          value: 'Dashboard',
          role: 'collapsed',
          reason: 'shares the same rendering mechanism',
          evidence_ids: ['design.md#document'],
        }],
      }],
    }
    const advisories = collectCollapseEvidenceTopicalityAdvisories({
      spine,
      artifacts: new Map([['design.md', 'Document editor saves a document definition and does not describe dashboard rendering.']]),
    })
    expect(advisories).toEqual([expect.objectContaining({
      code: 'COLLAPSE_EVIDENCE_OFF_TOPIC',
      dimension: 'authoring-surface',
      value: 'Dashboard',
      citation: 'design.md#document',
    })])
  })

  it('does not advise when the cited span shares topical terms with the collapse claim', () => {
    const advisories = collectCollapseEvidenceTopicalityAdvisories({
      spine: { dimensions: [{ id: 'sort-mode', values: [{ value: 'Dashboard', role: 'collapsed', reason: 'dashboard sort renderer shares the same mechanism', evidence_ids: ['design.md#dashboard'] }] }] },
      artifacts: new Map([['design.md', 'The dashboard sort renderer uses the same mechanism for the dashboard view.']]),
    })
    expect(advisories).toEqual([])
  })

  it('uses the cited fragment rather than a matching but off-fragment portion of the artifact', () => {
    const artifact = [
      '## document',
      'The Document editor persists document definitions only.',
      'filler '.repeat(100),
      '## dashboard',
      'The Dashboard renderer shares the dashboard rendering mechanism.',
    ].join('\n')
    const base = {
      dimensions: [{ id: 'render-surface', values: [{ value: 'Dashboard', role: 'collapsed', reason: 'dashboard rendering mechanism', evidence_ids: [] }] }],
    }
    const artifacts = new Map([['design.md', artifact]])

    const documentCitation = collectCollapseEvidenceTopicalityAdvisories({
      spine: { ...base, dimensions: [{ ...base.dimensions[0], values: [{ ...base.dimensions[0].values[0], evidence_ids: ['design.md#document'] }] }] },
      artifacts,
    })
    const dashboardCitation = collectCollapseEvidenceTopicalityAdvisories({
      spine: { ...base, dimensions: [{ ...base.dimensions[0], values: [{ ...base.dimensions[0].values[0], evidence_ids: ['design.md#dashboard'] }] }] },
      artifacts,
    })

    expect(documentCitation).toHaveLength(1)
    expect(dashboardCitation).toEqual([])
  })
})
