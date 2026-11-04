import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { areaSetup } from '../../../lib/dashboard/calendar/area-setup.mjs'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture, catalog } from '../sync/fixtures/local.mjs'

// D3 (owner, accepted 2026-11-04; pulled into M1b): an area with no installed source shows one
// "Not set up · <action>" line, and no per-day grid or trend of unknowns.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const FEATURE = { id: 'local-feature-execution', reason: 'FEATURE_UNCONFIGURED',
  action: 'Set QA_PLANS_ROOT (environment or the shared .env) to your qa-plans checkout, then restart `npm run dashboard:review` and Sync.' }
const ALL_METRICS = ['rtt-outcomes', 'script-outcomes', 'pr-measures', 'rca-membership', 'rca-stages',
  'feature-execution', 'candidate-quality', 'issue-attribution']
const ALL_AREAS = ['rtt', 'script-fix', 'rca', 'feature-testing']
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))

function page(start, end, setupFor = body => [FEATURE, ...areaSetup(body, [FEATURE])]) {
  const body = projectCalendar({ records: [], sources: [], range: calendarRange(start, end) })
  const data = { ...body, setup: setupFor(body) }
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of ['render.js', 'setup-line.js', 'script-outcomes/view.js', 'pr-measures/view.js', 'feature-execution/view.js',
    'quality/view.js', 'record-view.js', 'calendar-json-display.js', 'calendar-sources.js', 'rtt/view.js', 'rca/view.js',
    'layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js']) dom.window.eval(asset(name))
  dom.window.qaCalendarView.render(data, { areas: ALL_AREAS, metrics: ALL_METRICS }, dom.window.document)
  return { data, document: dom.window.document }
}
const lines = (document, id) => [...document.querySelectorAll(`.not-set-up[data-setup="${id}"]`)]
  .filter(node => !node.closest('[hidden]')).map(node => node.textContent)
const visibleText = document => [...document.querySelectorAll('#overview, #trends, #script-range, #feature-range, #quality-range, #rca-range, #daily-groups')]
  .filter(node => !node.hidden).map(node => node.textContent).join('\n')

it('areaSetup names each area with no installed source, and nothing once each is installed', () => {
  const body = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-27', '2026-10-28') })
  expect(areaSetup(body, [FEATURE]).map(entry => [entry.id, entry.reason])).toEqual([
    ['script-outcomes', 'SCRIPT_PRODUCER_NOT_INSTALLED'], ['rca-stages', 'RCA_STAGE_SOURCE_NOT_INSTALLED'],
    ['candidate-quality', 'FEATURE_UNCONFIGURED']])
  const installed = { ...body, sources: [{ envelope: { type: 'script-job-outcomes' } }],
    rca: { ...body.rca, stages: { ...body.rca.stages, status: 'complete' } } }
  expect(areaSetup(installed, [])).toEqual([])
  expect(areaSetup(body, [FEATURE]).every(entry => typeof entry.action === 'string' && entry.action.length > 0)).toBe(true)
})

it.each([['multi-day', '2026-10-27', '2026-10-29'], ['single-day', '2026-10-27', '2026-10-27']])(
  'each unconfigured area collapses to one Not set up line (%s)', (_, start, end) => {
    const { document } = page(start, end)
    for (const id of ['script-outcomes', 'rca-stages', 'local-feature-execution', 'candidate-quality']) {
      const found = lines(document, id)
      expect(found.length, id).toBe(1)
      expect(found[0], id).toMatch(/Not set up · \S/)
    }
    expect(document.querySelectorAll('.rca-series')).toHaveLength(0)
    expect(document.querySelectorAll('.script-trend, .script-day, .feature-day, .quality-candidate')).toHaveLength(0)
    expect(document.querySelector('#daily-groups').textContent).not.toContain('Candidate first-recorded cohort')
    expect(document.querySelector('#daily-groups').textContent).not.toContain('RCA · recorded stage events')
    expect(visibleText(document)).not.toContain('Unavailable')
  })

it('unknown-status days of an unconfigured area never print Unknown gap', () => {
  const { data, document } = page('2026-10-27', '2026-10-29')
  expect(data.feature.days.map(day => day.status)).toEqual(['unknown', 'unknown', 'unknown'])
  // M2: the line sits in the area's KPI card (candidate quality in its own panel); the trend grid holds live charts only.
  expect(document.querySelectorAll('#trends .not-set-up')).toHaveLength(0)
  const cards = [...document.querySelectorAll('#overview .not-set-up, #quality-range .not-set-up')].map(node => node.parentElement)
  expect(cards.map(card => card.querySelector('.not-set-up').dataset.setup).sort())
    .toEqual(['candidate-quality', 'local-feature-execution', 'rca-stages', 'script-outcomes'])
  expect(cards.every(card => card.children.length === 1 && !/Unknown gap|unknown/.test(card.textContent))).toBe(true)
  expect(document.querySelectorAll('#trends svg .rca-gap, #trends .feature-card svg')).toHaveLength(0)
})

it('an installed area keeps its full view', () => {
  const { document } = page('2026-10-27', '2026-10-29', () => [])
  expect(document.querySelectorAll('.not-set-up')).toHaveLength(0)
  expect(document.querySelectorAll('.rca-series')).toHaveLength(4)
})

it('the calendar response carries a Not set up step for each area with no installed source', async () => {
  const f = localFixture()
  catalog(f, [])
  const { server, url } = await startServer({ ...f, port: 0, sync: {} })
  try {
    const body = await (await fetch(`${url}/api/calendar?start=2026-10-27&end=2026-10-27`)).json()
    expect(body.setup.map(step => step.id)).toEqual(expect.arrayContaining(['script-outcomes', 'rca-stages']))
    const script = await fetch(`${url}/assets/setup-line.js`)
    expect(script.status).toBe(200)
    expect(await script.text()).toContain('qaSetupLine')
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(f.root, { recursive: true, force: true }) }
})
