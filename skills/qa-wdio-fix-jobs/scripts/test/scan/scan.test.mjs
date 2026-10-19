import { afterEach, expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { BASE_FILES, FLAGGED_CANDIDATES, SPEC } from './fixtures/candidates.mjs'
import { candidateRepository, repositoryState, writeFiles } from './fixtures/repository.mjs'

// T11-02: `run.sh scan` reads the candidate patch without writing to the
// worktree, and its result is recorded as a safety-scan event.
const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const runScript = join(repository, 'skills/qa-wdio-fix-jobs/scripts/run.sh')
const progressScript = join(repository, 'skills/qa-progress/scripts/run.mjs')
const lastJson = stdout => JSON.parse(stdout.split('\n').filter(line => line.startsWith('{')).at(-1))
const cleanups = []
afterEach(() => cleanups.splice(0).forEach(cleanup => cleanup()))

const run = (args, cwd) => spawnSync('bash', [runScript, ...args], { cwd, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
const scan = (worktree, base) => run(['scan', '--worktree', worktree, '--base', base], repository)
const skipCandidate = FLAGGED_CANDIDATES.find(candidate => candidate.flag === 'test_skipped')

function openCandidate(changes = skipCandidate.changes) {
  const candidate = candidateRepository({ baseFiles: BASE_FILES, changes })
  cleanups.push(candidate.cleanup)
  return candidate
}

function openStore() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fix-jobs-scan-store-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  let sequence = 0
  const inputFile = value => { sequence += 1; const path = join(root, `input-${sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const store = join(root, 'store')
  const record = body => run(['record', '--input', inputFile({ actor: 'grok-fix-session', taskKey: 'LibraryHomePage', ...body }),
    '--fixture-root', store], root)
  const fixAttempts = () => lastJson(spawnSync('node', [progressScript, 'status', '--input',
    inputFile({ views: ['fix-attempts'], asOf: '2026-10-16T00:00:00+08:00' }), '--fixture-root', store],
  { cwd: root, encoding: 'utf8', timeout: BASH_TIMEOUT_MS }).stdout)['fix-attempts']
  return { record, fixAttempts }
}

test('T11-02 scan prints a safety-scan for the candidate revision and leaves the worktree untouched', () => {
  const candidate = openCandidate()
  const before = repositoryState(candidate.root)
  const scanned = scan(candidate.root, candidate.base)
  expect(scanned.status).toBe(0)
  const result = lastJson(scanned.stdout)
  expect(result).toMatchObject({ ok: true, base: candidate.base, safetyScan: { kind: 'safety-scan', candidateRevision: candidate.candidate,
    flags: ['test_skipped'], scannerVersion: expect.stringMatching(/^diff-scan\//) },
  findings: [{ flag: 'test_skipped', path: SPEC }] })
  expect(result.safetyScan.patchDigest).toMatch(/^sha256:[0-9a-f]{64}$/)
  expect(lastJson(scan(candidate.root, candidate.base).stdout)).toEqual(result)
  expect(repositoryState(candidate.root)).toEqual(before)
}, 3 * BASH_TIMEOUT_MS)

test('T11-02 scan refuses a worktree whose tracked files differ from the candidate revision', () => {
  const candidate = openCandidate()
  writeFiles(candidate.root, { [SPEC]: `${BASE_FILES[SPEC]}// uncommitted\n` })
  const before = repositoryState(candidate.root)
  const scanned = scan(candidate.root, candidate.base)
  expect(scanned.status).toBe(3)
  expect(lastJson(scanned.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/uncommitted/)] })
  expect(repositoryState(candidate.root)).toEqual(before)
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 scan refuses an unknown base and a missing argument', () => {
  const candidate = openCandidate()
  expect(scan(candidate.root, 'no-such-ref').status).toBe(3)
  const usage = run(['scan', '--worktree', candidate.root], repository)
  expect(usage.status).toBe(1)
  expect(usage.stderr).toMatch(/scan --worktree <path> --base <ref>/)
}, 3 * BASH_TIMEOUT_MS)

test('T11-02 the scan result is recorded as safety-scan before the reruns and shows in the eval/ view', () => {
  const candidate = openCandidate()
  const { safetyScan } = lastJson(scan(candidate.root, candidate.base).stdout)
  const store = openStore()
  const minute = value => `2026-10-15T10:${String(value).padStart(2, '0')}:00+08:00`
  const events = [
    { eventId: 'start', now: minute(0), kind: 'task-start',
      obligation: { kind: 'wdio-job-failure', job: 'LibraryHomePage_WDIO', failedTc: 'TC1001', build: '812' } },
    { eventId: 'attempt-1', now: minute(1), kind: 'attempt-start', attempt: 1, cause: 'initial' },
    { eventId: 'candidate-1', now: minute(2), kind: 'candidate', attempt: 1, candidateRevision: candidate.candidate },
    { eventId: 'scan-1', now: minute(3), ...safetyScan }]
  for (const event of events) expect(store.record(event).status).toBe(0)
  const [record] = store.fixAttempts().records
  expect(record.safety_flags).toEqual(['test_skipped'])
  expect(record.null_reasons).not.toHaveProperty('safety_flags')
}, 7 * BASH_TIMEOUT_MS)
