import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const entry = 'skills/fix-confirmation/scripts/review.mjs'
const target = { artifact: 'fixture-build', environment: 'fixture-library', configuration: 'fixture-config' }
const root = () => { const path = mkdtempSync(join(realpathSync(tmpdir()), 't02 cli ')); roots.push(path); return path }
function invoke(path, args) {
  const result = spawnSync(process.execPath, [entry, ...args, '--fixture-root', path], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  return { exit: result.status, stdout: result.stdout, data: result.stdout ? JSON.parse(result.stdout) : null }
}
function bundle(path, name, value) { const file = join(path, name + '.json'); writeFileSync(file, JSON.stringify(value)); return file }
function seed(path) {
  const content = 'sanitized successful observation'
  const input = { apiVersion: 'q4-workflow/v1', workId: 'work-cli', sourceKey: 'fixture:cli', actor: 'fixture-operator',
    permitted: true, target, symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds', scope: 'agreed fixture check',
    checks: [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true, oracle: 'Prompt succeeds', applicabilitySource: 'fixture' }] }
  const file = bundle(path, 'fc-input', { input, observations: { repro: { status: 'pass', observed: 'Prompt succeeds', target,
    evidence: [{ content, sha256: createHash('sha256').update(content).digest('hex'), sanitized: true, target }] } } })
  const result = spawnSync('bash', ['bin/qa-skills', 'run', 'fix-confirmation', '--input', file, '--fixture-root', join(path, 'store')], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' } })
  expect(result.status).toBe(0)
  return JSON.parse(result.stdout.trim().split('\n').at(-1))
}
const review = (projection, sourceKey) => ({ id: 'work-cli', revisionId: projection.resultRevisionId,
  digest: projection.digest, expectedRevision: projection.headRevisionId, sourceKey, action: 'accept',
  reviewer: 'fixture-steward', reviewedAt: sourceKey === 'fixture:accept-pass' ? '2026-10-12T10:10:00+08:00' : '2026-10-12T10:30:00+08:00' })

// Child ceiling: one Bash + five Node bounds + 5000ms setup headroom = 165000ms.
test('new processes accept pass, append pending failure correction, accept failure and retain as-of prior bytes', () => {
  const path = root(), store = join(path, 'store'); seed(path)
  const pending = invoke(store, ['read', '--id', 'work-cli']).data
  const accepted = invoke(store, ['review', '--input', bundle(path, 'accept-pass', review(pending, 'fixture:accept-pass'))])
  expect(accepted).toMatchObject({ exit: 0, data: { verdict: 'confirmed', review: { state: 'accepted' }, verifiedConfirmation: true } })
  const oldFile = readFileSync(join(store, 'records', 'work-cli.json'), 'utf8')
  const content = 'sanitized failed observation'
  const correction = { id: 'work-cli', expectedRevision: accepted.data.headRevisionId, revisionId: pending.resultRevisionId,
    digest: pending.digest, sourceKey: 'fixture:correct', actor: 'fixture-operator', source: 'reviewed recheck',
    reason: 'Original symptom recurred', recordedAt: '2026-10-12T10:20:00+08:00', actualAt: '2026-10-12T10:15:00+08:00',
    changes: { observations: [{ checkId: 'repro', status: 'fail', observed: 'Prompt fails', target,
      evidence: [{ content, sha256: createHash('sha256').update(content).digest('hex'), sanitized: true, target }] }] } }
  const corrected = invoke(store, ['correction', '--input', bundle(path, 'correction', correction)])
  expect(corrected).toMatchObject({ exit: 0, data: { verdict: 'failed', review: { state: 'pending' }, verifiedConfirmation: false } })
  const failure = invoke(store, ['review', '--input', bundle(path, 'accept-failure', review(corrected.data, 'fixture:accept-failure'))])
  expect(failure).toMatchObject({ exit: 0, data: { verdict: 'failed', review: { state: 'accepted' }, verifiedConfirmation: false } })
  const historical = invoke(store, ['read', '--id', 'work-cli', '--revision', accepted.data.headRevisionId])
  expect(historical).toMatchObject({ exit: 0, data: { verdict: 'confirmed', review: { state: 'accepted' }, digest: pending.digest } })
  expect(historical.data.snapshot).toEqual(pending.snapshot)
  const oldHistory = JSON.parse(oldFile).history, current = JSON.parse(readFileSync(join(store, 'records', 'work-cli.json'), 'utf8')).history
  expect(current.slice(0, oldHistory.length)).toEqual(oldHistory)
}, 165000)

// Three Node bounds + 5000ms setup headroom = 65000ms.
test('public command returns structured usage and dependency errors', () => {
  const path = root()
  expect(invoke(path, ['unknown'])).toMatchObject({ exit: 1, data: { error: 'INVALID_USAGE' } })
  expect(invoke(path, ['review'])).toMatchObject({ exit: 1, data: { error: 'INVALID_USAGE' } })
  expect(invoke(path, ['review', '--input', join(path, 'missing.json')])).toMatchObject({ exit: 2, data: { error: 'INPUT_UNAVAILABLE' } })
}, 65000)

// One Bash + three summed Node bounds (two concurrent) + 5000ms headroom = 125000ms.
test('two fresh concurrent review processes cannot both commit from the same displayed head', async () => {
  const path = root(), store = join(path, 'store'); seed(path)
  const pending = invoke(store, ['read', '--id', 'work-cli']).data
  const files = ['first', 'second'].map(name => bundle(path, name, review(pending, 'fixture:' + name)))
  const { spawn } = await import('node:child_process')
  const run = file => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, 'review', '--input', file, '--fixture-root', store], { timeout: NODE_TIMEOUT_MS })
    let stdout = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.on('error', reject)
    child.on('close', exit => {
      try { resolve({ exit, data: JSON.parse(stdout) }) } catch (error) { reject(error) }
    })
  })
  const results = await Promise.all(files.map(run))
  expect(results.filter(result => result.exit === 0)).toHaveLength(1)
  const conflict = results.find(result => result.exit !== 0)
  expect(conflict).toMatchObject({ exit: 1, data: { status: 'reconciliation-required' } })
  expect(['STALE_REVISION', 'STORE_BUSY']).toContain(conflict.data.error)
  const saved = JSON.parse(readFileSync(join(store, 'records', 'work-cli.json'), 'utf8'))
  expect(saved.history.filter(record => record.snapshot.reviewOperation?.type === 'review')).toHaveLength(1)
}, 125000)

