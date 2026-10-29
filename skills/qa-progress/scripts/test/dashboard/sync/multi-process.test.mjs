import { expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { localFixture, localSource, catalog, post, startRequest, settled } from './fixtures/local.mjs'

async function launch(root) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./fixtures/serve.mjs', import.meta.url)), root], {
    timeout: NODE_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const info = await new Promise((resolve, reject) => {
    child.stdout.once('data', bytes => { try { resolve(JSON.parse(String(bytes))) } catch (error) { reject(error) } })
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`EARLY_EXIT_${code}`)))
  })
  return { ...info, child }
}
async function stop(child) {
  if (child.exitCode != null || child.signalCode != null) return
  await new Promise(resolve => { child.once('exit', resolve); child.kill() })
}

it('replays one mutation across simultaneous requests to two healthy backend processes without interrupting either owner', async () => {
  const fixture = localFixture()
  catalog(fixture, [localSource(fixture)])
  const children = []
  try {
    const first = await launch(fixture.root)
    children.push(first.child)
    const second = await launch(fixture.root)
    children.push(second.child)
    expect(first.pid).not.toBe(second.pid)
    const results = await Promise.all(Array.from({ length: 12 }, (_, index) =>
      post(index % 2 ? second.url : first.url, '/api/sync-attempts', startRequest())))
    expect(results.map(result => result.status)).toEqual(Array(12).fill(202))
    for (const result of results) expect(result.body).toEqual(results[0].body)
    const data = await (await fetch(`${second.url}/api/sync-attempts`)).json()
    expect(data.attempts).toHaveLength(1)
    expect(data.attempts[0].sources[0].state).toBe('running')
    writeFileSync(join(fixture.root, 'release'), '')
    expect((await settled(second.url))[0].state).toBe('succeeded')
  } finally {
    for (const child of children.reverse()) await stop(child)
    rmSync(fixture.root, { recursive: true, force: true })
  }
}, NODE_TIMEOUT_MS * 2 + 5000)
