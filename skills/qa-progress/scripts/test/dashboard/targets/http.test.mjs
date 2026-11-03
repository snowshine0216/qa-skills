import { afterEach, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { targetMetricCatalog } from '../../../lib/dashboard/calendar/declared-metrics.mjs'

const metricId = 'rtt-outcomes', unit = targetMetricCatalog[metricId]
const cleanup = []
afterEach(async () => { for (const item of cleanup.splice(0)) await item() })

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-target-http-')))
  cleanup.push(async () => rmSync(root, { recursive: true, force: true }))
  return { root, appDbPath: join(root, 'metrics.sqlite') }
}
async function launch(options) {
  const running = await startServer({ port: 0, ...options })
  const close = () => new Promise(resolve => running.server.close(resolve))
  cleanup.push(async () => { if (running.server.listening) await close() })
  return { ...running, close }
}
const json = async response => ({ status: response.status, body: await response.json() })
const post = (running, body) => fetch(`${running.url}/api/targets`, { method: 'POST',
  headers: { 'content-type': 'application/json', origin: running.url }, body: JSON.stringify(body) })
const target = (extra = {}) => ({ metricId, unit, effectiveDate: '2026-10-15', value: 0.5, expectedRevision: 0,
  mutationId: 'target-1', reason: 'Baseline', ...extra })
const read = async (running, path = `${metricId}/2026-10-15`) => json(await fetch(`${running.url}/api/targets/${path}`))

it('replays the same mutation with the original result and no new history event', async () => {
  const running = await launch(fixture())
  const first = await json(await post(running, target()))
  const replay = await json(await post(running, target()))
  expect(replay).toEqual(first)
  expect((await read(running)).body.history).toHaveLength(1)
})

it('conflicts when a mutation ID is replayed with a changed request', async () => {
  const running = await launch(fixture())
  await post(running, target())
  expect(await json(await post(running, target({ value: 0.9 })))).toEqual({ status: 409, body: { error: 'MUTATION_ID_CONFLICT' } })
  expect((await read(running)).body).toMatchObject({ value: 0.5, revision: 1 })
})

it('returns 409 with the current row for a stale expected revision', async () => {
  const running = await launch(fixture())
  await post(running, target())
  const stale = await json(await post(running, target({ mutationId: 'target-stale', value: 0.7 })))
  expect(stale).toMatchObject({ status: 409, body: { error: 'STALE_REVISION', current: { revision: 1, value: 0.5 } } })
})

it('returns 503 for a server-injected transaction failure and keeps the prior value', async () => {
  let armed = false
  const running = await launch({ ...fixture(), targetFault: point => { if (armed && point === 'before-commit') throw new Error('INJECTED') } })
  await post(running, target())
  armed = true
  expect(await json(await post(running, target({ mutationId: 'target-2', expectedRevision: 1, value: 0.9 }))))
    .toEqual({ status: 503, body: { error: 'SAVE_UNAVAILABLE', retryable: true } })
  expect((await read(running)).body).toMatchObject({ revision: 1, value: 0.5 })
  armed = false
  expect((await json(await post(running, target({ mutationId: 'target-2', expectedRevision: 1, value: 0.9 })))).body)
    .toMatchObject({ revision: 2, value: 0.9 })
})

it.each([
  ['an unknown metric', { metricId: 'bananas-metric' }, 'TARGET_METRIC_UNKNOWN'],
  ['an undeclared unit', { unit: 'bananas' }, 'TARGET_UNIT_MISMATCH'],
])('rejects %s with 400 and writes nothing', async (_label, override, error) => {
  const running = await launch(fixture())
  expect(await json(await post(running, target(override)))).toEqual({ status: 400, body: { error } })
  expect((await json(await fetch(`${running.url}/api/targets`))).body.targets).toEqual([])
})

it('ignores client fault and dbPath keys, saving through the server-injected seam only', async () => {
  const options = fixture()
  const running = await launch(options)
  const saved = await json(await post(running, target({ fault: 'boom', dbPath: '/nonexistent/other.sqlite' })))
  expect(saved).toMatchObject({ status: 200, body: { revision: 1 } })
  expect((await read(running)).body).toMatchObject({ value: 0.5 })
})

it('rejects a malformed percent-encoding with a non-retryable 400', async () => {
  const running = await launch(fixture())
  expect(await json(await fetch(`${running.url}/api/targets/%E0/2026-10-01`)))
    .toEqual({ status: 400, body: { error: 'INVALID_TARGET_ENCODING', retryable: false } })
})

it('recovers acknowledged targets and history in a fresh process', async () => {
  const options = fixture()
  const first = await launch(options)
  await post(first, target())
  await post(first, target({ mutationId: 'target-2', expectedRevision: 1, value: 0 }))
  await first.close()
  const second = await launch(options)
  const recovered = await read(second, `${metricId}/2026-10-30`)
  expect(recovered.body).toMatchObject({ revision: 2, value: 0, effectiveDate: '2026-10-15' })
  expect(recovered.body.history.map(event => event.value)).toEqual([0.5, 0])
  expect(await read(second, `${metricId}/2026-10-01`)).toEqual({ status: 404, body: { error: 'TARGET_NOT_FOUND' } })
})

it('reports a failed read as target-unavailable instead of a failed save', async () => {
  const paths = fixture()
  const running = await launch(paths)
  await post(running, target())
  for (const suffix of ['', '-wal', '-shm']) rmSync(paths.appDbPath + suffix, { force: true })
  mkdirSync(paths.appDbPath)
  for (const path of [`${metricId}/2026-10-15`, '']) {
    const response = await json(await fetch(`${running.url}/api/targets${path ? `/${path}` : ''}`))
    expect(response).toEqual({ status: 503, body: { error: 'TARGET_UNAVAILABLE', retryable: true } })
  }
})
