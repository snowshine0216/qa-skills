import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const areas = [
  { id: 'rtt', name: 'RTT verification', unit: 'retained verification records', status: 'supported' },
  { id: 'script-fix', name: 'Script fix', unit: 'job TC outcomes', status: 'unavailable', reason: 'Producer unavailable', next: '#1154' },
  { id: 'rca', name: 'RCA', unit: 'recorded stage events', status: 'unavailable', reason: 'Stages unavailable', next: '#1141' },
  { id: 'feature-testing', name: 'Feature testing', unit: 'handled test cases', status: 'unavailable', reason: 'Projection unavailable', next: '#1155' },
]
const day = (date, status, retainedCount) => ({ date, rtt: { status, retainedCount,
  numerator: retainedCount, denominator: retainedCount, rate: retainedCount ? 1 : null,
  components: { passed: retainedCount, failed: 0, blocked: 0 }, recordIds: [], exclusions: [],
  coverage: { status: status === 'unknown' ? 'unknown' : 'complete', proof: [] } } })
export const projection = { schema: 'qa-progress-calendar-query/v1', mode: 'multi-day', areas,
  span: { rtt: { status: 'qualified', retainedCount: 1, numerator: 1, denominator: 1,
    rate: null, components: { passed: 1, failed: 0, blocked: 0 } } },
  days: [day('2026-10-27', 'complete', 1), day('2026-10-28', 'complete-empty', 0),
    day('2026-10-29', 'unknown', 0)], untimed: [], sources: [] }

export const settle = () => new Promise(resolve => setTimeout(resolve, 0))

export const DEFAULT_PAGE = 'http://127.0.0.1:8117/?start=2026-10-27&end=2026-10-29' +
  '&syncStart=2026-10-01&syncEnd=2026-10-26&area=rtt,rca&metric=rtt-outcomes&period=month'

export function startUi(response = projection, page = DEFAULT_PAGE) {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: page, pretendToBeVisual: true })
  const calls = []
  dom.window.fetch = async input => {
    calls.push(String(input))
    return String(input).startsWith('/api/calendar')
      ? { ok: true, json: async () => response }
      : { ok: true, json: async () => ({ records: [] }) }
  }
  const context = dom.getInternalVMContext()
  for (const name of ['render.js', 'record-view.js', 'record-ui.js',
    'calendar-state.js', 'calendar-json-display.js','calendar-sources.js', 'layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js', 'dashboard.js',
    'range/model.js', 'range/grid.js', 'range/popover.js', 'range/controller.js', 'range/drill.js']) {
    runInContext(asset(name), context)
  }
  return { dom, document: dom.window.document, calls }
}
