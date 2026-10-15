import { expect, test } from 'vitest'
import { spawn } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { input, target, hash } from './fixtures.mjs'

const invoke = (file, root) => new Promise((resolveResult, reject) => {
  const process = spawn(globalThis.process.execPath, [fileURLToPath(new URL('./fixtures/process-worker.mjs', import.meta.url)), file, root], { timeout: NODE_TIMEOUT_MS })
  let stdout = '', stderr = ''
  process.stdout.on('data', data => { stdout += data })
  process.stderr.on('data', data => { stderr += data })
  process.on('error', reject)
  process.on('close', (status, signal) => resolveResult({ status, signal, stdout, stderr }))
})

test('two fresh-process resumes reconcile contention without duplicating attempts or overwriting', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-resume-race-'))
  try {
    const records = join(root, 'records'), store = createEvidenceStore({ fixtureRoot: records })
    const observations = Object.fromEntries(input().checks.map(check => {
      const content = 'Sanitized ' + check.id
      return [check.id, { status: 'pass', target, evidence: [{ content, sha256: hash(content), sanitized: true, target }] }]
    }))
    const first = await runFixConfirmation(input(), { store, executor: async check => observations[check.id] })
    const saved = await store.read(first.workId)
    const paths = ['A', 'B'].map(name => {
      const path = join(root, name + '.json'), peer = name === 'A' ? 'B' : 'A'
      writeFileSync(path, JSON.stringify({ input: { apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true,
        sourceKey: 'supplied:concurrent-' + name, resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } },
      observations, barrier: { ready: join(root, name + '.ready'), peer: join(root, peer + '.ready') } }))
      return path
    })
    const responses = await Promise.all(paths.map(path => invoke(path, records)))
    expect(responses.every(result => [0, 3].includes(result.status))).toBe(true)
    expect(responses.filter(result => result.status === 0).length).toBeLessThanOrEqual(1)
    const conflicts = responses.filter(result => result.status === 3).map(result => JSON.parse(result.stdout))
    expect(conflicts.length).toBeGreaterThanOrEqual(1)
    for (const conflict of conflicts) {
      expect(conflict.reconciliation.required).toBe(true)
      expect(['STORE_BUSY', 'STALE_REVISION']).toContain(conflict.error)
    }
    const current = await store.read(first.workId)
    expect(current.snapshot.attempts).toHaveLength(2)
    expect(current.history.slice(0, saved.history.length)).toEqual(saved.history)
    if (responses.some(result => result.status === 0)) expect(current.snapshot.verdict).toBe('confirmed')
    else {
      expect(current.snapshot).toMatchObject({ lifecycle: 'running', verdict: null })
      const recovered = await runFixConfirmation({ apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true,
        sourceKey: 'supplied:reconciled-race', resume: { workId: current.id, revisionId: current.revisionId, digest: current.digest } },
      { store, executor: async check => observations[check.id] })
      expect(recovered).toMatchObject({ exitCode: 0, workId: first.workId, verdict: 'confirmed' })
      expect((await store.read(first.workId)).snapshot.attempts).toHaveLength(3)
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
})
