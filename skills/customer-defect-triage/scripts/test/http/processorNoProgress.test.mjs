import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createTriageServer } from '../../lib/http/server.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { createNoProgressSnapshot, snapshotId } from '../../lib/snapshot/schema.mjs'
import { createReminderSnapshot } from '../../lib/snapshot/reminder.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'
import { projection, row } from '../snapshot/fixtures.mjs'

const servers = [], roots = []
const start = async (options) => {
  const server = createTriageServer(options)
  servers.push(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}/api/triage?view=no-progress`
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

it('serves pinned processor filters, per-group all-page JQL and unique overall exports', async () => {
  let source = projection(Array.from({ length: 28 }, (_, n) => row(`BCVE-${n + 1}`, {
    labels: ['yatong_Q1', 'yatong_Q3', 'xuyin_q4'],
  })))
  const base = await start({ readProjection: async () => source })
  const first = await (await fetch(`${base}&groupBy=processor&processorQe=${LIVE_ACCOUNT_IDS.yatong}&page=2`)).json()
  expect(first).toMatchObject({ groupBy: 'processor', processorEvidenceAvailable: true,
    totalCount: 28, matchingCount: 28, jqlExport: { count: 28 } })
  expect(first.rows).toHaveLength(28)
  expect(first.allMatchingRows).toHaveLength(28)
  expect(new Set(first.allMatchingRows.map((item) => item.issueKey)).size).toBe(28)
  expect(first.qeSections.find((group) => group.displayName === 'yatong')).toMatchObject({ count: 28, jqlExport: { count: 28 } })
  source = projection([])
  const pinned = await (await fetch(`${base}&snapshot=${first.snapshot.id}&groupBy=processor&processorQe=${LIVE_ACCOUNT_IDS.yatong}&q=BCVE-28`)).json()
  expect(pinned.rows.map((item) => item.issueKey)).toEqual(['BCVE-28'])
  expect(pinned.allMatchingRows).toEqual(pinned.rows)
  expect(pinned.jqlExport).toMatchObject({ count: 1, jql: 'key in ("BCVE-28")' })
  expect(pinned.qeSections.find((group) => group.displayName === 'yatong').jqlExport).toEqual(pinned.jqlExport)
})

const resign = ({ id, ...body }) => ({ ...body, id: snapshotId(body) })
it.each(['standalone', 'reminder'])('reads old %s snapshots without live enrichment or invented unlabelled membership', async (kind) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'cdt-old-processors-'))
  roots.push(outputDir)
  const current = createNoProgressSnapshot({ projection: projection() })
  const old = resign({ ...current, rows: current.rows.map(({ labelProcessors, ...item }) => item) })
  const snapshot = kind === 'standalone' ? old
    : resign({ ...createReminderSnapshot({ projection: projection() }), noProgress: old })
  const store = createSnapshotStore({ outputDir })
  await store.write(snapshot)
  const path = join(outputDir, 'snapshots', kind === 'reminder' ? 'reminders' : 'no-progress', 'v1', `${snapshot.id}.json`)
  const bytes = await readFile(path, 'utf8')
  const base = await start({ snapshotStore: store, readProjection: async () => { throw new Error('live forbidden') } })
  const response = await fetch(`${base}&snapshot=${snapshot.id}&groupBy=processor&processorQe=unlabelled`)
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body.allMatchingRows).toEqual(old.rows)
  expect(body.qeSections.map((group) => group.groupId)).toEqual(['unknown'])
  expect(body.rows).toEqual(old.rows)
  expect(body).toMatchObject({ processorEvidenceAvailable: false,
    latestSnapshotHref: '/?view=no-progress&groupBy=processor', jqlExport: { count: 1 } })
  expect(await readFile(path, 'utf8')).toBe(bytes)
})
