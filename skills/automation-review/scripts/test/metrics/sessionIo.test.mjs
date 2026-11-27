import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { readTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { writeRunMetrics } from '../../lib/metrics/writeIo.mjs'
import { parseSessionArgs, recordSession, startedAtOfFile } from '../../lib/metrics/sessionIo.mjs'
import { makeRun, RUN_ID, writeTranscripts } from './fixtures.mjs'
import { sessionJson } from './sessionFixtures.mjs'

const RUN_MJS = join(dirname(fileURLToPath(import.meta.url)), '../../run.mjs')
const NOW = new Date('2026-11-26T08:00:00Z')
let roots = []
afterEach(() => { roots.forEach((r) => rmSync(r, { recursive: true, force: true })); roots = [] })

// A run with priced records on disk (transcript of the stamped session s1), and one saved session JSON.
const setup = async (over = {}, name = 'grid-20261126T070000Z-C.json') => {
  const f = makeRun()
  roots.push(f.root)
  const projects = writeTranscripts(f.root, f.runDir)
  await writeRunMetrics({ runDir: f.runDir, dataRoot: f.root, env: { CLAUDE_PROJECTS_DIR: projects }, now: NOW })
  const file = join(f.root, 'output', 'automation-review', 'logs', 'sessions', name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(sessionJson({ session_id: 'sched-c-1', ...over })))
  return { ...f, file }
}
const reviewRun = (runDir) => readTaskMetrics(runDir).map((r) => r.record).find((r) => r.task_type === 'review_run')

describe('parseSessionArgs', () => {
  it('reads --file, --letter, --run-id and --case', () => {
    expect(parseSessionArgs(['session', '--file', 'x.json', '--letter', 'B', '--run-id', RUN_ID, '--case', 'k'])).toEqual({ ok: true, args: { file: 'x.json', letter: 'B', runId: RUN_ID, caseKey: 'k' } })
    expect(parseSessionArgs(['session', '--file', 'x.json', '--letter', 'A', '--run-id', RUN_ID])).toMatchObject({ ok: true, args: { caseKey: null } })
  })
  it('accepts B without a case (session B runs per run folder: the run review_run)', () => {
    expect(parseSessionArgs(['session', '--file', 'x.json', '--letter', 'B', '--run-id', RUN_ID])).toMatchObject({ ok: true, args: { letter: 'B', caseKey: null } })
  })
  it.each([
    ['no file', ['session', '--letter', 'A', '--run-id', RUN_ID]],
    ['bad letter', ['session', '--file', 'x', '--letter', 'E', '--run-id', RUN_ID]],
    ['run id without a profile', ['session', '--file', 'x', '--letter', 'A', '--run-id', '2026-11-26']],
    ['D without a case', ['session', '--file', 'x', '--letter', 'D', '--run-id', RUN_ID]],
    ['unknown flag', ['session', '--file', 'x', '--letter', 'A', '--run-id', RUN_ID, '--nope', '1']],
  ])('rejects %s', (_name, argv) => {
    expect(parseSessionArgs(argv).ok).toBe(false)
  })
})

describe('startedAtOfFile', () => {
  it('reads the start stamp scheduled.sh puts in the file name, else the mtime less the wall time', () => {
    expect(startedAtOfFile('/x/grid-20261126T070000Z-C.json', { mtimeMs: 0, wallSeconds: 10 })).toBe('2026-11-26T07:00:00Z')
    expect(startedAtOfFile('/x/session.json', { mtimeMs: Date.parse('2026-11-26T07:00:10Z'), wallSeconds: 10 })).toBe('2026-11-26T07:00:00Z')
    expect(startedAtOfFile('/x/session.json', { mtimeMs: Date.parse('2026-11-26T07:00:10Z'), wallSeconds: null })).toBe('2026-11-26T07:00:10Z')
  })
})

describe('recordSession (I/O edge)', () => {
  it('appends the C attempt to the run review_run on disk, valid, and a second call changes nothing', async () => {
    const { root, runDir, file } = await setup()
    const args = { file, letter: 'C', runId: RUN_ID, caseKey: null }
    const out = await recordSession({ dataRoot: root, now: NOW, args })
    expect(out).toMatchObject({ exitCode: 0, command: 'metrics session', status: 'added', written: 1, warnings: [] })
    const record = reviewRun(runDir)
    expect(record.attempts.at(-1)).toMatchObject({ kind: 'file', started_at: '2026-11-26T07:00:00Z', llm_cost_usd: 3.16, cost_source: 'reported' })
    expect(record.llm_cost_source).toBe('reported')
    expect(readTaskMetrics(runDir).every((r) => r.errors.length === 0)).toBe(true)
    expect(await recordSession({ dataRoot: root, now: NOW, args })).toMatchObject({ exitCode: 0, status: 'unchanged', written: 0 })
  })

  it('a session also stamped as s1 is priced once: the s1 transcript attempts go to 0', async () => {
    const { root, runDir, file } = await setup({ session_id: 's1' }, 'grid-20261126T035959Z-A.json')
    const out = await recordSession({ dataRoot: root, now: NOW, args: { file, letter: 'A', runId: RUN_ID, caseKey: null } })
    expect(out).toMatchObject({ exitCode: 0, status: 'added', warnings: [] })
    const records = readTaskMetrics(runDir).map((r) => r.record)
    const total = records.reduce((s, r) => s + (r.llm_cost_usd ?? 0), 0)
    expect(total).toBeCloseTo(3.16, 9)
    expect(readTaskMetrics(runDir).every((r) => r.errors.length === 0)).toBe(true)
  })

  it('dryRun reports the status it would reach and writes nothing', async () => {
    const { root, runDir, file } = await setup()
    const before = readTaskMetrics(runDir).map((r) => readFileSync(r.path, 'utf8'))
    const out = await recordSession({ dataRoot: root, now: NOW, args: { file, letter: 'C', runId: RUN_ID, caseKey: null }, dryRun: true })
    expect(out).toMatchObject({ exitCode: 0, status: 'added', written: 0, usd: 3.16, warnings: [] })
    expect(readTaskMetrics(runDir).map((r) => readFileSync(r.path, 'utf8'))).toEqual(before)
  })

  it('a metrics problem is one warning and exit 0: unreadable JSON, a missing run folder, no target record', async () => {
    const { root, file } = await setup()
    writeFileSync(file, '{not json')
    expect(await recordSession({ dataRoot: root, now: NOW, args: { file, letter: 'C', runId: RUN_ID, caseKey: null } })).toMatchObject({ exitCode: 0, status: 'skipped', warnings: [expect.stringMatching(/^metrics: /)] })
    expect(await recordSession({ dataRoot: root, now: NOW, args: { file, letter: 'C', runId: 'grid:2020-01-01', caseKey: null } })).toMatchObject({ exitCode: 0, status: 'skipped' })
  })
})

describe('run.sh metrics session (subprocess)', () => {
  const run = (args, root) => spawnSync(process.execPath, [RUN_MJS, 'metrics', 'session', ...args], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

  it('records the session on a temp QA_SKILLS_MAIN_ROOT and prints one JSON line', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, async () => {
    const { root, runDir, file } = await setup()
    const out = run(['--file', file, '--letter', 'C', '--run-id', RUN_ID], root)
    expect(out.status).toBe(0)
    expect(JSON.parse(out.stdout.split('\n')[0])).toMatchObject({ apiVersion: 'automation-review/v1', command: 'metrics session', status: 'added', written: 1 })
    expect(reviewRun(runDir).attempts.at(-1)).toMatchObject({ kind: 'file', cost_source: 'reported' })
    const missing = run(['--file', file, '--letter', 'D', '--run-id', RUN_ID, '--case', 'wdio-jenkins:Job:TC3'], root)
    expect(missing.status).toBe(0)
    expect(JSON.parse(missing.stdout.split('\n')[0])).toMatchObject({ status: 'no-record', warnings: [expect.stringMatching(/^metrics: /)] })
    expect(readFileSync(file, 'utf8')).toContain('sched-c-1')
  })

  it('bad usage is exit 1', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const out = run(['--letter', 'Z'], '/nonexistent')
    expect(out.status).toBe(1)
    expect(JSON.parse(out.stdout.split('\n')[0])).toMatchObject({ error: 'USAGE' })
  })
})
