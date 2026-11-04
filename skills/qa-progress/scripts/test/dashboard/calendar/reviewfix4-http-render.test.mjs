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
const base = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: hash }], gaps: [],
}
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
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-1151-reviewfix4-')))
  roots.push(root)
  const coverageById = new Map()
  const sources = entries.map((entry, index) => {
    const path = `source-${index}.json`
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
      observedAt: base.observedAt, items: [] })
    writeFileSync(join(root, path), body)
    coverageById.set(entry.id, { schema: 'qa-progress-calendar-coverage/v1',
      claims: entry.claims, diagnostics: entry.diagnostics ?? [] })
    return { id: entry.id, type: 'item-snapshot', path, sha256: sha256(body) }
  })
  const options = { root, dbPath: join(root, 'metrics.sqlite'), sources,
    coverageNormalizer: source => coverageById.get(source.id) }
  expect((await admitApplicationRecords(options)).accepted).toBe(sources.length)
  const retained = readCalendarEvidence(options)
  await admitApplicationRecords(options)
  expect(readCalendarEvidence(options)).toEqual(retained)
  const running = await startServer({ root, appDbPath: options.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  const data = response.status === 200 ? await response.json() : null
  return { response, data, retained, dom: data ? render(data) : null }
}

it('[1151-ADV-P2-DIGEST-COERCION] array digest cannot prove complete-empty', async () => {
  const app = await application([{ id: 'array-digest', claims: [{ ...base,
    proofRefs: [{ path: 'synthetic/proof.json', sha256: [hash] }] }] }])
  expect(app.response.status).toBe(200)
  expect(app.data.days[0].rtt).toMatchObject({ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL' })
  expect(app.data.sources[0].qualification.claims[0]).toMatchObject({
    state: 'qualified', reason: 'COVERAGE_PROOF_REFS_INVALID',
  })
  app.dom.window.close()
})

it('[1151-ADV-P2-DIGEST-COERCION] shadow digest keeps HTTP and rendering available', async () => {
  const malformed = { ...base, observedAt: '2026-10-29T00:00:00Z',
    proofRefs: [{ path: 'synthetic/shadow.json', sha256: { toString: null } }] }
  const app = await application([{ id: 'older-valid', claims: [base] },
    { id: 'shadow-digest', claims: [malformed] }])
  expect(app.response.status).toBe(200)
  expect(app.data.days[0].rtt.coverage.lastComplete).toBe(base.knowledgeCutoff)
  expect(app.dom.window.document.querySelectorAll('#sources details')).toHaveLength(2)
  expect(app.dom.window.document.getElementById('sources').textContent).toContain('{"toString":null}')
  app.dom.window.close()
})

it.each([
  ['stream', { toString: null }, 'COVERAGE_STREAM_MISMATCH'],
  ['read', { toString: 'producer text' }, 'COVERAGE_INCOMPLETE'],
])('[1151-ADV-P2-CLAIM-DISPLAY-COERCION] renders shadowed %s as data', async (field, value, reason) => {
  const malformed = { ...base, observedAt: '2026-10-29T00:00:00Z', [field]: value }
  const app = await application([{ id: 'older-valid', claims: [base] },
    { id: `shadow-${field}`, claims: [malformed] }])
  expect(app.response.status).toBe(200)
  expect(app.data.sources[1].qualification.claims[0].reason).toBe(reason)
  expect(() => app.dom.window.document.getElementById('sources').textContent).not.toThrow()
  expect(app.dom.window.document.querySelectorAll('#sources details')).toHaveLength(2)
  expect(app.dom.window.document.getElementById('sources').textContent).toContain(JSON.stringify(value))
  app.dom.window.close()
})

it('[1151-SPEC-P3-RAW-SCALAR-INSPECTION] shows escaped retained scalar claim', async () => {
  const raw = 'RETAINED SCALAR <CLAIM> & "quoted"'
  const app = await application([{ id: 'scalar-claim', claims: [raw] }])
  expect(app.response.status).toBe(200)
  const sources = app.dom.window.document.getElementById('sources')
  expect(sources.textContent).toContain(raw)
  expect(sources.querySelector('claim')).toBeNull()
  expect(sources.innerHTML).toContain('&lt;CLAIM&gt;')
  expect(app.data.sources[0].coverage.claims[0]).toBe(raw)
  app.dom.window.close()
})

it.each([
  ['ambiguous', { ...base, observedAt: null }, 'COVERAGE_OBSERVATION_AMBIGUOUS',
    'Competing retained evidence observations cannot be ordered.'],
  ['partial', { ...base, read: 'failed', historicalCoverage: 'partial',
    observedAt: '2026-10-29T00:00:00Z', gaps: [{ code: 'failed-history' }] },
  'CURRENT_COVERAGE_PARTIAL', 'Current retained evidence does not establish complete coverage.'],
  ['unlocatable', { ...base, window: null, read: 'failed', historicalCoverage: 'partial',
    observedAt: '2026-10-29T00:00:00Z', gaps: [{ code: 'failed-history' }] },
  'COVERAGE_INTERVAL_UNLOCATABLE', 'A possibly relevant retained claim has no usable interval.'],
])('[1151-SPEC-P2-CURRENT-DAILY-REASON] shows %s cause beside history', async (
  name, current, reason, explanation,
) => {
  const app = await application([{ id: 'older-valid', claims: [base] },
    { id: `current-${name}`, claims: [current] }])
  expect(app.response.status).toBe(200)
  expect(app.data.days[0].rtt.coverage).toMatchObject({ reason, lastComplete: base.knowledgeCutoff })
  const daily = app.dom.window.document.getElementById('daily-groups').textContent
  expect(daily).toContain(explanation)
  expect(daily).toContain('Historical complete coverage for 2026-10-27')
  app.dom.window.close()
})

const displayValues = [null, false, 0, '<retained & string>', [],
  { toString: null }, { valueOf: null, toString: null },
  { toJSON: 'retained data', nested: '<not markup>' }]
const displayFields = ['stream', 'populationKey', 'read', 'historicalCoverage',
  'observedAt', 'knowledgeCutoff', 'observedPrecision', 'window']

it.each(displayFields.flatMap(field => displayValues.map((value, index) => [field, index, value])))(
  '[1151-ADV-P2-CLAIM-DISPLAY-COERCION] renders %s JSON shape %s through persisted HTTP data',
  async (field, _index, value) => {
    const app = await application([{ id: `shape-${field}-${_index}`,
      claims: [{ ...base, [field]: value }] }])
    expect(app.response.status).toBe(200)
    const retained = app.data.sources[0].coverage.claims[0][field]
    const expected = typeof retained === 'string' ? retained : JSON.stringify(retained)
    expect(app.dom.window.document.getElementById('sources').textContent).toContain(expected)
    expect(app.dom.window.document.getElementById('mode-heading').textContent).toContain('2026-10-27')
    app.dom.window.close()
  },
)

it('renders malformed claim and diagnostic containers and entries as inert raw JSON', async () => {
  const claims = [null, false, 0, '', [], ['<nested claim>']]
  const diagnostics = [null, false, 0, '<diagnostic>', [],
    { code: { toString: null }, action: { toJSON: 'data', html: '<action>' } }]
  const app = await application([
    { id: 'entry-shapes', claims, diagnostics },
    { id: 'container-shapes', claims: { length: 0 }, diagnostics: { toString: null } },
  ])
  expect(app.response.status).toBe(200)
  const text = app.dom.window.document.getElementById('sources').textContent
  const retained = app.data.sources.find(source => source.id === 'entry-shapes').coverage
  for (const value of [...retained.claims, ...retained.diagnostics]) {
    expect(text).toContain(typeof value === 'string' ? value : JSON.stringify(value))
  }
  expect(text).toContain('Raw claims container {"length":0}')
  expect(text).toContain('Raw diagnostics container {"toString":null}')
  app.dom.window.close()
})

it('keeps direct malformed observation, link, and sidecar adapter values inspectable', () => {
  const source = { id: 'adapter-control', path: 'adapter.json', sha256: hash,
    envelope: { updatedAt: { toString: null }, inputs: [{ path: { toString: null } }],
      downloads: { length: 0 } },
    coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [base], diagnostics: [] },
    qualification: { schema: 'qa-progress-calendar-source-qualification/v1',
      metricId: 'rtt-outcomes', claims: [{ claimIndex: 0, state: 'qualified',
        reason: { toString: null } }], diagnostics: [] } }
  const data = { schema: 'qa-progress-calendar-query/v1', mode: 'single-day', areas: [
    { id: 'rtt', name: 'RTT', unit: 'retained verification records', status: 'supported' }],
  days: [{ date: '2026-10-27', rtt: { status: 'partial', reason: 'constructor', retainedCount: 0,
    components: { passed: 0, failed: 0, blocked: 0 }, recordIds: [], exclusions: [], unresolved: [],
    coverage: { status: 'partial', reason: 'toString', proof: [] } } }], untimed: [], sources: [source] }
  const dom = render(data)
  try {
    const text = dom.window.document.body.textContent
    expect(text).toContain('Observed at {"toString":null}')
    expect(text).toContain('Raw input [0] {"path":{"toString":null}}')
    expect(text).toContain('Raw artifact references {"length":0}')
    expect(text).toContain('Qualification {"toString":null}')
    expect(text).toContain('current qualification constructor')
  } finally { dom.window.close() }
})
