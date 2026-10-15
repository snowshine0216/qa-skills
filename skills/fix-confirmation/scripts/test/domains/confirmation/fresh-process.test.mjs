import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { input, target, hash } from './fixtures.mjs'

const worker = fileURLToPath(new URL('./fixtures/process-worker.mjs', import.meta.url))
const observations = () => Object.fromEntries(input().checks.map(check => {
  const content = 'Sanitized ' + check.id
  return [check.id, { status: 'pass', observed: 'Expected prompt behavior', target,
    evidence: [{ content, sanitized: true, sha256: hash(content), target }] }]
}))
const invoke = (root, bundle) => {
  const path = join(root, 'input.json')
  writeFileSync(path, JSON.stringify(bundle))
  return spawnSync(process.execPath, [worker, path, join(root, 'records')], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

test.each([
  ['after intake', { when: 'after-save', step: 'intake' }, []],
  ['before observation checkpoint', { when: 'before-save', step: 'repro' }, []],
  ['after observation checkpoint', { when: 'after-save', step: 'repro' }, ['repro']],
  ['before next check', { when: 'before-check', step: 'regression-1' }, ['repro']],
  ['before closeout', { when: 'before-save', step: 'closeout' }, ['repro', 'regression-1', 'regression-2']],
  ['after closeout', { when: 'after-save', step: 'closeout' }, ['repro', 'regression-1', 'regression-2']],
])('real process death %s resumes from saved bytes in a new process', async (_name, crash, completed) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-resume-process-'))
  try {
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const terminated = invoke(root, { input: input(), observations: observations(), crash })
    expect(terminated.signal).toBe('SIGKILL')
    const files = await store.read('work-' + hash(JSON.stringify(input().sourceKey)))
    expect(files.snapshot.observations.map(item => item.checkId)).toEqual(completed)
    expect(files.snapshot.verdict).toBe(crash.step === 'closeout' && crash.when === 'after-save' ? 'confirmed' : null)
    const bytes = readFileSync(join(root, 'records', files.id + '.json'))
    const request = { apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true, sourceKey: 'supplied:new-process',
      resume: { workId: files.id, revisionId: files.revisionId, digest: files.digest } }
    const continued = invoke(root, { input: request, observations: observations(), source: {
      receipt: { sourceId: 'fresh-process-source', status: 'partial', coverage: 'New process supplied read' } } })
    expect(continued.status).toBe(0)
    const result = JSON.parse(continued.stdout)
    expect(result).toMatchObject({ workId: files.id, verdict: 'confirmed' })
    const current = await store.read(files.id)
    expect(current.history.slice(0, files.history.length)).toEqual(JSON.parse(bytes).history)
    expect(current.snapshot.attempts).toHaveLength(2)
    expect(current.snapshot.sources.at(-1).sourceId).toBe('fresh-process-source')
    const replay = invoke(root, { input: request, observations: {} })
    expect(replay.status).toBe(0)
    expect(JSON.parse(replay.stdout)).toMatchObject({ revisionId: result.revisionId, save: { replay: true } })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 65000)

test('fresh CLI process resumes a saved interrupted invocation through repository dispatch', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-resume-cli-'))
  try {
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const first = invoke(root, { input: input(), observations: observations(), abortAt: 'regression-1' })
    expect(first.status).toBe(3)
    const saved = await store.read(JSON.parse(first.stdout).workId)
    const request = { apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true, sourceKey: 'supplied:cli-resume',
      resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } }
    const path = join(root, 'resume bundle.json')
    writeFileSync(path, JSON.stringify({ input: request, observations: observations() }))
    const result = spawnSync('bash', ['bin/qa-skills', 'run', 'fix-confirmation', '--input', path, '--fixture-root', root],
      { encoding: 'utf8', timeout: 10000, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' } })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout.trim().split('\n').at(-1))).toMatchObject({ workId: saved.id, verdict: 'confirmed', review: { state: 'pending' } })
    expect((await store.read(saved.id)).snapshot.attempts).toHaveLength(2)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
