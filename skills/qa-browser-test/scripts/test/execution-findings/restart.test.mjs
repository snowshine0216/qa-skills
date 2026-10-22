import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'

const roots = []
const entry = resolve(import.meta.dirname, '../../executionFinding.mjs')
const execute = promisify(execFile)
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
const capture = (runDir, path) => execute(process.execPath, [entry, 'capture', runDir, '--from-file', path], { timeout: NODE_TIMEOUT_MS })
async function observe(path, predicate) {
  const deadline = Date.now() + 3000
  while (Date.now() < deadline) {
    try { if (predicate(JSON.parse(await readFile(path, 'utf8')))) return }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('The subprocess did not persist its observation before the deadline.')
}
async function payload(runDir, observation, attempt) {
  const path = join(runDir, `${observation}.json`)
  await writeFile(path, JSON.stringify({ category: 'issue', record_id: 'shared-revenue-timeout',
    observation_id: observation, title: 'Save Revenue Overview timed out',
    context: { unit_id: 'save-revenue', attempt, build: '2026.10', username: 'sales.author' },
    object_names: ['Revenue Overview'], steps: [`Click Save for trial ${attempt}.`],
    actual: `Trial ${attempt} timed out.`, next_action: 'Click OK on the timeout dialog.' }))
  return path
}

it('survives a real process kill between record and index writes, concurrent read/update and same-observation replay', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'qr-'))
  roots.push(runDir)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'restart' }))
  const first = await payload(runDir, 'first', 1)
  expect(JSON.parse((await capture(runDir, first)).stdout).stored).toBe(true)
  const indexPath = join(runDir, 'execution-findings', 'index.md')
  const recordPath = join(runDir, 'execution-findings', 'issues', 'shared-revenue-timeout.json')
  await rm(indexPath)
  // The OS rejects the derived index replacement after the authoritative record is written.
  await mkdir(indexPath)
  const interruptedPayload = await payload(runDir, 'interrupted', 2)
  const child = spawn(process.execPath, [entry, 'capture', runDir, '--from-file', interruptedPayload], { stdio: 'ignore', timeout: NODE_TIMEOUT_MS })
  const closed = new Promise((resolve) => child.on('exit', resolve))
  try { await observe(recordPath, (record) => record.history.length === 2) }
  finally { child.kill('SIGKILL'); await closed }
  await rm(indexPath, { recursive: true })
  const third = await payload(runDir, 'third', 3)
  // Findings locking must not wait on the separate unit-commit lock held by normal resume.
  await withCommitLock(runDir, () => Promise.all([
    execute(process.execPath, [entry, 'read', runDir], { timeout: NODE_TIMEOUT_MS }),
    capture(runDir, third), capture(runDir, interruptedPayload),
  ]))
  const state = JSON.parse((await execute(process.execPath, [entry, 'read', runDir], { timeout: NODE_TIMEOUT_MS })).stdout)
  expect(state.records[0].history.map((row) => row.observation_id)).toEqual(['first', 'interrupted', 'third'])
  expect(state.records[0].history.map((row) => row.steps[0])).toEqual([
    'Click Save for trial 1.', 'Click Save for trial 2.', 'Click Save for trial 3.',
  ])
  expect(await readFile(indexPath, 'utf8')).toContain('Save Revenue Overview timed out')
  expect(await readFile(join(runDir, state.records[0].record_path), 'utf8')).toContain('Click Save for trial 1.')
}, 6 * NODE_TIMEOUT_MS + 5000)
