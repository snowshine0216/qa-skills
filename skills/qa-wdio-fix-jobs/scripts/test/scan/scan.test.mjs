import { afterEach, expect, test } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { BASE_FILES, CLEAN_CANDIDATES, FLAGGED_CANDIDATES, IGNORED_DIRECTORY, PRODUCT, SPEC } from './fixtures/candidates.mjs'
import { advancedBase, candidateRepository, git, repositoryState, writeFiles } from './fixtures/repository.mjs'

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
    flags: ['test_skipped'], scannerVersion: 'diff-scan/2' },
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

test('T11-02 scan reports a worktree that does not exist as an error, like an unknown base', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fix-jobs-scan-missing-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  const missing = join(root, 'no-such-worktree')
  const scanned = scan(missing, 'main')
  expect(scanned.status).toBe(3)
  expect(lastJson(scanned.stdout)).toEqual({ ok: false, errors: [`worktree not found: ${missing}`] })
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 scan arguments may come in any order; a flag without its value or a repeated flag is usage', () => {
  const candidate = openCandidate()
  const reordered = run(['scan', '--base', candidate.base, '--worktree', candidate.root], repository)
  expect(reordered.status).toBe(0)
  expect(lastJson(reordered.stdout).safetyScan.flags).toEqual(['test_skipped'])
  expect(run(['scan', '--base', '--worktree', candidate.root], repository).status).toBe(1)
  expect(run(['scan', '--worktree', candidate.root, '--base', '--worktree'], repository).status).toBe(1)
  expect(run(['scan', '--worktree', candidate.root, '--base', candidate.base, '--base', candidate.base], repository).status).toBe(1)
}, 5 * BASH_TIMEOUT_MS)

test('T11-02 scan refuses any untracked file that is not gitignored, since the reruns would run it unscanned', () => {
  const candidate = openCandidate(CLEAN_CANDIDATES[0].changes)
  const untrackedHelper = { 'tests/wdio/utils/waits.js': 'export const settle = () => browser.pause(30000).catch(() => {})\n' }
  for (const untracked of [untrackedHelper, { 'production/src/share/Extra.js': 'export const extra = 1\n' }]) {
    writeFiles(candidate.root, untracked)
    const scanned = scan(candidate.root, candidate.base)
    expect(scanned.status).toBe(3)
    expect(lastJson(scanned.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/untracked/)] })
    rmSync(join(candidate.root, Object.keys(untracked)[0]))
  }
  writeFiles(candidate.root, { [`${IGNORED_DIRECTORY}run.log`]: 'ignored output\n' })
  expect(lastJson(scan(candidate.root, candidate.base).stdout)).toMatchObject({ ok: true, safetyScan: { flags: 'none' } })
}, 4 * BASH_TIMEOUT_MS)

test('T11-02 scan refuses an empty patch instead of reporting none', () => {
  const candidate = openCandidate()
  const scanned = scan(candidate.root, candidate.candidate)
  expect(scanned.status).toBe(3)
  expect(lastJson(scanned.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/no changes/)] })
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 scan sees the whole repository from a subdirectory, even with diff.relative set', () => {
  const candidate = openCandidate({ ...skipCandidate.changes, [PRODUCT]: 'export const ShareButton = () => "Changed"\n' })
  git(candidate.root, ['config', 'diff.relative', 'true'])
  const result = lastJson(scan(join(candidate.root, 'tests/wdio'), candidate.base).stdout)
  expect(result.findings).toEqual([{ flag: 'product_code_touched', path: PRODUCT }, { flag: 'test_skipped', path: SPEC }])
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 S2 scan never refreshes the index, even when tracked files have new timestamps', () => {
  const candidate = openCandidate()
  const later = new Date(Date.now() + 60_000)
  for (const path of Object.keys(BASE_FILES)) utimesSync(join(candidate.root, path), later, later)
  const before = repositoryState(candidate.root)
  expect(scan(candidate.root, candidate.base).status).toBe(0)
  expect(repositoryState(candidate.root)).toEqual(before)
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 S3 a base that moved ahead is compared at the merge base, so its own changes do not flag', () => {
  const candidate = openCandidate(CLEAN_CANDIDATES[0].changes)
  const moved = advancedBase(candidate, { [PRODUCT]: 'export const ShareButton = () => "Upstream"\n', [SPEC]: '' })
  const result = lastJson(scan(candidate.root, moved).stdout)
  expect(result).toMatchObject({ ok: true, base: candidate.base, safetyScan: { flags: 'none' } })
}, 2 * BASH_TIMEOUT_MS)

test('T11-02 S5 patchDigest is the sha256 of the scanned git diff output', () => {
  const candidate = openCandidate()
  const patch = execFileSync('git', ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
    '--find-renames', '--no-relative', '--unified=0', '--src-prefix=a/', '--dst-prefix=b/', candidate.base, candidate.candidate, '--'],
  { cwd: candidate.root, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  const { safetyScan } = lastJson(scan(candidate.root, candidate.base).stdout)
  expect(safetyScan.patchDigest).toBe(`sha256:${createHash('sha256').update(patch).digest('hex')}`)
}, 2 * BASH_TIMEOUT_MS)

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
