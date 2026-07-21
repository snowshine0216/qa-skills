import { describe, it, expect } from 'vitest'
import { buildQaPlanFeishuCard } from '../../lib/notify/buildQaPlanFeishuCard.mjs'

const baseParams = {
  issueKey: 'BCIN-7289',
  featureTitle: 'Report Editor Feature',
  parentKey: 'BCIN-7000',
  artifacts: [
    { path: 'context/jira_issue_BCIN-7289.md', description: 'Full Jira detail + child issues' },
    { path: 'context/confluence_design_BCIN-7289.md', description: 'Confluence design specification' },
  ],
  coverageAreas: [
    { area: 'EndToEnd', priority: 'P1' },
    { area: 'Accessibility', priority: 'P2' },
  ],
  scenarioCount: 42,
  topLevelCount: 2,
  phasesTotal: 7,
}

describe('buildQaPlanFeishuCard', () => {
  it('returns a card with green header template', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    expect(card.header.template).toBe('green')
  })

  it('header title contains issue key', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    expect(card.header.title.content).toContain('BCIN-7289')
  })

  it('first element is phases checkmark line', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const first = card.elements[0]
    expect(first.tag).toBe('div')
    expect(first.text.content).toContain('✅')
    expect(first.text.content).toContain('7 phases')
  })

  it('feature title appears in elements', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('Report Editor Feature')
  })

  it('includes parent key when provided', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('BCIN-7000')
  })

  it('shows — for parent when parentKey is null', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, parentKey: null })
    const content = JSON.stringify(card.elements)
    expect(content).toContain('**Parent**: —')
  })

  it('shows — for parent when parentKey is undefined', () => {
    const { parentKey: _, ...params } = baseParams
    const card = buildQaPlanFeishuCard(params)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('**Parent**: —')
  })

  it('artifact rows appear in elements', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('context/jira_issue_BCIN-7289.md')
    expect(content).toContain('Confluence design specification')
  })

  it('coverage area rows appear in elements', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const content = JSON.stringify(card.elements)
    expect(content).toContain('EndToEnd')
    expect(content).toContain('P1')
    expect(content).toContain('Accessibility')
    expect(content).toContain('P2')
  })

  it('footer note contains scenario count and category count', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const note = card.elements[card.elements.length - 1]
    expect(note.tag).toBe('note')
    expect(note.elements[0].content).toMatch(/~42 scenarios/)
    expect(note.elements[0].content).toMatch(/\b2 top-level categories/)
  })

  it('handles empty artifacts list', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, artifacts: [] })
    expect(card.elements).toBeDefined()
    expect(card.header.title.content).toContain('BCIN-7289')
  })

  it('handles empty coverage areas list', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, coverageAreas: [], topLevelCount: 0, scenarioCount: 0 })
    const note = card.elements[card.elements.length - 1]
    expect(note.tag).toBe('note')
    expect(note.elements[0].content).toContain('0')
  })

  it('uses custom phasesTotal', () => {
    const card = buildQaPlanFeishuCard({ ...baseParams, phasesTotal: 5 })
    expect(card.elements[0].text.content).toContain('5 phases')
  })

  it('defaults phasesTotal to 7 when not provided', () => {
    const { phasesTotal: _, ...params } = baseParams
    const card = buildQaPlanFeishuCard(params)
    expect(card.elements[0].text.content).toContain('7 phases')
  })

  it('hr dividers are present between sections', () => {
    const card = buildQaPlanFeishuCard(baseParams)
    const hrCount = card.elements.filter((el) => el.tag === 'hr').length
    expect(hrCount).toBeGreaterThanOrEqual(3)
  })

  describe('pending-review warning element (Item 5.5)', () => {
    const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }

    it('renders no extra element when pendingReview is absent (backward compatible)', () => {
      const card = buildQaPlanFeishuCard(baseParams)
      const content = JSON.stringify(card.elements)
      expect(content).not.toContain('UNREVIEWED draft')
    })

    it('renders a DEDICATED warning div element naming the real slug — never dependent on the footer note or other elements', () => {
      const card = buildQaPlanFeishuCard({ ...baseParams, pendingReview: PENDING })
      const warningElement = card.elements.find((el) => el.tag === 'div' && JSON.stringify(el).includes('UNREVIEWED draft'))
      expect(warningElement).toBeTruthy()
      const text = JSON.stringify(warningElement)
      expect(text).toContain(PENDING.slug)
      expect(text).toContain('node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature BCIN-7289 --slug ' + PENDING.slug)
      // Independent of the footer note — it stays exactly what it always was.
      const note = card.elements[card.elements.length - 1]
      expect(note.tag).toBe('note')
      expect(JSON.stringify(note)).not.toContain('UNREVIEWED draft')
    })
  })
})
