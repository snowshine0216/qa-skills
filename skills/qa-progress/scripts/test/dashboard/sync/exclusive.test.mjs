import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture, localSource, catalog, post, startRequest, settled } from './fixtures/local.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'

const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const closeServer = server => new Promise(resolve => server.close(resolve))
async function held() {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  catalog(fixture, [localSource(fixture, 'slow')])
  let release
  const gate = new Promise(resolve => { release = resolve })
  const running = await startServer({ ...fixture, port: 0, sync: { readSource: async input => { await gate; return readLocalSource(input) } } })
  cleanup.push(() => closeServer(running.server))
  return { ...running, release }
}

it('refuses a second user Sync while one is active, names the running attempt, and replays the same request', async () => {
  const { url, release } = await held()
  const first = await post(url, '/api/sync-attempts', startRequest({ mutationId: 'first' }))
  expect(first.status).toBe(202)
  const second = await post(url, '/api/sync-attempts', startRequest({ mutationId: 'second', syncStart: '2026-10-20' }))
  expect(second).toMatchObject({ status: 409, body: { error: 'ATTEMPT_IN_PROGRESS', current: { attemptId: first.body.attemptId } } })
  expect(await post(url, '/api/sync-attempts', startRequest({ mutationId: 'first' }))).toEqual(first)
  const attempts = (await (await fetch(`${url}/api/sync-attempts`)).json()).attempts
  expect(attempts.map(attempt => attempt.attemptId)).toEqual([first.body.attemptId])
  release()
  await settled(url)
  expect((await post(url, '/api/sync-attempts', startRequest({ mutationId: 'second' }))).status).toBe(202)
})

it('refuses a retry of a finished failed attempt while a different attempt is active', async () => {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  catalog(fixture, [localSource(fixture, 'flaky')])
  let release
  const gate = new Promise(resolve => { release = resolve })
  const { server, url } = await startServer({ ...fixture, port: 0, sync: { readSource: async input => {
    if (input.request.mutationId === 'failing') throw new Error('INJECTED_READ_FAILURE')
    if (input.request.mutationId === 'active') await gate
    return readLocalSource(input)
  } } })
  cleanup.push(() => closeServer(server))
  await post(url, '/api/sync-attempts', startRequest({ mutationId: 'failing' }))
  const [failed] = await settled(url)
  expect(failed.state).toBe('failed')
  const active = await post(url, '/api/sync-attempts', startRequest({ mutationId: 'active' }))
  const retry = { mutationId: 'retry', parentAttemptId: failed.attemptId, expectedRevision: failed.revision }
  expect(await post(url, '/api/sync-retries', retry)).toMatchObject({ status: 409,
    body: { error: 'ATTEMPT_IN_PROGRESS', current: { attemptId: active.body.attemptId } } })
  release()
  await settled(url)
  expect((await post(url, '/api/sync-retries', retry)).status).toBe(202)
})
