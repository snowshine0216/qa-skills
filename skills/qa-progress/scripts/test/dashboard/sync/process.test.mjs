import { afterEach, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { localFixture, localSource, catalog, post, startRequest, settled } from './fixtures/local.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'

const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

it.each(['kill', 'normal', 'retry'])('reopens real child-process %s receipts and replays acknowledged mutations without another acquisition', async mode => {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  catalog(fixture, [localSource(fixture, 'good'), localSource(fixture, 'held')])
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/crash.mjs', import.meta.url)), fixture.root, mode], {
    timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, QA_SKILLS_MAIN_ROOT: undefined },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  expect(child.error).toBeUndefined()
  expect(mode === 'kill' ? child.signal : child.status).toBe(mode === 'kill' ? 'SIGKILL' : 0)
  const before = JSON.parse(readFileSync(join(fixture.root, 'child-before-exit.json')))
  let reads = 0
  const running = await startServer({ ...fixture, port: 0, sync: { readSource: () => { reads += 1; throw new Error('NO_AUTOMATIC_READ') } } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  const [recovered] = await settled(running.url)
  expect(recovered.sources[0].state).toBe('succeeded')
  if (mode !== 'retry') expect(recovered.sources[1].state).toBe(mode === 'kill' ? 'interrupted' : 'succeeded')
  expect(await post(running.url, mode === 'retry' ? '/api/sync-retries' : '/api/sync-attempts',
    before.retryCommand ?? startRequest())).toEqual({ status: 202, body: before.response })
  expect(reads).toBe(0)
})
