import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { projection } from '../calendar/ui-fixture.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'

// M2: the single-day view is an evidence table; the multi-day view is the same table grouped by day.
// The per-day grid of zero cards is gone.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const SCRIPTS = ['render.js', 'setup-line.js', 'script-outcomes/view.js', 'pr-measures/view.js', 'feature-execution/view.js',
  'quality/view.js', 'record-view.js', 'calendar-json-display.js', 'calendar-sources.js', 'rtt/view.js', 'rca/view.js',
  'layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js']
const ALL = { areas: ['rtt', 'script-fix', 'rca', 'feature-testing'], metrics: ['rtt-outcomes', 'script-outcomes', 'pr-measures',
  'rca-membership', 'rca-stages', 'feature-execution', 'candidate-quality', 'issue-attribution'] }
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function window() {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of SCRIPTS) dom.window.eval(asset(name))
  return dom.window
}

const event = (key, eventId, eventTime, overrides = {}) => ({ recordId: `rtt:${key}`, eventId, key, eventTime,
  outcome: 'pass', effectiveOutcome: 'pass', selection: 'selected', trace: { kind: 'fix-comment', commentId: '1' },
  identity: { aliases: [] }, gaps: [], proofRefs: [], ...overrides })
const pr = (number, mergedAt) => ({ recordId: `pr:${number}`, repository: 'org/repo', number, mergedAt,
  state: 'closed', suggested: { kind: 'ai-fix' }, confirmation: { state: 'none', answer: null } })
const rttDay = (date, status, eventIds) => ({ ...projection.days[0].rtt, status, retainedCount: eventIds.length,
  reasons: eventIds.length ? [{ outcome: 'pass', code: null, count: eventIds.length, eventIds }] : [] })
const empty = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-27', '2026-10-28') })
const data = () => ({ ...projection, targets: [], setup: [],
  days: [
    { date: '2026-10-27', rtt: rttDay('2026-10-27', 'complete', ['e1', 'e2']), pr: { recordIds: ['pr:7'] } },
    { date: '2026-10-28', rtt: rttDay('2026-10-28', 'complete-empty', []), pr: { recordIds: [] } }],
  // e1 appears twice (a legacy copy bound to the same Jira event); it is one row.
  rtt: { details: [event('BCIN-1', 'e1', '2026-10-26T17:30:00Z'), { ...event('BCIN-1', 'e1', '2026-10-26T17:30:00Z'), recordId: 'legacy:BCIN-1' },
    event('BCIN-2', 'e2', '2026-10-27T01:57:00Z', { trace: { kind: 'label-history' } }),
    event('BCIN-3', 'e3', '2026-10-25T00:00:00Z', { selection: 'outside-range' })], components: {}, reasons: [], gaps: [] },
  pr: { ...empty.pr, details: [pr(7, '2026-10-27T03:50:49Z'), pr(8, '2026-10-29T03:50:49Z')] },
})

describe('rows', () => {
  it('groups one row per counted event or PR under its Shanghai day, with clock source and inclusion in words', () => {
    const groups = window().qaEvidenceTable.rows(data(), ALL)
    expect(groups.map(group => group.date)).toEqual(['2026-10-27', '2026-10-28'])
    expect(groups[0].rows.map(row => [row.area, row.key, row.outcome, row.clock, row.included])).toEqual([
      ['RTT', 'BCIN-1', 'Passed', 'Fix comment · 01:30', 'Counted'],
      ['RTT', 'BCIN-2', 'Passed', 'Label added · 09:57', 'Counted'],
      ['PR', 'org/repo#7', 'AI fix (suggested)', 'Merged · 11:50', 'Awaiting owner confirmation'],
    ])
    expect(groups[0].rows[0].recordId).toBe('rtt:BCIN-1')
    expect(groups[1].rows).toEqual([])
  })

  it('an attribution row is counted in M12 only when the issue carries an AI signal', () => {
    const value = data()
    value.days[0].attribution = { rows: [{ key: 'BCIN-9', createdAt: '2026-10-26T21:29:04.433-0400', involved: true, fixConfirmation: true },
      { key: 'BCIN-10', createdAt: '2026-10-27T09:00:00.000+0800', involved: false }] }
    const rows = window().qaEvidenceTable.rows(value, ALL)[0].rows.filter(row => row.area === 'Attribution')
    expect(rows.map(row => [row.key, row.outcome, row.clock, row.included])).toEqual([
      ['BCIN-9', 'fix confirmation', 'Created · 09:29', 'Counted in M12'],
      ['BCIN-10', 'No AI signal', 'Created · 09:00', 'Not counted · no AI signal']])
  })

  it('leaves out areas and metrics that are hidden', () => {
    const groups = window().qaEvidenceTable.rows(data(), { areas: ['rtt'], metrics: ['rtt-outcomes'] })
    expect(groups[0].rows.map(row => row.area)).toEqual(['RTT', 'RTT'])
  })
})

describe('rendered table', () => {
  const render = (value, visibility = ALL) => { const win = window(); win.qaCalendarView.render(value, visibility, win.document); return win.document }

  it('a multi-day view is one table with a group per day, a coverage header and its rows', () => {
    const document = render(data())
    const table = document.querySelector('#daily-groups table.evidence-table')
    expect(table).not.toBeNull()
    expect([...table.querySelectorAll('thead th')].map(node => node.textContent)).toEqual(['Key', 'Area', 'Outcome', 'Clock', 'Included', ''])
    const groups = [...table.querySelectorAll('tbody.day-group')]
    expect(groups.map(group => group.dataset.date)).toEqual(['2026-10-27', '2026-10-28'])
    expect(groups[0].querySelector('.day-head').textContent).toContain('Complete coverage')
    expect(groups[0].querySelectorAll('tr.evidence-row')).toHaveLength(3)
    expect(groups[1].querySelector('.day-head').textContent).toContain('Complete empty')
    expect(groups[1].querySelector('.evidence-empty').textContent).toBe('No timed evidence records on this day.')
    expect(groups[0].querySelector('tr.evidence-row [data-record-id]').dataset.recordId).toBe(encodeURIComponent('rtt:BCIN-1'))
  })

  it('a single-day view is the same table with one group', () => {
    const one = { ...data(), mode: 'single-day', days: data().days.slice(0, 1) }
    const document = render(one)
    expect(document.querySelectorAll('#daily-groups table.evidence-table tbody.day-group')).toHaveLength(1)
  })

  it('draws no per-day grid of metric cards or zero facts', () => {
    const document = render(data())
    expect(document.querySelectorAll('#daily-groups .metric-card, #daily-groups .pr-rate, #daily-groups .rca-populations, ' +
      '#daily-groups .script-day, #daily-groups .quality-day, #daily-groups .feature-day, #daily-groups .daily-unavailable')).toHaveLength(0)
  })

  it('keeps each day\'s RTT qualification inside its group', () => {
    const document = render(data())
    const notes = document.querySelector('tbody.day-group[data-date="2026-10-27"] .day-notes')
    expect(notes.textContent).toContain('Contributing records')
  })
})
