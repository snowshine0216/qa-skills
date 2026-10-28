import { expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'

const complete = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00.000Z', knowledgeCutoff: '2026-10-30T00:00:00.000Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}
const failed = { ...complete, window: null, read: 'failed', historicalCoverage: 'partial',
  observedAt: '2026-10-29T00:00:00.000Z', gaps: [{ code: 'failed-history' }] }

const coverageNormalizer = source => ({ schema: 'qa-progress-calendar-coverage/v1',
  claims: [source.id === 'uncertain' ? failed : complete], diagnostics: [] })

function fixture(order) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-reviewfix2-reopen-')))
  const sources = order.map(id => {
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1',
      sourceRef: `${id}.json`, observedAt: complete.observedAt, items: [] })
    writeFileSync(join(root, `${id}.json`), body)
    return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(body) }
  })
  return { root, dbPath: join(root, 'metrics.sqlite'), sources }
}

const close = server => new Promise(resolve => server.close(resolve))

it('[I16][1151-ADV-P2-UNLOCATABLE-INTERVAL] replay and reopen preserve qualifying failed claim through HTTP', async () => {
  for (const order of [['complete', 'uncertain'], ['uncertain', 'complete']]) {
    const data = fixture(order)
    let running
    try {
      await admitApplicationRecords({ ...data, coverageNormalizer })
      await admitApplicationRecords({ ...data, coverageNormalizer })
      const reopened = readCalendarEvidence({ dbPath: data.dbPath })
      expect(reopened.records).toEqual([])
      expect(reopened.sources.find(source => source.id === 'complete')?.coverage.claims[0])
        .toMatchObject({ read: 'complete' })
      expect(reopened.sources.find(source => source.id === 'uncertain')?.coverage.claims[0])
        .toMatchObject({ read: 'failed', window: null })
      running = await startServer({ root: data.root, appDbPath: data.dbPath, port: 0 })
      const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
      expect(response.status).toBe(200)
      expect((await response.json()).days[0].rtt).toMatchObject({
        status: 'partial', reason: 'COVERAGE_INTERVAL_UNLOCATABLE', retainedCount: 0,
      })
    } finally {
      if (running) await close(running.server)
      rmSync(data.root, { recursive: true, force: true })
    }
  }
})

it('[I15] rejects a wrong-hash source before normalization without revoking valid proof', async () => {
  const data = fixture(['complete'])
  try {
    await admitApplicationRecords({ ...data, coverageNormalizer })
    const before = readCalendarEvidence({ dbPath: data.dbPath })
    const rejected = { ...data.sources[0], id: 'rejected', sha256: '0'.repeat(64) }
    const guardedNormalizer = source => {
      if (source.id === 'rejected') throw new Error('REJECTED_SOURCE_REACHED_NORMALIZER')
      return coverageNormalizer(source)
    }
    const intake = await admitApplicationRecords({ ...data, sources: [rejected],
      coverageNormalizer: guardedNormalizer })
    expect(intake).toEqual({ accepted: 0,
      rejected: [{ id: 'rejected', code: 'HASH_MISMATCH' }] })
    const after = readCalendarEvidence({ dbPath: data.dbPath })
    expect(after).toEqual(before)
    expect(after.sources.some(source => source.id === 'rejected')).toBe(false)
    expect(projectCalendar({ ...after,
      range: calendarRange('2026-10-27', '2026-10-27') }).days[0].rtt)
      .toMatchObject({ status: 'complete-empty', reason: 'ZERO_DENOMINATOR' })
  } finally {
    rmSync(data.root, { recursive: true, force: true })
  }
})

it('[I16] keeps the synthetic complete-empty control nonvacuous after reopen and HTTP', async () => {
  const data = fixture(['complete'])
  let running
  try {
    await admitApplicationRecords({ ...data, coverageNormalizer })
    expect(readCalendarEvidence({ dbPath: data.dbPath }).sources[0].coverage.claims[0])
      .toEqual(complete)
    running = await startServer({ root: data.root, appDbPath: data.dbPath, port: 0 })
    const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
    expect(response.status).toBe(200)
    expect((await response.json()).days[0].rtt).toMatchObject({
      status: 'complete-empty', reason: 'ZERO_DENOMINATOR', retainedCount: 0,
      coverage: { status: 'complete', reason: 'EXHAUSTIVE_POPULATION_PROVEN' },
    })
  } finally {
    if (running) await close(running.server)
    rmSync(data.root, { recursive: true, force: true })
  }
})
