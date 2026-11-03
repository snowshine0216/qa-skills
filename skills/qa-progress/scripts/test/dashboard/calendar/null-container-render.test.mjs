import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const roots = []
const servers = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

const claim = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

function render(data) {
  const dom = new JSDOM('<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>',
    { runScripts: 'outside-only' })
  const context = dom.getInternalVMContext()
  runInContext(asset('calendar-json-display.js'), context)
  runInContext(asset('calendar-sources.js'), context)
  runInContext(asset('calendar-view.js'), context)
  dom.window.qaCalendarView.render(data, { areas: ['rtt'], metrics: ['rtt-outcomes'] },
    dom.window.document)
  return dom
}

async function application(field) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-1151-null-container-')))
  roots.push(root)
  const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'source.json',
    observedAt: claim.observedAt, items: [] })
  writeFileSync(join(root, 'source.json'), body)
  const source = { id: `null-${field}`, type: 'item-snapshot', path: 'source.json',
    sha256: sha256(body) }
  const coverage = { schema: 'qa-progress-calendar-coverage/v1', claims: [claim], diagnostics: [],
    [field]: null }
  const options = { root, dbPath: join(root, 'metrics.sqlite'), sources: [source],
    coverageNormalizer: () => coverage }
  expect((await admitApplicationRecords(options)).accepted).toBe(1)
  const retained = readCalendarEvidence(options)
  await admitApplicationRecords(options)
  expect(readCalendarEvidence(options)).toEqual(retained)
  const running = await startServer({ root, appDbPath: options.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(response.status).toBe(200)
  const data = await response.json()
  expect(data.sources[0].coverage[field]).toBeNull()
  return { data, dom: render(data) }
}

it.each([
  ['claims', 'Raw claims container null', 'qualified'],
  ['diagnostics', 'Raw diagnostics container null', 'complete-interval'],
])('shows persisted explicit coverage.%s null as an inert raw container', async (
  field, expectedText, expectedState,
) => {
  const app = await application(field)
  try {
    const source = app.dom.window.document.getElementById('sources')
    expect(source.textContent).toContain(expectedText)
    expect(source.querySelector('null')).toBeNull()
    expect(app.data.sources[0].qualification.claims[0]?.state ?? 'qualified').toBe(expectedState)
  } finally { app.dom.window.close() }
})
