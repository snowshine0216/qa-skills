// @vitest-environment jsdom
// Defect verify verdict vocabulary on the page (SPEC defect-verify-verdicts V1.1-V1.3): verdict and settle chips with
// words, the verdict legend, the mix strip and the Next step column. Pure HTML.
import { describe, expect, it } from 'vitest'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { defectVerifySection } from '../../../ui/js/render/fnDefectVerify.js'
import { settleChip, verdictChip, verdictLegend, verdictMixStrip } from '../../../ui/js/render/fnDefectVerifyVerdicts.js'
import { verifiedSection } from '../../../ui/js/render/fnLists.js'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const dom = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}
const chipOf = (html) => dom(html).querySelector('.chip')
const chipParts = (html) => [chipOf(html).textContent, chipOf(html).className]

describe('verdictChip', () => {
  it.each([
    ['FIXED', 'Fixed', 'chip chip-ok'],
    ['NOT_FIXED', 'Not fixed', 'chip chip-fail'],
    ['BLOCKED', 'Blocked', 'chip chip-block'],
    ['NOT_TESTABLE', 'Not AI-testable', 'chip chip-muted'],
    ['SKIPPED', 'Skipped · fix not in env', 'chip chip-pending'],
    ['NO_ENV', 'No env · not configured', 'chip chip-pending'],
  ])('%s → "%s" (%s)', (verdict, text, cls) => {
    expect(chipParts(verdictChip(verdict))).toEqual([text, cls])
  })

  it('an unknown verdict keeps its own word as a pending chip; none reads not recorded', () => {
    expect(chipParts(verdictChip('testable'))).toEqual(['testable', 'chip chip-pending'])
    expect(dom(verdictChip(null)).textContent).toBe('not recorded')
  })
})

describe('settleChip', () => {
  it.each([
    [{ result: 'pass', outcome: 'awaiting-owner' }, 'Awaiting owner', 'chip chip-pending'],
    [{ result: 'pass', outcome: 'owner-rejected' }, 'Owner rejected', 'chip chip-fail'],
    [{ result: 'pass', outcome: 'held' }, 'Held 30 days', 'chip chip-ok'],
    [{ result: 'pass', outcome: 'window-open' }, 'Holding · 30-day window open', 'chip chip-pending'],
    [{ result: 'not-testable', outcome: 'not-testable' }, 'Not AI-testable', 'chip chip-muted'],
  ])('%o → "%s"', (settle, text, cls) => {
    expect(chipParts(settleChip(settle))).toEqual([text, cls])
  })

  it('no settle reads not settled', () => {
    expect(dom(settleChip(null)).textContent).toBe('not settled')
  })
})

describe('verdictLegend', () => {
  const text = dom(verdictLegend()).textContent

  it('defines each verdict, BLOCKED as attempted and SKIPPED as not attempted', () => {
    expect(dom(verdictLegend()).querySelectorAll('.dv-verdict-legend dt').length).toBe(7)
    expect(text).toContain('attempted but could not run')
    expect(text).toContain('not attempted: the fix is not in the env yet')
    expect(text).toContain('Awaiting owner')
    expect(text).toContain("not attempted: no env with this ticket's repro host is configured (QA_ENV_<SLOT> keys) and the fallback is off; no Jira write")
  })
})

describe('verdictMixStrip', () => {
  it('one count per verdict, Awaiting owner its own, zero counts included', () => {
    const items = [...dom(verdictMixStrip({ FIXED: 2, awaitingOwner: 1, NOT_FIXED: 0, BLOCKED: 3, NOT_TESTABLE: 0, SKIPPED: 1, NO_ENV: 2, other: 0 })).querySelectorAll('.dv-verdict-mix li')]
      .map((li) => li.textContent.replace(/\s+/g, ' ').trim())
    expect(items).toEqual(['Fixed 2', 'Awaiting owner 1', 'Not fixed 0', 'Blocked 3', 'Not AI-testable 0', 'Skipped · fix not in env 1', 'No env · not configured 2'])
  })

  it('other verdicts (pilot) show only when there are any', () => {
    const items = [...dom(verdictMixStrip({ FIXED: 0, awaitingOwner: 0, NOT_FIXED: 0, BLOCKED: 0, NOT_TESTABLE: 0, SKIPPED: 0, NO_ENV: 0, other: 2 })).querySelectorAll('li')]
    expect(items.at(-1).textContent.replace(/\s+/g, ' ').trim()).toBe('Other 2')
  })
})

describe('the defect table', () => {
  const host = dom(defectVerifySection(defectVerify(defectVerifyRows, { filter: {}, asOf: '2026-11-30' })))
  const rowOf = (key) => host.querySelector(`tbody[data-defect="${key}"] tr.dv-row`)

  it('renames Next action to Build inclusion and adds Last verified and Next step', () => {
    const heads = [...host.querySelectorAll('table.dv-table > thead th')].map((th) => th.textContent.trim())
    expect(heads).toEqual(['Defect', 'Latest verdict', 'Last verified', 'Jira settle', 'Runs', 'USD', 'AI time', 'Owner minutes', 'Build inclusion', 'Next step'])
  })

  it('the verdict and settle are chips; the next step is words, none when there is none', () => {
    const cells = [...rowOf('BCIN-1').querySelectorAll('td')]
    expect(cells[0].querySelector('.chip').textContent).toBe('Fixed')
    expect(cells[2].querySelector('.chip').textContent).toBe('Holding · 30-day window open')
    expect(cells.at(-1).textContent.trim()).toBe('none')
    expect([...rowOf('BCIN-2').querySelectorAll('td')].at(-1).textContent.trim()).toBe('re-check when the env upgrades')
  })

  it('the mix strip sits above the table and the legend under it', () => {
    const html = host.innerHTML
    expect(html.indexOf('dv-verdict-mix')).toBeLessThan(html.indexOf('dv-table'))
    expect(html.indexOf('dv-verdict-legend')).toBeGreaterThan(html.indexOf('dv-table'))
  })
})

describe('AI-verified defects list', () => {
  const d = (key, result, outcome) => ({ key, resolved: null, verified: '2026-11-20', result, labelName: null, outcome, featureKeys: [], release: [], labels: [] })
  it('names the new outcomes and the not-testable result in words', () => {
    const html = verifiedSection({ defects: [d('BCIN-1', 'pass', 'awaiting-owner'), d('BCIN-2', 'pass', 'owner-rejected'), d('BCIN-3', 'not-testable', 'not-testable')] }, {})
    expect(html).toContain('Awaiting owner')
    expect(html).toContain('Owner rejected')
    expect(html).toContain('AI verify not testable')
    expect(html).toContain('Not AI-testable')
  })
})
