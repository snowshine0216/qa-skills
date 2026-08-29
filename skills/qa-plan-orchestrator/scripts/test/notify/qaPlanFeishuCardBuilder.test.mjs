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

  const WARN_ATOMS = [
    { change_id: 'PR-9999', kind: 'named-coordinate-drop', subject: 'Library-Report/authoring' },
    { change_id: 'PR-9999', kind: 'unexercised-fallback', subject: 'pause mode still returns before that branch' },
  ]
  const WARN_COPY = [
    '⚠️ **Change-impact findings**: 2 unmet on open PRs. See ## Change-impact findings.',
    '',
    '- PR-9999 · named-coordinate-drop · Library-Report/authoring',
    '- PR-9999 · unexercised-fallback · pause mode still returns before that branch',
  ].join('\n')

  it('keeps the green QA Plan Complete header when warn findings are present', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS })
    expect(card.header.template).toBe('green')
    expect(card.header.title.content).toBe('QA Plan Complete — BCIN-7289')
    expect(card.elements[0].text.content).toContain('✅ All 7 phases done')
  })

  it('places the packed ⚠️ after Coverage, before pending-review, and before the footer note', () => {
    const PENDING = { slug: 'capability-matrix-a1b2c3d4', path: 'knowledge/domain/capability-matrix-a1b2c3d4.md' }
    const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS, pendingReview: PENDING })
    const order = card.elements.map((el) => JSON.stringify(el)).join('\n')
    const coverageAt = order.indexOf('EndToEnd')
    const warnAt = order.indexOf('⚠️ **Change-impact findings**')
    const pendingAt = order.indexOf('UNREVIEWED draft')
    const noteAt = order.indexOf('~42 scenarios')
    expect(coverageAt).toBeGreaterThan(-1)
    expect(warnAt).toBeGreaterThan(coverageAt)
    expect(pendingAt).toBeGreaterThan(warnAt)
    expect(noteAt).toBeGreaterThan(pendingAt)
  })

  it('renders ticket-19 heading and bullets in one packed ⚠️ div', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS })
    const warnDivs = card.elements.filter((el) => el.tag === 'div' && JSON.stringify(el).includes('Change-impact findings'))
    expect(warnDivs).toHaveLength(1)
    expect(warnDivs[0].text.content).toBe(WARN_COPY)
    expect(warnDivs[0].text.content).not.toContain('status: warn')
    expect(JSON.stringify(card)).not.toContain('Automation suggestions')
  })

  it('omits the ⚠️ element and its hr when warnFindings is empty', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).not.toContain('⚠️ **Change-impact findings**')
    expect(content).not.toContain('0 unmet')
  })
})
