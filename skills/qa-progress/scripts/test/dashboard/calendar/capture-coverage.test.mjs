import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { captureHistory } from '../../../lib/history/capture.mjs'
import { publishCapture } from '../../../lib/history/manifest.mjs'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const calendarDisplay = readFileSync(new URL('../../../lib/dashboard/assets/calendar-json-display.js', import.meta.url), 'utf8')
const calendarSources = readFileSync(new URL('../../../lib/dashboard/assets/calendar-sources.js', import.meta.url), 'utf8')
const calendarView = readFileSync(new URL('../../../lib/dashboard/assets/calendar-view.js', import.meta.url), 'utf8')

function renderSources(data) {
  const html = '<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>'
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  runInContext(calendarDisplay, dom.getInternalVMContext())
  runInContext(calendarSources, dom.getInternalVMContext())
  runInContext(calendarView, dom.getInternalVMContext())
  dom.window.qaCalendarView.render(data, { areas: ['rtt'], metrics: ['rtt-outcomes'] },
    dom.window.document)
  return dom
}

const qaPlans = async () => ({ status: 'complete', skipped: [], runs: [{
  issueId: 'SYN-1/run', key: 'SYN-1/run', feature: 'SYN-1', run: 'run',
  startedAt: '2026-10-27T01:00:00Z', summary: { tc: { total: 1, pass: 1,
    fail: 0, blocked: 0, notRun: 0 }, trueFails: [], falseFails: [], awaiting: [], blocked: [] } }] })

async function capturedSource(root, sourceId = 'qa-plans', readers = { qaPlans }) {
  const capture = await captureHistory({ captureId: 'calendar-receipt', from: '2026-10-27',
    until: '2026-10-28', timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture',
    sources: [{ sourceId }] }, { fixtureRoot: root,
    clock: () => '2026-10-29T00:00:00Z', readers })
  const seal = join(capture.capturePath, 'ledger/capture.json')
  return { id: 'verified-capture', type: 'capture-receipt', path: relative(root, seal),
    sha256: sha256(readFileSync(seal)), window: capture.window,
    knowledgeCutoff: '2026-10-30T00:00:00Z' }
}

async function contradictorySource(root, sourceId, changes = {}) {
  const capture = await captureHistory({ captureId: `contradictory-${sourceId}`, from: '2026-10-27',
    until: '2026-10-28', timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture',
    sources: [{ sourceId }] }, { fixtureRoot: root, clock: () => '2026-10-29T00:00:00Z',
    readers: { jira: async () => ({ issues: [] }) } })
  const ref = capture.receipts[0]
  const receiptPath = join(capture.capturePath, ref.path)
  const original = JSON.parse(readFileSync(receiptPath))
  const receipt = { ...original, historicalCoverage: 'complete', gaps: [], ...changes }
  const bytes = `${JSON.stringify(receipt)}\n`
  writeFileSync(receiptPath, bytes)
  const updated = { ...ref, hash: sha256(bytes) }
  const key = digestValue(receipt.definition).slice(0, 24)
  writeFileSync(join(capture.capturePath, 'ledger', `${key}.json`), JSON.stringify({ attempts: [updated] }))
  publishCapture(capture.capturePath, { ...capture, sources: [receipt], receipts: [updated] })
  const seal = join(capture.capturePath, 'ledger/capture.json')
  return { id: `verified-${sourceId}`, type: 'capture-receipt', path: relative(root, seal),
    sha256: sha256(readFileSync(seal)), window: capture.window,
    knowledgeCutoff: '2026-10-30T00:00:00Z' }
}

it('retains verified capture receipt limits and source definition without certifying RTT complete', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-capture-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath, sources: [await capturedSource(root)] })
  const evidence = readCalendarEvidence({ dbPath })

  expect(evidence.sources[0].coverage).toMatchObject({
    claims: [{ stream: 'feature-testing', populationKey: 'feature-testing-execution-runs',
      read: 'complete', historicalCoverage: 'partial', observedAt: '2026-10-29T00:00:00.000Z',
      knowledgeCutoff: '2026-10-30T00:00:00.000Z',
      sourceDefinition: { sourceId: 'qa-plans', parameterVersion: 'qa-plans-runs/v1',
        temporalCapability: 'current-state-selected' },
      proofRefs: [expect.objectContaining({ path: expect.stringContaining('receipt.json'),
        sha256: expect.stringMatching(/^[a-f0-9]{64}$/) })] }],
    diagnostics: [expect.objectContaining({ code: 'current-state-population-narrow',
      action: expect.stringContaining('authoritative verification-event history') })],
  })
  const projection = projectCalendar({ ...evidence,
    range: calendarRange('2026-10-27', '2026-10-27') })
  expect(projection.days[0].rtt).toMatchObject({ status: 'unknown', rate: null })
})

