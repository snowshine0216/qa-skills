import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
const assets = new URL('../../../lib/dashboard/assets/', import.meta.url)
test('Feature review distinguishes TCs from runs, unknown days from zero and exposes read-only original clocks', () => {
  const dom = new JSDOM('<section id="feature-range"></section>', { runScripts: 'outside-only' })
  dom.window.eval(readFileSync(new URL('render.js', assets), 'utf8'))
  dom.window.eval(readFileSync(new URL('feature-execution/view.js', assets), 'utf8'))
  for (const name of ['calendar-json-display.js', 'layout/trend-chart.js']) dom.window.eval(readFileSync(new URL(name, assets), 'utf8'))
  const summary = { recorded: { handled: 12, total: 13, pass: 9, fail: 2, blocked: 1, notRun: 1 },
    runs: { eligible: 1, finished: 0, running: 1, paused: 0 }, status: 'partial', completeTotal: null, exclusions: [], executions: [] }
  const view = dom.window.qaFeatureView
  view.render({ span: summary, sourceRead: { state: 'failed' }, days: [{ date: '2026-10-27', ...summary },
    { date: '2026-10-28', ...summary, recorded: null }] }, dom.window.document, true)
  expect(dom.window.document.body.textContent).toContain('12 handled TCs')
  expect(dom.window.document.body.textContent).toContain('1 running')
  expect(dom.window.document.body.textContent).toContain('failed')
  expect(view.trends({ days: [{ date: '2026-10-27', ...summary }, { date: '2026-10-28', ...summary, recorded: null }] })).toContain('unknown')
  expect(view.recordHtml({ rawValue: { key: 'BCIN-1/run', startedAt: '2026-10-27T15:55:00Z', runState: 'running',
    rawHeader: 'Run: 2026-10-27 23:55', sourceHash: 'a'.repeat(64), lineage: {} }, sourceRevisions: [], observedAt: '2026-10-29T00:00:00Z' })).toContain('Read-only')
  expect(view.recordHtml({ rawValue: { lineage: { relation: 'reclassification' } }, sourceRevisions: [] })).toContain('View header time')
  dom.window.close()
})
