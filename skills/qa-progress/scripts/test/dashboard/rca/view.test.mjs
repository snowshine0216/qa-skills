import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
it('offers independent RCA membership and stage visibility and a focused membership evidence region', () => {
  const dom = new JSDOM(asset('index.html')), document = dom.window.document
  try {
    expect(document.querySelector('[name="metric"][value="rca-membership"]')).not.toBeNull()
    expect(document.querySelector('[name="metric"][value="rca-stages"]')).not.toBeNull()
    expect(document.querySelector('#rca-range')).not.toBeNull()
  } finally { dom.window.close() }
})
it('renders candidate-free stages as unavailable with four gaps and no RTT outcomes, and labels synthetic consumer evidence', async () => {
  const { projectCalendar } = await import('../../../lib/dashboard/calendar/projection.mjs')
  const { calendarRange } = await import('../../../lib/dashboard/calendar/dates.mjs')
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  try {
    for (const name of ['render.js','calendar-json-display.js','rca/view.js','calendar-view.js']) dom.window.eval(asset(name))
    const data = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-25','2026-10-27') })
    dom.window.qaCalendarView.render(data, { areas: ['rca'], metrics: ['rca-membership','rca-stages'] }, dom.window.document)
    const panel = dom.window.document.getElementById('rca-range')
    expect(panel.textContent).toContain('No authoritative four-stage source')
    expect(panel.querySelectorAll('.rca-populations dd')).toHaveLength(4)
    expect([...panel.querySelectorAll('.rca-populations dd')].map(node => node.textContent)).toEqual(['—','—','—','—'])
    expect(dom.window.document.querySelectorAll('.day-group')).toHaveLength(3)
    expect(dom.window.document.querySelector('[data-area-card="rca"]').textContent).not.toContain('passed')
  } finally { dom.window.close() }
})
it('a candidate approval artifact link never claims posting', () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  try {
    for (const name of ['render.js','rca/view.js']) dom.window.eval(asset(name))
    const stages = { designation: 'Synthetic native-stage consumer fixture; no production authority', events: [{
      stage: 'candidate-approved', nativeEventId: 'approval', revision: 1, issueId: '1', episodeId: 'e1',
      summary: 'Approval evidence', link: 'https://synthetic.example.test/approval' }], excluded: [], populations: {} }
    dom.window.qaRcaView.render({ membership: { scopes: [] }, stages }, dom.window.document, false, true)
    expect(dom.window.document.querySelector('#rca-range a').textContent).toBe('Stage artifact')
  } finally { dom.window.close() }
})
