import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { readFixJobs } from '../../../../harness-scorecard/scripts/lib/readers/skills/fixJobsIndex.mjs'
import { readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { DIGEST_1, planWith, short } from '../metrics/fixtures.mjs'
import { S1, envOf, runSh, writeJson, writeStamp } from '../metrics/ioFixtures.mjs'

// T11b `run.sh record-pr --run-dir <dir> --url <PR>`: a direct fix records the PR it opened as one events/pr-link
// file, stamped and traced like the other verbs. Synthetic run dirs under a temp primary checkout
// (QA_SKILLS_MAIN_ROOT); no GitHub call.
const runScript = fileURLToPath(new URL('../../run.sh', import.meta.url))
const URL_25302 = 'https://github.com/mstr-kiai/web-dossier/pull/25302'
const BLOCK = { schema: 'ai-qa/v1', kind: 'ai-fix', job: 'Fixture_Job_WDIO', build: 409, tcsFixed: ['TC00001_01'], tcsNotFixed: [] }
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const BODY = `## Description\n\nProse.\n\n\`\`\`ai-qa\n${JSON.stringify(BLOCK)}\n\`\`\`\n`
const newRoot = () => { const root = mkdtempSync(join(tmpdir(), 'fix-record-pr-')); roots.push(root); return root }
function runDir({ body = BODY, root = newRoot(), rel = ['output', 'qa-wdio-fix-jobs', 'Fixture_Job_WDIO-20261122'] } = {}) {
  const dir = join(root, ...rel)
  mkdirSync(join(dir, 'work'), { recursive: true })
  if (body !== null) writeFileSync(join(dir, 'work', 'PR.md'), body)
  return { root, dir }
}
const rootOf = (args) => args[args.indexOf('--run-dir') + 1]?.split('/output/')[0] ?? tmpdir()
const recordPr = (args, root = rootOf(args)) => spawnSync('bash', [runScript, 'record-pr', ...args], { encoding: 'utf8',
  timeout: BASH_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: root } })
const jsonLine = (stdout) => {
  const lines = stdout.trim().split('\n')
  expect(lines).toHaveLength(1)
  return JSON.parse(lines[0])
}
const eventFiles = (dir) => { try { return readdirSync(join(dir, 'events')) } catch { return [] } }
const traceOf = (dir) => readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  .map(record => `${record.stage}:${record.lifecycle}`)

test('record-pr writes one pr-link event, prints one JSON line, and traces the record-pr stage', () => {
  const { dir } = runDir()
  const result = recordPr(['--run-dir', dir, '--url', URL_25302])
  expect(result.status, result.stderr).toBe(0)
  expect(jsonLine(result.stdout)).toEqual({ ok: true, status: 'recorded', pr: 'mstr-kiai/web-dossier#25302',
    event: join(dir, 'events', 'pr-link-web-dossier-25302.json') })
  const event = JSON.parse(readFileSync(join(dir, 'events', 'pr-link-web-dossier-25302.json'), 'utf8'))
  expect(event).toMatchObject({ kind: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 25302, relation: 'delivers',
    taskKey: expect.stringMatching(/^Fixture_Job_WDIO:TC00001_01:\d{8}$/),
    obligation: { kind: 'wdio-job-failure', job: 'Fixture_Job_WDIO', failedTcs: ['TC00001_01'], build: '409' } })
  expect(traceOf(dir)).toEqual(['record-pr:open', 'record-pr:close'])
  expect(readdirSync(join(dir, 'receipts')).length).toBeGreaterThan(0)
}, 65000)

