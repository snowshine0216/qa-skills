import { expect, test } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { startFixture } from './fixtures/server.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'

const worker = fileURLToPath(new URL('./fixtures/process-worker.mjs', import.meta.url))
const invoke = (bundle, root, crash = '') => new Promise(resolve => {
  const input = join(root, 'process-input.json')
  writeFileSync(input, JSON.stringify(bundle))
  const child = spawn(process.execPath, [worker, input, join(root, 'records'), join(root, 'captures'), crash], { timeout: NODE_TIMEOUT_MS })
  let stdout = '', stderr = ''
  child.stdout.on('data', bytes => { stdout += bytes })
  child.stderr.on('data', bytes => { stderr += bytes })
  child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }))
})

test('real process death after actual browser repro resumes saved bytes in a fresh owned process', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-process-'))
  const fixture = await startFixture()
  try {
    const bundle = fixtureBundle(fixture)
    const killed = await invoke(bundle, root, 'after-repro')
    expect(killed.signal).toBe('SIGKILL')
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const saved = await store.read('work-' + digestValue(bundle.input.sourceKey))
    expect(saved.snapshot.observations.map(item => item.checkId)).toEqual(['repro'])
    expect(saved.snapshot.lifecycle).toBe('running')
    const resumed = await invoke({ library: bundle.library, input: { apiVersion: 'q4-workflow/v1', actor: 'synthetic-operator',
      permitted: true, sourceKey: 'controlled:process-resume', resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } } }, root)
    expect(resumed.code, resumed.stderr).toBe(0)
    const current = await store.read(saved.id)
    expect(current.snapshot.verdict).toBe('confirmed')
    expect(current.snapshot.observations[0].carriedFrom.attemptId).toBe(saved.snapshot.attemptId)
    expect(current.snapshot.attempts.map(item => item.lifecycle)).toEqual(['interrupted', 'completed'])
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS * 2 + 10000)
