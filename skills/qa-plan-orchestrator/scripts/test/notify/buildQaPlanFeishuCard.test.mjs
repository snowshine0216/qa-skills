import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'
import { buildQaPlanFeishuCard, buildQaPlanFeishuCardFromRunDir } from '../../lib/notify/buildQaPlanFeishuCard.mjs'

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

  describe('Change-impact findings warn element', () => {
    it('keeps the green QA Plan Complete header', () => {
      const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS })
      expect(card.header.template).toBe('green')
      expect(card.header.title.content).toBe('QA Plan Complete — BCIN-7289')
      expect(card.elements[0].text.content).toContain('✅ All 7 phases done')
    })

    it('places ⚠️ after Coverage, before pending-review, and before the footer note', () => {
      const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }
      const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS, pendingReview: PENDING })
      const order = card.elements.map((el) => JSON.stringify(el)).join('\n')
      expect(order.indexOf('EndToEnd')).toBeLessThan(order.indexOf('⚠️ **Change-impact findings**'))
      expect(order.indexOf('⚠️ **Change-impact findings**')).toBeLessThan(order.indexOf('UNREVIEWED draft'))
      expect(order.indexOf('UNREVIEWED draft')).toBeLessThan(order.indexOf('~42 scenarios'))
    })

    it('renders ticket-19 heading and bullets in one packed ⚠️ div', () => {
      const card = buildQaPlanFeishuCard({ ...baseParams, warnFindings: WARN_ATOMS })
      const warnDivs = card.elements.filter((el) => el.tag === 'div' && JSON.stringify(el).includes('Change-impact findings'))
      expect(warnDivs).toHaveLength(1)
      expect(warnDivs[0].text.content).toBe(WARN_COPY)
    })

    it('omits the ⚠️ element when warnFindings is empty and does not contain 0 unmet', () => {
      const card = buildQaPlanFeishuCard(baseParams)
      const content = JSON.stringify(card.elements)
      expect(content).not.toContain('⚠️ **Change-impact findings**')
      expect(content).not.toContain('0 unmet')
    })
  })
})

function warnRow(overrides = {}) {
  return {
    change_id: 'PR-9999',
    kind: 'named-coordinate-drop',
    subject: 'Library-Report/authoring',
    mint: 'surfaces',
    state: 'open',
    status: 'warn',
    covers: '—',
    reason: 'unmet',
    ...overrides,
  }
}

describe('buildQaPlanFeishuCardFromRunDir', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  function seedRun({ planText, generator, runGenerator } = {}) {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-feishu-from-run-'))
    if (planText !== undefined) writeFileSync(join(runDir, 'qa_plan_final.md'), planText)
    if (generator !== undefined) {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ generator }))
    }
    if (runGenerator !== undefined) {
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ generator: runGenerator }))
    }
    return runDir
  }

  it('includes warn bullets from a parseable simplified promoted table', async () => {
    const planText = renderFindings([
      warnRow(),
      warnRow({
        kind: 'unexercised-fallback',
        subject: 'pause mode still returns before that branch',
        mint: 'fallbacks',
      }),
    ])
    seedRun({ planText, generator: 'simplified' })
    const card = await buildQaPlanFeishuCardFromRunDir('BCIN-7289', runDir)
    const content = JSON.stringify(card)
    expect(content).toContain('PR-9999 · named-coordinate-drop · Library-Report/authoring')
    expect(content).toContain('PR-9999 · unexercised-fallback · pause mode still returns before that branch')
    expect(content).toContain('2 unmet on open PRs')
  })

  it('throws when the promoted table is unparseable on a simplified run', async () => {
    seedRun({
      planText: '## Change-impact findings\n\n| nope |\n',
      generator: 'simplified',
    })
    await expect(buildQaPlanFeishuCardFromRunDir('BCIN-7289', runDir))
      .rejects.toThrow('Change-impact findings table missing or unparseable after promote')
  })

  it('sends without ⚠️ when generator is comprehensive and the heading is missing', async () => {
    seedRun({ planText: '# leftover comprehensive\n', generator: 'comprehensive' })
    const card = await buildQaPlanFeishuCardFromRunDir('BCIN-7289', runDir)
    const content = JSON.stringify(card)
    expect(content).not.toContain('⚠️ **Change-impact findings**')
    expect(card.header.template).toBe('green')
  })

  it('falls back to run.generator when task has no stamp', async () => {
    seedRun({ planText: '# leftover comprehensive\n', runGenerator: 'comprehensive' })
    const card = await buildQaPlanFeishuCardFromRunDir('BCIN-7289', runDir)
    expect(JSON.stringify(card)).not.toContain('⚠️ **Change-impact findings**')
  })
})