it('keeps a verified current-state RTT receipt partial instead of complete-empty', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-rtt-capture-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const jira = async () => ({ issues: [] })
  await admitApplicationRecords({ root, dbPath,
    sources: [await capturedSource(root, 'ai-verify-pass', { jira })] })
  const evidence = readCalendarEvidence({ dbPath })
  expect(evidence.sources[0].coverage.claims[0]).toMatchObject({ stream: 'rtt',
    populationKey: 'rtt-current-pass-membership', read: 'complete',
    historicalCoverage: 'partial', sourceDefinition: { sourceId: 'ai-verify-pass',
      parameterVersion: 'ai-verify-pass-query/v1', temporalCapability: 'current-state-selected' } })
  const day = projectCalendar({ ...evidence, range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day).toMatchObject({ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER', rate: null })
})

it('rejects a resealed pass-only current-state receipt as full RTT population proof', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-contradictory-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath,
    sources: [await contradictorySource(root, 'ai-verify-pass')] })

  const evidence = readCalendarEvidence({ dbPath })
  const day = projectCalendar({ ...evidence,
    range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day).toMatchObject({ rate: null })
  expect(day.status).not.toBe('complete-empty')
  expect(day.coverage).not.toMatchObject({
    status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN',
  })
})

it('labels a contradictory admitted current-state receipt as an unverified source claim', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-caption-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath,
    sources: [await contradictorySource(root, 'ai-verify-pass')] })
  const data = projectCalendar({ ...readCalendarEvidence({ dbPath }),
    range: calendarRange('2026-10-27', '2026-10-27') })
  const dom = renderSources(data)
  try {
    const text = dom.window.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).not.toContain('Last known complete cutoff')
    expect(text).toContain('Source-reported historical coverage complete')
    expect(text).toContain('Does not establish complete coverage for this metric population and interval')
    expect(text).toContain('current-state-population-narrow')
    expect(dom.window.document.querySelector('#sources a')?.textContent).toContain('Inspect immutable source')
  } finally { dom.window.close() }
})

it.each(['ai-verify-failed', 'ai-verify-blocked'])(
  'keeps the %s selector narrower than the verification-event population', async sourceId => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), `avm-calendar-${sourceId}-`)))
    roots.push(root)
    const dbPath = join(root, 'metrics.sqlite')
    await admitApplicationRecords({ root, dbPath, sources: [await contradictorySource(root, sourceId)] })
    const day = projectCalendar({ ...readCalendarEvidence({ dbPath }),
      range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
    expect(day).toMatchObject({ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER', rate: null })
  },
)

it.each([
  ['missing capability', { temporalCapability: undefined }],
  ['spoofed capability', { temporalCapability: 'exhaustive-historical-events' }],
  ['mismatched query', { query: 'labels is not empty' }],
  ['mismatched version', { parameterVersion: 'ai-verify-pass-query/v77' }],
])('does not promote a pass selector with %s', async (_name, changes) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-selector-negative-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath,
    sources: [await contradictorySource(root, 'ai-verify-pass', changes)] })
  const day = projectCalendar({ ...readCalendarEvidence({ dbPath }),
    range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day.status).not.toBe('complete-empty')
  expect(day.coverage.status).not.toBe('complete')
})

it('does not union all three current selectors into exhaustive event history', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-all-selectors-')))
  roots.push(root)
  const dbPath = join(root, 'metrics.sqlite')
  const sources = await ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked']
    .reduce(async (pending, sourceId) => [...await pending,
      await contradictorySource(root, sourceId)], Promise.resolve([]))
  await admitApplicationRecords({ root, dbPath, sources })
  const day = projectCalendar({ ...readCalendarEvidence({ dbPath }),
    range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day).toMatchObject({ status: 'partial', reason: 'COVERAGE_POPULATION_NARROWER', rate: null })
})
