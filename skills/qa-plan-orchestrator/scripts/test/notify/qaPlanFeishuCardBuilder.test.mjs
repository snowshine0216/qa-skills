// Characterization test for the pure Feishu-card builder extracted out of
// buildQaPlanFeishuCard.mjs (module decomposition batch 1b). Pins
// buildQaPlanFeishuCard's behavior through its own new leaf-module export
// surface — the facade at scripts/lib/buildQaPlanFeishuCard.mjs re-exports
// the same function for backward compatibility (see
// buildQaPlanFeishuCard.test.mjs, which continues to import from there).
import { describe, it, expect } from 'vitest'
import { buildQaPlanFeishuCard } from '../../lib/notify/qaPlanFeishuCardBuilder.mjs'

const baseParams = {
  issueKey: 'BCIN-7289',
  featureTitle: 'Report Editor Feature',
  parentKey: 'BCIN-7000',
  artifacts: [
    { path: 'context/jira_issue_BCIN-7289.md', description: 'Full Jira detail + child issues' },
  ],
  coverageAreas: [
    { area: 'EndToEnd', priority: 'P1' },
  ],
  scenarioCount: 42,
  topLevelCount: 1,
  phasesTotal: 7,
}

describe('buildQaPlanFeishuCard (leaf module)', () => {
  it('returns a card with green header template and the issue key in the title', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    expect(card.header.template).toBe('green')
    expect(card.header.title.content).toContain('BCIN-7289')
  })

  it('renders artifact and coverage rows into elements', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('context/jira_issue_BCIN-7289.md')
    expect(content).toContain('EndToEnd')
  })

  it('renders a dedicated pending-review warning element when pendingReview is present', () => {
    const PENDING = { slug: 'capability-matrix-a1b2c3d4', path: 'knowledge/domain/capability-matrix-a1b2c3d4.md' }
    const card = buildQaPlanFeishuCard({ ...baseParams, pendingReview: PENDING })
    const warningElement = card.elements.find((el) => el.tag === 'div' && JSON.stringify(el).includes('UNREVIEWED draft'))
    expect(warningElement).toBeTruthy()
    expect(JSON.stringify(warningElement)).toContain(PENDING.slug)
  })
})
