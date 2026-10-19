import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const runScript = join(repository, 'skills/qa-wdio-fix-jobs/scripts/run.sh')
const lastJson = stdout => JSON.parse(stdout.split('\n').filter(line => line.startsWith('{')).at(-1))

test('the repair owner entry path saves the task start before work, and an interrupted cycle resumes without a new attempt', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fix-jobs-record-'))
  const store = join(root, 'store')
  const record = (name, body) => {
    const input = join(root, `${name}.json`)
    writeFileSync(input, JSON.stringify({ actor: 'grok-fix-session', taskKey: 'LibraryHomePage', eventId: name, ...body }))
    return spawnSync('bash', [runScript, 'record', '--input', input, '--fixture-root', store],
      { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
  }
  try {
    const started = record('start', { now: '2026-10-15T10:00:00+08:00', kind: 'task-start',
      obligation: { kind: 'wdio-job-failure', job: 'LibraryHomePage_WDIO', failedTc: 'TC1001', build: '812' } })
    expect(started.status).toBe(0)
    expect(lastJson(started.stdout)).toMatchObject({ owner: 'qa-wdio-fix-jobs', save: { status: 'saved', verified: true } })
    expect(record('attempt-1', { now: '2026-10-15T10:01:00+08:00', kind: 'attempt-start', attempt: 1, cause: 'initial' }).status).toBe(0)
    expect(record('interrupted', { now: '2026-10-15T10:02:00+08:00', kind: 'interruption', attempt: 1, reason: 'crash' }).status).toBe(0)
    const resumed = record('resume', { now: '2026-10-15T10:30:00+08:00', kind: 'resume', attempt: 1 })
    expect(lastJson(resumed.stdout)).toMatchObject({ task: { state: 'in-progress', attempts: { count: 1 }, interruptions: 1 } })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 4 * BASH_TIMEOUT_MS + 5000)

test('the repair owner records one fix in roadmap shape, and a replayed rerun batch is a no-op', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fix-jobs-roadmap-'))
  const store = join(root, 'store')
  const record = (name, body) => {
    const input = join(root, `${name}.json`)
    writeFileSync(input, JSON.stringify({ actor: 'grok-fix-session', taskKey: 'LibraryHomePage', eventId: name, ...body }))
    return spawnSync('bash', [runScript, 'record', '--input', input, '--fixture-root', store],
      { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
  }
  const clean = { result: 'pass', retries: 0, visibleFailures: 0 }
  const batch = { now: '2026-10-15T10:20:00+08:00', kind: 'rerun-batch', candidateRevision: 'c0ffee1',
    configuration: { tests: ['TC1001'], build: '11.5.0100', environment: 'library-qa-1' }, runs: [clean, clean, clean],
    siblingResult: 'pass', receiptRef: 'local:LibraryHomePage:batch-1' }
  try {
    expect(record('start', { now: '2026-10-15T10:00:00+08:00', kind: 'task-start',
      obligation: { kind: 'wdio-job-failure', job: 'LibraryHomePage_WDIO', failedTc: 'TC1001', build: '812' },
      specFile: 'specs/library/home.spec.js', errorType: 'locator', errorExcerpt: 'element not displayed', automationCommit: 'a1b2c3d',
      productBuild: '11.5.0100', jenkinsBuildUrl: '<jenkins>/job/LibraryHomePage_WDIO/812' }).status).toBe(0)
    expect(record('attempt-1', { now: '2026-10-15T10:01:00+08:00', kind: 'attempt-start', attempt: 1, cause: 'initial',
      model: 'model-x', effort: 'high' }).status).toBe(0)
    expect(record('candidate-1', { now: '2026-10-15T10:10:00+08:00', kind: 'candidate', attempt: 1, candidateRevision: 'c0ffee1',
      filesTouched: 1, linesAdded: 2, linesRemoved: 2, patchDigest: 'sha256:fixture' }).status).toBe(0)
    expect(lastJson(record('batch-1', batch).stdout)).toMatchObject({ save: { status: 'saved', replay: false } })
    expect(lastJson(record('batch-1', batch).stdout)).toMatchObject({ save: { status: 'saved', replay: true } })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 5 * BASH_TIMEOUT_MS + 5000)

