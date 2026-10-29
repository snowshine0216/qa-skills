import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture, localSource, catalog, post, startRequest, settled } from './fixtures/local.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'

const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const stop = server => new Promise(resolve => server.close(resolve))
async function setup() {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  catalog(fixture, [localSource(fixture, 'good'), localSource(fixture, 'held')])
  return fixture
}
async function launch(fixture, sync) {
  const running = await startServer({ ...fixture, port: 0, sync })
  cleanup.push(() => stop(running.server))
  return running
}
const attempts = async url => (await (await fetch(`${url}/api/sync-attempts`)).json()).attempts

it('does not interrupt a healthy executor, but recovers closed-owner work and preserves acknowledged successes', async () => {
  const fixture = await setup()
  let release
  const held = new Promise(resolve => { release = resolve })
  const first = await launch(fixture, { readSource: async input => {
    if (input.captured.descriptor.id === 'held') await held
    return readLocalSource(input)
  } })
  await post(first.url, '/api/sync-attempts', startRequest())
  const healthy = await launch(fixture)
  const [running] = await attempts(healthy.url)
  expect(running.sources.map(source => source.state)).toEqual(['succeeded', 'running'])
  await stop(first.server)
  const reopened = await launch(fixture)
  const [recovered] = await attempts(reopened.url)
  expect(recovered).toMatchObject({ state: 'partial', sources: [
    { state: 'succeeded' }, { state: 'interrupted', receipt: { reason: 'EXECUTOR_INTERRUPTED', retryable: true } },
  ] })
  release()
  const retry = await post(reopened.url, '/api/sync-retries', {
    mutationId: 'retry after recovery', parentAttemptId: recovered.attemptId, expectedRevision: recovered.revision,
  })
  expect(retry.status).toBe(202)
  const [child, original] = await settled(reopened.url)
  expect(child.state).toBe('succeeded')
  expect(child.request.requestedSources.map(source => source.descriptor.id)).toEqual(['held'])
  expect(original).toEqual(recovered)
})

it('never acknowledges source success after a receipt transaction fault, then recovers and explicitly retries', async () => {
  const fixture = await setup()
  const failed = await launch(fixture, { fault: () => { throw new Error('INJECTED_BEFORE_COMMIT') } })
  await post(failed.url, '/api/sync-attempts', startRequest())
  const data = await (await fetch(`${failed.url}/api/sync-attempts`)).json()
  expect(data.attempts[0].sources.every(source => source.state === 'running' && !source.receipt)).toBe(true)
  expect(data.executorErrors).toHaveLength(2)
  expect((await (await fetch(`${failed.url}/api/records`)).json()).records).toEqual([])
  await stop(failed.server)
  const recovered = await launch(fixture)
  const [parent] = await settled(recovered.url)
  expect(parent.state).toBe('interrupted')
  expect((await post(recovered.url, '/api/sync-retries', { mutationId: 'after-store-fault',
    parentAttemptId: parent.attemptId, expectedRevision: parent.revision })).status).toBe(202)
  expect((await settled(recovered.url))[0].state).toBe('succeeded')
})