test('the same URL twice writes nothing new, also when a hand-written event already names the PR', () => {
  const { dir } = runDir()
  expect(recordPr(['--run-dir', dir, '--url', URL_25302]).status).toBe(0)
  const before = readFileSync(join(dir, 'events', 'pr-link-web-dossier-25302.json'), 'utf8')
  const again = recordPr(['--run-dir', dir, '--url', `${URL_25302}/`])
  expect(again.status, again.stderr).toBe(0)
  expect(jsonLine(again.stdout)).toMatchObject({ ok: true, status: 'unchanged', pr: 'mstr-kiai/web-dossier#25302' })
  expect(eventFiles(dir)).toEqual(['pr-link-web-dossier-25302.json'])
  expect(readFileSync(join(dir, 'events', 'pr-link-web-dossier-25302.json'), 'utf8')).toBe(before)

  const other = runDir()
  mkdirSync(join(other.dir, 'events'))
  writeFileSync(join(other.dir, 'events', 'TC00001_01-pr-link-25302.json'),
    JSON.stringify({ kind: 'pr-link', taskKey: 'Fixture_Job_WDIO:TC00001_01:20261027', repository: 'mstr-kiai/web-dossier', number: 25302 }))
  expect(jsonLine(recordPr(['--run-dir', other.dir, '--url', URL_25302]).stdout)).toMatchObject({ status: 'unchanged' })
  expect(eventFiles(other.dir)).toEqual(['TC00001_01-pr-link-25302.json'])
}, 185000)

test('a bad URL or a missing run dir exits 1 with one JSON line and writes nothing', () => {
  const { dir } = runDir()
  for (const url of ['https://github.com/mstr-kiai/web-dossier/issues/1', 'https://example.test/a/b/pull/1']) {
    const bad = recordPr(['--run-dir', dir, '--url', url])
    expect(bad.status).toBe(1)
    expect(jsonLine(bad.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/github\.com/)] })
  }
  expect(eventFiles(dir)).toEqual([])
  const missing = recordPr(['--run-dir', join(dir, 'nope'), '--url', URL_25302])
  expect(missing.status).toBe(1)
  expect(jsonLine(missing.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/run dir/)] })
  const usage = recordPr(['--url', URL_25302])
  expect(usage.status).toBe(1)
  expect(jsonLine(usage.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/record-pr --run-dir/)] })
}, 245000)

test('without a results block naming the job and TCs it refuses with exit 3 and writes nothing', () => {
  for (const body of [null, '## Description\n\nNo block.\n']) {
    const { dir } = runDir({ body })
    const result = recordPr(['--run-dir', dir, '--url', URL_25302])
    expect(result.status).toBe(3)
    expect(jsonLine(result.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(/pr-body/)] })
    expect(eventFiles(dir)).toEqual([])
  }
}, 125000)

test("harness-scorecard's fixJobs reader turns the written event into facts.pr for the block's TC", () => {
  const { root, dir } = runDir()
  expect(recordPr(['--run-dir', dir, '--url', URL_25302]).status).toBe(0)
  const read = readFixJobs({ root: join(root, 'output', 'qa-wdio-fix-jobs'), readAt: '2026-11-22T00:00:00Z' })
  expect(read.quarantine).toEqual([])
  expect(read.rows).toHaveLength(1)
  expect(read.rows[0]).toMatchObject({ lane: 'fix', job: 'Fixture_Job_WDIO',
    facts: { origin: 'fixjobs', tc: 'TC00001_01', step: 'pr', pr: 'mstr-kiai/web-dossier#25302', prs: ['mstr-kiai/web-dossier#25302'] } })
}, 65000)

const refusedWith = (result, pattern) => {
  expect(result.status, result.stderr).toBe(3)
  expect(jsonLine(result.stdout)).toMatchObject({ ok: false, errors: [expect.stringMatching(pattern)] })
}

test('a run dir outside output/qa-wdio-fix-jobs/ or an automation-review handoff/fix/<slug>/ is refused', () => {
  const root = newRoot()
  const stray = runDir({ root, rel: ['elsewhere', 'Fixture_Job_WDIO-20261122'] })
  refusedWith(recordPr(['--run-dir', stray.dir, '--url', URL_25302], root), /output\/qa-wdio-fix-jobs/)
  expect(eventFiles(stray.dir)).toEqual([])
  const notFix = runDir({ root, rel: ['output', 'automation-review', 'afternoon', 'run', 'handoff', 'jira', 'tc-1'] })
  refusedWith(recordPr(['--run-dir', notFix.dir, '--url', URL_25302], root), /handoff\/fix/)
  expect(eventFiles(notFix.dir)).toEqual([])
}, 125000)

test('a symlinked run dir is judged by where it really is', () => {
  const root = newRoot()
  const outside = runDir({ rel: ['elsewhere', 'Fixture_Job_WDIO-20261122'] })
  mkdirSync(join(root, 'output', 'qa-wdio-fix-jobs'), { recursive: true })
  const link = join(root, 'output', 'qa-wdio-fix-jobs', 'linked')
  symlinkSync(outside.dir, link)
  refusedWith(recordPr(['--run-dir', link, '--url', URL_25302], root), /output\/qa-wdio-fix-jobs/)
  expect(eventFiles(outside.dir)).toEqual([])
}, 65000)

