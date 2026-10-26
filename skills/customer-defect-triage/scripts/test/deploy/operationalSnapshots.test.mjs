import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it } from 'vitest'
import { harness, bundle } from '../biIntake/fixtures.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { createT15JiraServeOptions } from '../../lib/http/jira-assignment.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'

const roots = []
const servers = []
const close = (server) => new Promise((resolve) => server.close(resolve))
const start = async (options) => {
  const server = createTriageServer(options)
  servers.push(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}
const factoryOptions = (projectionPath, outputDir) => createT15JiraServeOptions({
  readFile, projectionPath, outputDir, jira: {},
  jiraConfig: { baseUrl: 'https://jira.invalid' }, serviceAccountId: 'fixture-only',
})
const readPinned = async (base, action) => {
  const url = new URL(action.url)
  const response = await fetch(`${base}/api/triage${url.search}`)
  return { response, body: await response.json() }
}
const refreshFixture = (h) => {
  const now = '2026-11-09T01:00:00.000Z'
  return refreshHour({ ...h.options, now, runId: 'run-2026-11-09T01',
    currentCommit: () => '78e48c3863bc9fb32e7541d44d4c8a3170279435',
    env: { ...h.options.env, CUSTOMER_DEFECT_TRIAGE_BASE_URL: 'https://triage.example.test/' } })
    .then((result) => ({ result, now }))
}
const assertReminderPins = async (base, actions, id, asOf) => {
  const [open, review] = await Promise.all(['no-progress', 'human-review'].map((view) =>
    readPinned(base, actions.find((action) => new URL(action.url).searchParams.get('view') === view))))
  for (const { response, body } of [open, review]) {
    expect(response.status).toBe(200)
    expect(body).toMatchObject({ totalCount: 1, snapshot: { id, asOf } })
  }
  expect(open.body.humanReviewHref).toContain(`snapshot=${id}`)
}
const changedProjection = async (path) => {
  const projection = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...projection, rows: [],
    generatedAt: '2026-11-10T01:00:00.000Z', revision: 'changed-live-projection',
    health: { ...projection.health, freshness: '2026-11-10T01:00:00.000Z' } }))
}
const expectUnavailable = async (base, id) => {
  const response = await fetch(`${base}/api/triage?view=no-progress&snapshot=${id}`)
  expect(response.status).toBe(404)
  expect((await response.json()).error).toBe('snapshot_unavailable')
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map(close))
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

it('serves reminder and standalone snapshot pins through the operational default store across restart', async () => {
  const h = await harness([bundle('BCVE-1054')])
  roots.push(h.outputDir)
  const { result, now } = await refreshFixture(h)
  expect(result.notification.reminder.status).toBe('delivered')
  const actions = h.posted.at(-1).attachments[0].content.actions
    .filter(({ title }) => /^(Open all|Review all)/.test(title))
  expect(actions).toHaveLength(2)

  const first = await start(factoryOptions(result.projectionPath, h.outputDir))
  const id = result.notification.reminder.occurrence.snapshotId
  await assertReminderPins(first.base, actions, id, now)
  const standalone = await fetch(`${first.base}/api/triage?view=no-progress`).then((response) => response.json())
  expect(standalone.totalCount).toBe(1)
  const standaloneId = standalone.snapshot.id
  await close(first.server)
  servers.splice(servers.indexOf(first.server), 1)

  await changedProjection(result.projectionPath)
  const restarted = await start(factoryOptions(result.projectionPath, h.outputDir))
  await assertReminderPins(restarted.base, actions, id, now)
  const oldStandalone = await fetch(`${restarted.base}/api/triage?view=no-progress&snapshot=${standaloneId}`)
  expect(oldStandalone.status).toBe(200)
  expect((await oldStandalone.json()).totalCount).toBe(1)
  const latest = await fetch(`${restarted.base}/api/triage?view=no-progress`).then((response) => response.json())
  expect(latest.totalCount).toBe(0)
  expect(latest.snapshot.id).not.toBe(standaloneId)

  for (const missing of ['missing', 'invalid-id', 'f'.repeat(64)]) await expectUnavailable(restarted.base, missing)
  const corruptPath = join(h.outputDir, 'snapshots/no-progress/v1', `${standaloneId}.json`)
  await writeFile(corruptPath, '{corrupt snapshot')
  await expectUnavailable(restarted.base, standaloneId)
})
