import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { loadNodeSqlite } from '../../../../../../lib/nodeSqlite.mjs'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { admitApplicationRecords } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const roots = []
const servers = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))))
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }))
})

function source(root, id, path, recordId, outcome) {
  const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
    observedAt: '2026-10-27T02:00:00Z', items: [{ id: recordId, key: recordId,
      stream: 'rtt', kind: 'verification', outcome, eventTime: '2026-10-27T01:00:00Z',
      metadata: { issueId: recordId } }] })
  writeFileSync(join(root, path), body)
  return { descriptor: { id, type: 'item-snapshot', path, sha256: sha256(body) }, body }
}

function renderCalendar(data) {
  const html = '<main><div id="mode-heading"></div><div id="overview"></div><div id="trends"></div><div id="daily-groups"></div><div id="untimed"></div><div id="sources"></div></main>'
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  const display = readFileSync(new URL('../../../lib/dashboard/assets/calendar-json-display.js', import.meta.url), 'utf8')
  const sources = readFileSync(new URL('../../../lib/dashboard/assets/calendar-sources.js', import.meta.url), 'utf8')
  const script = readFileSync(new URL('../../../lib/dashboard/assets/calendar-view.js', import.meta.url), 'utf8')
  runInContext(display, dom.getInternalVMContext())
  runInContext(sources, dom.getInternalVMContext())
  runInContext(script, dom.getInternalVMContext())
  dom.window.qaCalendarView.render(data, { areas: ['rtt'], metrics: ['rtt-outcomes'] },
    dom.window.document)
  return dom
}

it('binds calendar evidence navigation to the displayed path/hash candidate', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-provenance-http-')))
  roots.push(root)
  const appDbPath = join(root, 'metrics.sqlite')
  const reviewDbPath = join(root, 'review.sqlite')
  const a = source(root, 'temporary-a', 'a.json', 'jira:A', 'ai-verify-pass')
  const b = source(root, 'temporary-b', 'b.json', 'jira:B', 'ai-verify-blocked')
  await admitApplicationRecords({ root, dbPath: appDbPath,
    sources: [a.descriptor, b.descriptor] })
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(appDbPath)
  db.exec(`UPDATE retained_source_revisions SET source_id = 'legacy-shared';
    DROP TABLE retained_source_envelopes; PRAGMA user_version = 1`)
  db.close()
  const candidates = [a, b].map(value => ({ ...value.descriptor, id: 'legacy-shared' }))
  await admitApplicationRecords({ root, dbPath: appDbPath, sources: [candidates[0]] })
  await admitApplicationRecords({ root, dbPath: appDbPath, sources: [candidates[1]] })
  await rebuildIndex({ root, dbPath: reviewDbPath,
    manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: [candidates[0]] } })
  const started = await startServer({ root, appDbPath, dbPath: reviewDbPath, port: 0 })
  servers.push(started.server)

  const response = await fetch(`${started.url}/api/calendar?start=2026-10-27&end=2026-10-27`)
  expect(response.status).toBe(200)
  const calendar = await response.json()
  expect(calendar.sources).toMatchObject([
    { id: 'legacy-shared', path: 'a.json', sha256: candidates[0].sha256, evidenceAvailable: true },
    { id: 'legacy-shared', path: 'b.json', sha256: candidates[1].sha256, evidenceAvailable: true },
  ])

  const dom = renderCalendar(calendar)
  try {
    const details = [...dom.window.document.querySelectorAll('#sources details')]
    const firstLink = details[0].querySelector('a').getAttribute('href')
    expect(await (await fetch(`${started.url}${firstLink}`)).text()).toBe(a.body)
    const secondLink = details[1].querySelector('a').getAttribute('href')
    expect(await (await fetch(`${started.url}${secondLink}`)).text()).toBe(b.body)
    const mismatched = `/api/evidence?id=legacy-shared&sourcePath=b.json&sourceSha256=${candidates[0].sha256}`
    expect((await fetch(`${started.url}${mismatched}`)).status).toBe(404)
  } finally { dom.window.close() }
})