test("an automation-review fix folder handoff/fix/<slug>/ is a run dir record-pr accepts", () => {
  const { dir } = runDir({ rel: ['output', 'automation-review', 'afternoon', '2026-11-21_0100', 'handoff', 'fix', 'tc-1'] })
  const result = recordPr(['--run-dir', dir, '--url', URL_25302])
  expect(result.status, result.stderr).toBe(0)
  expect(eventFiles(dir)).toEqual(['pr-link-web-dossier-25302.json'])
}, 65000)

test('a symlinked events folder is refused and nothing is written through it', () => {
  const { root, dir } = runDir()
  const target = join(root, 'target')
  mkdirSync(target)
  symlinkSync(target, join(dir, 'events'))
  refusedWith(recordPr(['--run-dir', dir, '--url', URL_25302]), /events.*symlink/)
  expect(readdirSync(target)).toEqual([])
}, 65000)

test('an oversized or symlinked pr-link file is not read as the PR already on file', () => {
  const { root, dir } = runDir()
  mkdirSync(join(dir, 'events'))
  const same = { kind: 'pr-link', repository: 'mstr-kiai/web-dossier', number: 25302 }
  writeFileSync(join(dir, 'events', 'big-pr-link-25302.json'), JSON.stringify({ ...same, pad: 'x'.repeat(70 * 1024) }))
  writeFileSync(join(root, 'elsewhere.json'), JSON.stringify(same))
  symlinkSync(join(root, 'elsewhere.json'), join(dir, 'events', 'linked-pr-link-25302.json'))
  const result = recordPr(['--run-dir', dir, '--url', URL_25302])
  expect(result.status, result.stderr).toBe(0)
  expect(jsonLine(result.stdout)).toMatchObject({ status: 'recorded' })
}, 65000)

// T31: after recording the PR, record-pr writes the run's wdio_fix_run records (best effort): its exit code and its
// one stdout line are unchanged, and a --case fix folder gets no record.
test('record-pr also writes a valid wdio_fix_run record per round, keeping its one-line stdout contract', () => {
  const { root, dir } = runDir()
  const projects = join(root, 'projects')
  const approvedAt = new Date(Date.now() - 60_000).toISOString()
  writeJson(dir, 'work/fix_plan.json', planWith(DIGEST_1, approvedAt))
  writeStamp(dir, { sessionId: S1, startedAt: new Date(Date.now() - 600_000).toISOString() })
  const result = runSh(['record-pr', '--run-dir', dir, '--url', URL_25302], envOf({ root, projects }))
  expect(result.status, result.stderr).toBe(0)
  expect(jsonLine(result.stdout)).toMatchObject({ ok: true, status: 'recorded' })
  const reads = readTaskMetrics(dir)
  expect(reads.map(r => r.errors)).toEqual(reads.map(() => []))
  const round = reads.map(r => r.record).find(r => r.context.plan_digest === DIGEST_1)
  expect(round).toMatchObject({ task_type: 'wdio_fix_run', agent_verdict: 'pr-opened', round_id: `Fixture_Job_WDIO-20261122@${short(DIGEST_1)}`,
    context: { pr_count: 1, jobs: 'Fixture_Job_WDIO', build: '409', failed_tc_count: 1 } })
  expect(round.steps.map(s => s.name)).toContain('record-pr')
  reads.forEach(r => expect(validateTaskMetrics(r.record, { runDir: dir })).toEqual([]))
}, 65000)

test('record-pr in an approved-draft fix folder writes no metrics record', () => {
  const { root, dir } = runDir({ rel: ['output', 'automation-review', 'afternoon', '2026-11-21_0100', 'handoff', 'fix', 'tc-1'] })
  const result = runSh(['record-pr', '--run-dir', dir, '--url', URL_25302], envOf({ root, projects: join(root, 'projects') }))
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toBe('')
  expect(jsonLine(result.stdout)).toMatchObject({ ok: true, status: 'recorded' })
  expect(readTaskMetrics(dir)).toEqual([])
}, 65000)
