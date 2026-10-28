import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { captureHistory } from '../../../lib/history/capture.mjs'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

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
    diagnostics: [expect.objectContaining({ code: 'historical-population-partial',
      action: expect.stringContaining('authoritative history') })],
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
    populationKey: 'rtt-authoritative-verification-events', read: 'complete',
    historicalCoverage: 'partial', sourceDefinition: { sourceId: 'ai-verify-pass',
      parameterVersion: 'ai-verify-pass-query/v1', temporalCapability: 'current-state-selected' } })
  const day = projectCalendar({ ...evidence, range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day).toMatchObject({ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', rate: null })
})
