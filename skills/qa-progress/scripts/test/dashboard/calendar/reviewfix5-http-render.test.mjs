import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const hash = 'a'.repeat(64)
const window = { start: '2026-10-26T16:00:00Z', end: '2026-10-27T16:00:00Z',
  bounds: '[start,end)', timeZone: 'Asia/Shanghai' }
const complete = { stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete', gaps: [], window,
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: hash }] }
const unlocatable = { ...complete, window: null, observedAt: '2026-10-30T00:00:00Z',
  knowledgeCutoff: '2026-10-30T00:00:00Z' }
const disjoint = { ...complete, window: { ...window, start: '2026-10-30T16:00:00Z',
  end: '2026-10-31T16:00:00Z' } }
const roots = []
const servers = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')

function render(data) {
  const html = '<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>'
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  runInContext(asset('calendar-json-display.js'), dom.getInternalVMContext())
  runInContext(asset('calendar-sources.js'), dom.getInternalVMContext())
  runInContext(asset('layout/evidence-table.js'), dom.getInternalVMContext())
  runInContext(asset('calendar-view.js'), dom.getInternalVMContext())
  dom.window.qaCalendarView.render(data, { areas: ['rtt'], metrics: ['rtt-outcomes'] },
    dom.window.document)
  return dom
}

async function application(entries) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-1151-reviewfix5-')))
  roots.push(root)
  const coverageById = new Map()
  const sourceBytes = new Map()
  const sources = entries.map((entry, index) => {
    const path = `source-${index}.json`
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
      observedAt: complete.observedAt, items: [] })
    writeFileSync(join(root, path), body)
    sourceBytes.set(entry.id, body)
    coverageById.set(entry.id, { schema: 'qa-progress-calendar-coverage/v1',
      claims: entry.claims, diagnostics: [] })
    return { id: entry.id, type: 'item-snapshot', path, sha256: sha256(body) }
  })
  const options = { root, dbPath: join(root, 'metrics.sqlite'), sources,
    coverageNormalizer: source => coverageById.get(source.id) }
  expect((await admitApplicationRecords(options)).accepted).toBe(sources.length)
  const retained = readCalendarEvidence(options)
  expect((await admitApplicationRecords(options)).accepted).toBe(sources.length)
  expect(readCalendarEvidence(options)).toEqual(retained)
  const running = await startServer({ root, appDbPath: options.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  const data = await response.json()
  return { data, dom: render(data), response, retained, running, sourceBytes }
}

const cases = [
  ['control', [complete, unlocatable], { days: 2, referenceObservedAt: unlocatable.observedAt }],
  ['disjoint null', [complete, unlocatable, { ...disjoint, observedAt: null }],
    { days: 2, referenceObservedAt: unlocatable.observedAt }],
  ['disjoint future', [complete, unlocatable, { ...disjoint,
    observedAt: '2026-11-10T00:00:00Z', knowledgeCutoff: '2026-11-10T00:00:00Z' }],
  { days: 2, referenceObservedAt: unlocatable.observedAt }],
  ['reversed sources', [{ ...disjoint, observedAt: '2026-11-10T00:00:00Z',
    knowledgeCutoff: '2026-11-10T00:00:00Z' }, unlocatable, complete],
  { days: 2, referenceObservedAt: unlocatable.observedAt }],
  ['other population', [complete, unlocatable, { ...disjoint, window: null,
    populationKey: 'other', observedAt: null }],
  { days: 2, referenceObservedAt: unlocatable.observedAt }],
  ['overlapping unknown', [complete, unlocatable, { ...complete, observedAt: null }], null],
]

it.each(cases)('[AVM-1151-REVIEWFIX5] persists, reopens, serves and renders %s',
  async (_name, claims, expectedAge) => {
    const entries = claims.map((value, index) => ({ id: `source-${index}`, claims: [value] }))
    const app = await application(entries)
    expect(app.response.status).toBe(200)
    expect(app.data.days[0].rtt).toMatchObject({ status: 'partial', retainedCount: 0,
      coverage: { status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE',
        lastComplete: complete.knowledgeCutoff, lastCompleteAge: expectedAge } })
    expect(app.data.sources.map(item => item.coverage.claims[0])).toEqual(claims)
    const daily = app.dom.window.document.getElementById('daily-groups').textContent
    expect(daily).toContain('Historical complete coverage for 2026-10-27')
    expect(daily).toContain(expectedAge ? 'Age at latest known observation 2 days' : 'Age unavailable.')
    expect(app.dom.window.document.querySelectorAll('#sources details')).toHaveLength(claims.length)
    for (const link of app.dom.window.document.querySelectorAll('#sources a[href^="/api/evidence"]')) {
      const evidence = await fetch(new URL(link.getAttribute('href'), app.running.url))
      expect(evidence.status).toBe(200)
    }
    app.dom.window.close()
  })

it('[AVM-1151-REVIEWFIX5] disjoint evidence alone does not create historical age', async () => {
  const app = await application([{ id: 'complete', claims: [complete] },
    { id: 'disjoint', claims: [{ ...disjoint, observedAt: null }] }])
  expect(app.response.status).toBe(200)
  expect(app.data.days[0].rtt).toMatchObject({ status: 'complete-empty',
    reason: 'ZERO_DENOMINATOR', coverage: { status: 'complete' } })
  expect(app.data.days[0].rtt.coverage).not.toHaveProperty('lastCompleteAge')
  expect(app.dom.window.document.getElementById('daily-groups').textContent)
    .not.toContain('Historical complete coverage')
  app.dom.window.close()
})
