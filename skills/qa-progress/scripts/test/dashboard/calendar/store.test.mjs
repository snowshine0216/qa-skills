import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import * as store from '../../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const roots = []

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

function emptySourceFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-store-')))
  roots.push(root)
  const data = {
    schema: 'qa-progress-review-items/v1',
    sourceRef: 'retained/empty.json',
    observedAt: '2026-10-28T04:00:00Z',
    coverage: { state: 'complete' },
    items: [],
  }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'empty.json'), bytes)
  return {
    root,
    dbPath: join(root, 'metrics.sqlite'),
    sources: [{ id: 'empty-rtt', type: 'item-snapshot', path: 'empty.json', sha256: sha256(bytes) }],
  }
}

const exhaustiveCoverage = () => ({
  schema: 'qa-progress-calendar-coverage/v1',
  claims: [{
    stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
    read: 'complete', historicalCoverage: 'complete',
    window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
      bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
    observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-28T00:00:00.000Z',
    proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [],
  }],
  diagnostics: [],
})

it('reopens a zero-item source envelope without inventing retained records', async () => {
  const fixture = emptySourceFixture()
  await store.admitApplicationRecords(fixture)

  expect(store.readCalendarEvidence).toBeTypeOf('function')
  expect(store.readCalendarEvidence({ dbPath: fixture.dbPath })).toMatchObject({
    records: [],
    sources: [{
      id: 'empty-rtt',
      path: 'empty.json',
      envelope: { coverage: { state: 'complete' } },
      coverage: { schema: 'qa-progress-calendar-coverage/v1' },
    }],
  })
  expect(store.readCalendarEvidence({ dbPath: fixture.dbPath }).sources[0].envelope)
    .not.toHaveProperty('items')
})

it('persists an explicitly injected exhaustive zero-item claim while generic complete fields stay unproven', async () => {
  const generic = emptySourceFixture()
  await store.admitApplicationRecords(generic)
  expect(store.readCalendarEvidence({ dbPath: generic.dbPath }).sources[0].coverage)
    .toMatchObject({ claims: [], diagnostics: [{ code: 'historical-population-unproven' }] })

  const explicit = emptySourceFixture()
  await store.admitApplicationRecords({ ...explicit, coverageNormalizer: exhaustiveCoverage })
  expect(store.readCalendarEvidence({ dbPath: explicit.dbPath }).sources[0].coverage)
    .toEqual(exhaustiveCoverage())
})

it('rechecks a previously stored capture claim at projection time', async () => {
  const fixture = emptySourceFixture()
  const storedCaptureClaim = () => ({ ...exhaustiveCoverage(), claims: [{
    ...exhaustiveCoverage().claims[0], sourceDefinition: { sourceId: 'ai-verify-pass',
      parameterVersion: 'ai-verify-pass-query/v1', temporalCapability: 'exhaustive-historical-events',
      query: 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC',
      scopeMatched: true, recognizedTemporalCapability: 'current-state-selected' },
  }] })
  await store.admitApplicationRecords({ ...fixture, coverageNormalizer: storedCaptureClaim })

  const evidence = store.readCalendarEvidence({ dbPath: fixture.dbPath })
  expect(evidence.sources[0].coverage.claims[0].historicalCoverage).toBe('complete')
  const day = projectCalendar({ ...evidence,
    range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt
  expect(day).toMatchObject({ status: 'partial', reason: 'CURRENT_COVERAGE_PARTIAL', rate: null })
})

it('rejects direct same-ID changed content without changing the retained envelope', async () => {
  const fixture = emptySourceFixture()
  await store.admitApplicationRecords(fixture)
  const changed = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/changed.json',
    observedAt: '2026-10-28T05:00:00Z', items: [] }
  const changedBytes = JSON.stringify(changed)
  writeFileSync(join(fixture.root, 'empty.json'), changedBytes)

  await expect(store.admitApplicationRecords({ ...fixture, sources: [
    { ...fixture.sources[0], sha256: sha256(changedBytes) },
  ] })).rejects.toMatchObject({ code: 'SOURCE_ID_CONFLICT' })
  expect(store.readCalendarEvidence({ dbPath: fixture.dbPath })).toMatchObject({
    records: [], sources: [{ id: 'empty-rtt', sha256: fixture.sources[0].sha256 }],
  })
})

it('rolls back a source envelope and its item together before acknowledgement', async () => {
  const fixture = emptySourceFixture()
  await store.admitApplicationRecords(fixture)
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/item.json',
    observedAt: '2026-10-28T05:00:00Z', items: [{ id: 'jira:atomic', key: 'SYN-ATOMIC',
      stream: 'rtt', kind: 'verification', outcome: 'ai-verify-pass',
      eventTime: '2026-10-28T01:00:00Z', metadata: { issueId: 'atomic' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(fixture.root, 'item.json'), bytes)

  await expect(store.admitApplicationRecords({ ...fixture, sources: [
    { id: 'atomic-source', type: 'item-snapshot', path: 'item.json', sha256: sha256(bytes) },
  ], fault: point => { if (point === 'before-commit') throw new Error('INJECTED_FAILURE') } }))
    .rejects.toThrow('INJECTED_FAILURE')
  expect(store.readCalendarEvidence({ dbPath: fixture.dbPath })).toMatchObject({
    records: [], sources: [{ id: 'empty-rtt' }],
  })
})

it('omits optional undefined envelope fields and reopens date precision in a fresh process', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-calendar-optional-')))
  roots.push(root)
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/date-only.json',
    observedDate: '2026-10-28', items: [] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'date-only.json'), bytes)
  const dbPath = join(root, 'metrics.sqlite')
  const source = { id: 'date-only-empty', type: 'item-snapshot', path: 'date-only.json',
    sha256: sha256(bytes), observedAt: undefined }
  await store.admitApplicationRecords({ root, dbPath, sources: [source] })

  const reopened = store.readCalendarEvidence({ dbPath })
  expect(reopened.sources[0].envelope).not.toHaveProperty('observedAt')
  expect(reopened.sources[0].envelope).toMatchObject({ observedDate: '2026-10-28' })
  const reader = new URL('../fixtures/calendar-envelope-reader.mjs', import.meta.url)
  const child = spawnSync(process.execPath, [reader.pathname, dbPath], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
  expect(child.status, child.stderr).toBe(0)
  expect(JSON.parse(child.stdout).sources[0].envelope).toMatchObject({ observedDate: '2026-10-28' })
  await store.admitApplicationRecords({ root, dbPath, sources: [source] })
  expect(store.readCalendarEvidence({ dbPath })).toEqual(reopened)
})
