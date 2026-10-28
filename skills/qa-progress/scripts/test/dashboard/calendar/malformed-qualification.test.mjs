import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords } from '../../../lib/dashboard/record-store.mjs'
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
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }], gaps: [],
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

async function persistAndRender(coverage) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-malformed-qualification-')))
  roots.push(root)
  const body = JSON.stringify({ schema: 'qa-progress-review-items/v1',
    sourceRef: 'malformed.json', observedAt: '2026-10-28T00:00:00Z', items: [] })
  writeFileSync(join(root, 'malformed.json'), body)
  const data = { root, dbPath: join(root, 'metrics.sqlite'),
    sources: [{ id: 'malformed', type: 'item-snapshot', path: 'malformed.json',
      sha256: sha256(body) }], coverageNormalizer: () => coverage }
  expect((await admitApplicationRecords(data)).accepted).toBe(1)
  const running = await startServer({ root, appDbPath: data.dbPath, port: 0 })
  servers.push(running.server)
  const response = await fetch(`${running.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(response.status).toBe(200)
  const projection = await response.json()
  const ui = startUi(projection)
  await settle()
  return { projection, ui }
}

it.each([
  ['null coverage root', null, 'COVERAGE_CONTAINER_INVALID'],
  ['non-array claims', { schema: 'qa-progress-calendar-coverage/v1', claims: { length: 0 },
    diagnostics: [] }, 'COVERAGE_CLAIMS_INVALID'],
  ['null claim entry', { schema: 'qa-progress-calendar-coverage/v1', claims: [null],
    diagnostics: [] }, 'COVERAGE_CLAIM_INVALID'],
])('retains and renders a supported malformed normalizer shape: %s', async (_name, coverage, code) => {
  const { projection, ui } = await persistAndRender(coverage)
  try {
    expect(projection.days[0].rtt).toMatchObject({ status: 'partial',
      reason: 'COVERAGE_INTERVAL_UNLOCATABLE' })
    const qualification = projection.sources[0].qualification
    expect([...qualification.diagnostics, ...qualification.claims]
      .map(item => item.reason ?? item.code)).toContain(code)
    const text = ui.document.getElementById('sources').textContent.replace(/\s+/g, ' ')
    expect(text).toContain(code)
    expect(ui.document.getElementById('mode-heading').textContent).toContain('2026-10-27')
  } finally {
    ui.dom.window.close()
  }
})

it.each([
  ['older first', [complete, { ...complete, observedAt: '2026-10-29T00:00:00Z',
    knowledgeCutoff: '2026-10-29T00:00:00Z', gaps: '' }]],
  ['newer first', [{ ...complete, observedAt: '2026-10-29T00:00:00Z',
    knowledgeCutoff: '2026-10-29T00:00:00Z', gaps: { length: 0 } }, complete]],
])('retains older whole-day history when a newer malformed gap claim is %s', async (_name, claims) => {
  const coverage = { schema: 'qa-progress-calendar-coverage/v1', claims, diagnostics: [] }
  const { projection, ui } = await persistAndRender(coverage)
  try {
    expect(projection.days[0].rtt).toMatchObject({ status: 'partial',
      reason: 'CURRENT_COVERAGE_PARTIAL', coverage: { lastComplete: complete.knowledgeCutoff } })
    expect(ui.document.getElementById('daily-groups').textContent)
      .toContain('Historical complete coverage for 2026-10-27')
  } finally {
    ui.dom.window.close()
  }
})
