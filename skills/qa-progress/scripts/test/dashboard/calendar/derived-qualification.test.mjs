import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { settle, startUi } from './ui-fixture.mjs'

const roots = []
const servers = []
const complete = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete',
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z',
  proofRefs: [{ path: 'synthetic/proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

function fixtureSources(entries) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-derived-qualification-')))
  const fixtures = entries.map(({ id, claim, claims }) => {
    const path = `${id}.json`
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1',
      sourceRef: path, observedAt: complete.observedAt, items: [] })
    writeFileSync(join(root, path), body)
    return { id, claims: claims ?? [claim],
      descriptor: { id, type: 'item-snapshot', path, sha256: sha256(body) } }
  })
  roots.push(root)
  return {
    root,
    dbPath: join(root, 'metrics.sqlite'),
    sources: fixtures.map(({ descriptor }) => descriptor),
    coverageNormalizer: source => ({ schema: 'qa-progress-calendar-coverage/v1',
      claims: fixtures.find(({ id }) => id === source.id).claims, diagnostics: [] }),
  }
}

const fixture = claim => fixtureSources([{ id: 'malformed', claim }])

async function persistDataAndRender(data) {
  expect((await admitApplicationRecords(data)).accepted).toBe(data.sources.length)
  const before = readCalendarEvidence(data)
  expect((await admitApplicationRecords(data)).accepted).toBe(data.sources.length)
  expect(readCalendarEvidence(data)).toEqual(before)
  const running = await startServer({ root: data.root, appDbPath: data.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(response.status).toBe(200)
  const projection = await response.json()
  const ui = startUi(projection)
  await settle()
  return { projection, ui }
}

const persistAndRender = (claim, order = null) =>
  persistDataAndRender(order == null ? fixture(claim) : fixtureSources(order))

it.each([
  ['string', ''],
  ['object', { length: 0 }],
])('[1151-STD-P2-GAP-SHAPE-QUALIFICATION] rejects malformed %s gaps across query and render',
  async (_kind, gaps) => {
    const { projection, ui } = await persistAndRender({ ...complete, gaps })
    try {
      expect(projection.days[0].rtt).toMatchObject({ status: 'partial',
        reason: 'CURRENT_COVERAGE_PARTIAL', coverage: { lastComplete: null } })
      expect.soft(projection.sources[0]).toMatchObject({ qualification: { claims: [{ claimIndex: 0,
        state: 'qualified', reason: 'COVERAGE_GAPS_INVALID' }] } })
      const sourceText = ui.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
      expect.soft(sourceText).toContain('Does not establish complete coverage for this metric population and interval.')
      expect.soft(sourceText).not.toContain('Verified complete history')
      expect.soft(sourceText).not.toContain('Last known complete cutoff')
      expect.soft(sourceText).toContain(JSON.stringify(gaps))
    } finally {
      ui.dom.window.close()
    }
  })

it('[1151-ADV-P2-NULL-PROOF-RENDER] retains a null proof reference without clearing the calendar',
  async () => {
    const { projection, ui } = await persistAndRender({ ...complete, proofRefs: [null] })
    try {
      expect(projection.days[0].rtt).toMatchObject({ status: 'partial',
        reason: 'CURRENT_COVERAGE_PARTIAL' })
      expect(projection.sources[0].qualification.claims[0]).toMatchObject({
        state: 'qualified', reason: 'COVERAGE_PROOF_REFS_INVALID',
      })
      expect(ui.document.getElementById('mode-heading').textContent).toContain('2026-10-27')
      expect(ui.document.getElementById('status').textContent).not.toContain('Calendar unavailable')
      expect(ui.document.getElementById('sources').textContent).toContain('Proof [null]')
    } finally {
      ui.dom.window.close()
    }
  })

it('keeps the valid empty-gap persistence path as a nonvacuous complete-empty control', async () => {
  const { projection, ui } = await persistAndRender(complete)
  try {
    expect(projection.days[0].rtt).toMatchObject({ status: 'complete-empty',
      reason: 'ZERO_DENOMINATOR', retainedCount: 0 })
    expect(projection.sources[0].qualification.claims[0]).toMatchObject({
      state: 'complete-interval', reason: 'EXHAUSTIVE_INTERVAL_PROVEN',
    })
    const text = ui.document.getElementById('sources').textContent
    expect(text).toContain('Verified complete coverage for the declared interval')
    expect(text).not.toContain('Last known complete cutoff')
  } finally {
    ui.dom.window.close()
  }
})

it('does not turn a valid half-day interval into a whole-day historical caption', async () => {
  const halfDay = { ...complete, window: { ...complete.window,
    end: '2026-10-27T04:00:00.000Z' } }
  const { projection, ui } = await persistAndRender(halfDay)
  try {
    expect(projection.days[0].rtt.coverage).toMatchObject({ status: 'partial',
      reason: 'COVERAGE_INTERVAL_GAP', lastComplete: null })
    expect(ui.document.getElementById('sources').textContent)
      .toContain('Verified complete coverage for the declared interval')
    expect(ui.document.getElementById('daily-groups').textContent)
      .not.toContain('Historical complete coverage')
  } finally {
    ui.dom.window.close()
  }
})

it.each([
  ['missing', undefined],
  ['null', null],
  ['empty', ''],
])('[1151-ADV-P2-UNIDENTIFIED-POPULATION] %s population qualifies current totals',
  async (_kind, populationKey) => {
    const uncertain = { ...complete, read: 'failed', historicalCoverage: 'partial',
      observedAt: '2026-10-29T00:00:00Z', gaps: [{ code: 'failed-history' }] }
    if (populationKey !== undefined) uncertain.populationKey = populationKey
    else delete uncertain.populationKey
    for (const order of [
      [{ id: 'older', claim: complete }, { id: 'uncertain', claim: uncertain }],
      [{ id: 'uncertain', claim: uncertain }, { id: 'older', claim: complete }],
      [{ id: 'combined', claims: [complete, uncertain] }],
      [{ id: 'combined', claims: [uncertain, complete] }],
    ]) {
      const { projection, ui } = await persistAndRender(null, order)
      try {
        expect(projection.days[0].rtt).toMatchObject({ status: 'partial',
          reason: 'CURRENT_COVERAGE_PARTIAL', coverage: {
            lastComplete: complete.knowledgeCutoff,
          } })
        const text = ui.document.getElementById('daily-groups').textContent.replace(/\s+/g, ' ')
        expect(text).toContain('Historical complete coverage for 2026-10-27')
        expect(text).toContain(complete.knowledgeCutoff)
      } finally {
        ui.dom.window.close()
      }
    }
  })

it.each([
  ['known different population', { ...complete, populationKey: 'rtt-current-pass-membership',
    read: 'failed', historicalCoverage: 'partial', observedAt: '2026-10-29T00:00:00Z',
    gaps: [{ code: 'failed-history' }] }],
  ['known disjoint window', { ...complete, populationKey: null,
    window: { ...complete.window, start: '2026-10-27T16:00:00.000Z',
      end: '2026-10-28T16:00:00.000Z' }, read: 'failed', historicalCoverage: 'partial',
    observedAt: '2026-10-29T00:00:00Z', gaps: [{ code: 'failed-history' }] }],
])('preserves independent completeness for the %s control', async (_name, control) => {
  const { projection, ui } = await persistAndRender(null, [
    { id: 'older', claim: complete }, { id: 'control', claim: control },
  ])
  try {
    expect(projection.days[0].rtt).toMatchObject({ status: 'complete-empty',
      reason: 'ZERO_DENOMINATOR' })
  } finally {
    ui.dom.window.close()
  }
})