// Conservative sum includes both alternative readbacks: one Bash + four Node bounds + 5000ms = 145000ms.
test.each([123, ' ', 'Await source', null])('separate-process optional defer reason %j is type-safe and pending', reason => {
  const path = root(), store = join(path, 'store'); seed(path)
  const pending = invoke(store, ['read', '--id', 'work-cli']).data
  const event = { ...review(pending, 'fixture:defer-reason'), action: 'defer', reason }
  const result = invoke(store, ['review', '--input', bundle(path, 'defer', event)])
  if (typeof reason === 'number' || reason === ' ') {
    expect(result).toMatchObject({ exit: 1, data: { error: 'INVALID_CONTRACT' } })
    expect(invoke(store, ['read', '--id', 'work-cli']).data.headRevisionId).toBe(pending.headRevisionId)
    return
  }
  expect(result).toMatchObject({ exit: 0, data: { review: { state: 'pending', disposition: 'deferred', revisit: { state: 'unknown' } } } })
  const fresh = invoke(store, ['read', '--id', 'work-cli']).data
  expect(fresh.review.reason).toBe(reason === null ? undefined : reason)
  expect(fresh.review.revisitAt).toBeUndefined()
  expect(fresh.snapshot.dueTime).toEqual(pending.snapshot.dueTime)
}, 145000)
