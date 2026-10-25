import { existsSync, readFileSync, rmSync } from 'node:fs'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { request, space } from './fixtures/space.mjs'
const writer = fileURLToPath(new URL('./fixtures/lock-writer.mjs', import.meta.url))
function childFor(args) {
  const child = fork(writer, args, { silent: true, timeout: NODE_TIMEOUT_MS })
  const ready = new Promise((resolve, reject) => {
    child.once('message', value => value.held ? resolve(value) : reject(new Error(`Writer did not hold lock: ${JSON.stringify(value)}`)))
    child.once('exit', () => reject(new Error('Writer exited before holding lock')))
    child.once('error', reject)
  })
  return { child, ready }
}
async function kill(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = once(child, 'exit')
  child.kill('SIGKILL')
  await exited
}
test('a real killed daily writer is recovered by same-run retry while a live writer stays busy', async () => {
  const s = space()
  const { child, ready } = childFor(['run', s.file(request()), join(s.root, 'store'), s.file({ schema: 'qa-progress-source-package/v1' })])
  try {
    await ready
    expect(await s.cli(request())).toMatchObject({ exitCode: 3, error: 'STORE_BUSY' })
    await kill(child)
    const retry = await s.cli(request(), { schema: 'invalid-must-use-checkpoint' })
    expect(retry.exitCode).toBe(0)
    expect(existsSync(retry.paths.htmlPath)).toBe(true)
  } finally { await kill(child); s.cleanup() }
})
test('a real killed latest publisher is recovered without stealing a live latest writer', async () => {
  const s = space()
  let child
  try {
    const saved = await s.cli(request())
    const latest = join(saved.paths.runDir, '../../latest.json')
    rmSync(latest)
    const report = JSON.parse(readFileSync(saved.paths.reportPath))
    const held = childFor(['latest', s.file({ paths: saved.paths, report })])
    child = held.child
    await held.ready
    expect(await s.cli(request())).toMatchObject({ exitCode: 3, error: 'STORE_BUSY' })
    expect(existsSync(latest)).toBe(false)
    await kill(child)
    expect(await s.cli(request(), { schema: 'invalid-no-recollection' })).toMatchObject({ exitCode: 0, replay: true })
    expect(JSON.parse(readFileSync(latest)).runId).toBe('daily-fixture')
  } finally { if (child) await kill(child); s.cleanup() }
})
