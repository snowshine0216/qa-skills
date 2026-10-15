import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { request, progress, recordedAt } from '../../../../../lib/q4-workflow/tests/risk/fixtures.mjs'
const cli = fileURLToPath(new URL('../../run.mjs', import.meta.url))
const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url))
// Three measured Node bounds total 60000ms; the test retains 5000ms setup headroom.
it('fresh processes retain the sourced progress and exact review', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-risk-cli-'))
  try {
    const file = join(root, 'input.json'); writeFileSync(file, JSON.stringify(request('progress-9', progress())))
    const recordProcess = spawnSync(process.execPath, [cli, 'progress', '--input', file, '--fixture-root', root], { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(recordProcess.status).toBe(0)
    const record = JSON.parse(recordProcess.stdout)
    writeFileSync(file, JSON.stringify({ id: record.id, expectedRevision: record.revisionId, revisionId: record.revisionId,
      digest: record.digest, action: 'accept', sourceKey: 'cli:review', reviewer: 'fixture-reviewer', reviewedAt: recordedAt }))
    const reviewProcess = spawnSync(process.execPath, [cli, 'review', '--input', file, '--fixture-root', root], { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(reviewProcess.status).toBe(0)
    const readProcess = spawnSync(process.execPath, [cli, 'read', '--id', 'progress-9', '--fixture-root', root], { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(readProcess.status).toBe(0)
    const read = JSON.parse(readProcess.stdout)
    expect(read.review.state).toBe('accepted')
    expect(read.snapshot.facts.actualAt).toBe('2026-10-01T10:00:00+08:00')
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 65000)
it('runs the discovered manual skill self-test through the real dispatcher', () => {
  const result = spawnSync('bash', [join(repoRoot, 'bin', 'qa-skills'), 'run', 'risk-progress', '--self-test'], { cwd: repoRoot, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout.trim().split('\n').findLast(line => line.startsWith('{'))).selfTest.status).toBe('passed')
}, 65000)
