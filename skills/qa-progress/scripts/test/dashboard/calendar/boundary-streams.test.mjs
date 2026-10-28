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
  read: 'complete', historicalCoverage: 'complete', gaps: [],
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }],
}
const failed = { ...complete, populationKey: null, read: 'failed',
  historicalCoverage: 'partial', observedAt: '2026-10-29T00:00:00Z',
  knowledgeCutoff: '2026-10-29T00:00:00Z', gaps: [{ code: 'failed-history' }] }

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

function fixture(entries) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-boundary-streams-')))
  roots.push(root)
  const prepared = entries.map(entry => {
    const path = `${entry.id}.json`
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
      observedAt: complete.observedAt, items: [],
      ...(entry.streams === undefined ? {} : { streams: entry.streams }) })
    writeFileSync(join(root, path), body)
    return { ...entry, descriptor: { id: entry.id, type: 'item-snapshot', path,
      sha256: sha256(body) } }
  })
  return { root, dbPath: join(root, 'metrics.sqlite'),
    sources: prepared.map(entry => entry.descriptor),
    coverageNormalizer: source => ({ schema: 'qa-progress-calendar-coverage/v1',
      claims: prepared.find(entry => entry.id === source.id).claims, diagnostics: [] }) }
}

async function reopenHttpRender(entries) {
  const data = fixture(entries)
  expect((await admitApplicationRecords(data)).accepted).toBe(entries.length)
  const before = readCalendarEvidence(data)
  expect((await admitApplicationRecords(data)).accepted).toBe(entries.length)
  expect(readCalendarEvidence(data)).toEqual(before)
  const running = await startServer({ root: data.root, appDbPath: data.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  const body = await response.json()
  if (response.status !== 200) return { response, body, ui: null }
  const ui = startUi(body)
  await settle()
  return { response, body, ui }
}

it.each(['rtt', 'rca', 'bogus'])(
  '[1151-F1] raw streams object summary %s cannot suppress possible RTT contribution',
  async streamId => {
    const scenarios = [
      [{ id: 'older', claims: [complete] },
        { id: 'uncertain', claims: [failed], streams: [{ id: streamId }] }],
      [{ id: 'uncertain', claims: [failed], streams: [{ id: streamId }] },
        { id: 'older', claims: [complete] }],
      [{ id: 'combined', claims: [complete, failed], streams: [{ id: streamId }] }],
      [{ id: 'combined', claims: [failed, complete], streams: [{ id: streamId }] }],
    ]
    for (const entries of scenarios) {
      const { response, body, ui } = await reopenHttpRender(entries)
      try {
        expect(response.status).toBe(200)
        expect(body.days[0].rtt).toMatchObject({ status: 'partial',
          reason: 'CURRENT_COVERAGE_PARTIAL', coverage: {
            lastComplete: complete.knowledgeCutoff,
          } })
        expect(ui.document.getElementById('daily-groups').textContent)
          .toContain('Historical complete coverage for 2026-10-27')
      } finally {
        ui?.dom.window.close()
      }
    }
  })

it.each([
  ['null claim', [null], 'COVERAGE_CLAIM_INVALID'],
  ['non-array claims', { length: 0 }, 'COVERAGE_CLAIMS_INVALID'],
])('[1151-F2] admitted raw object streams keep malformed %s query and render total',
  async (_name, claims, code) => {
    const { response, body, ui } = await reopenHttpRender([
      { id: 'malformed', claims, streams: [{ id: 'rtt' }] },
    ])
    try {
      expect(response.status).toBe(200)
      expect(body.days[0].rtt).toMatchObject({ status: 'partial',
        reason: 'COVERAGE_INTERVAL_UNLOCATABLE' })
      const qualification = body.sources[0].qualification
      expect([...qualification.diagnostics, ...qualification.claims]
        .map(item => item.reason ?? item.code)).toContain(code)
      expect(ui.document.getElementById('mode-heading').textContent).toContain('2026-10-27')
    } finally {
      ui?.dom.window.close()
    }
  })

it.each([
  ['null claim', [null]],
  ['non-array claims', { length: 0 }],
])('[1151-F2] malformed %s preserves older history in both source orders', async (_name, claims) => {
  const scenarios = [
    [{ id: 'older', claims: [complete] },
      { id: 'malformed', claims, streams: [{ id: 'rtt' }] }],
    [{ id: 'malformed', claims, streams: [{ id: 'rtt' }] },
      { id: 'older', claims: [complete] }],
  ]
  for (const entries of scenarios) {
    const { response, body, ui } = await reopenHttpRender(entries)
    try {
      expect(response.status).toBe(200)
      expect(body.days[0].rtt).toMatchObject({ status: 'partial',
        reason: 'COVERAGE_INTERVAL_UNLOCATABLE', coverage: {
          lastComplete: complete.knowledgeCutoff,
        } })
      expect(ui.document.getElementById('daily-groups').textContent)
        .toContain('Historical complete coverage for 2026-10-27')
    } finally {
      ui?.dom.window.close()
    }
  }
})
