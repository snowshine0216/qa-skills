import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { costSession, readTaskMetrics, validateTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { runEnd } from '../../lib/verify/runVerbs.mjs'
import { writeEndMetrics } from '../../lib/verify/taskMetricsEnd.mjs'

const T = (s) => `2026-11-21T${s}.000Z`
const setup = () => {
  const runDir = join(mkdtempSync(join(tmpdir(), 'dv-')), 'output', 'defect-verify', 'BCVE-1', '20261121T1000Z-claude')
  mkdirSync(join(runDir, 'screenshots'), { recursive: true })
  writeFileSync(join(runDir, 'trace.jsonl'), '')
  writeFileSync(join(runDir, 'screenshots', '01-a.png'), 'x')
  writeFileSync(join(runDir, 'apply.json'), JSON.stringify({ verdict: 'failed' }))
  writeFileSync(join(runDir, 'inclusion.json'), JSON.stringify({ target: { env: 'tec-l-1', container: '11.6.1' } }))
  return runDir
}
const metricsDeps = (over = {}) => ({
  readTrace: () => [{ kind: 'stage', stage: 'read-ticket', lifecycle: 'open', ts: T('10:00:30') }],
  loadSession: () => ({ sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00') }),
  readJson: (p) => JSON.parse(readFileSync(p, 'utf8')),
  readText: () => '---\nversion: 3.2.0\n---\n',
  isFile: (p) => existsSync(p) && statSync(p).isFile(),
  listDir: (p) => (existsSync(p) ? readdirSync(p) : []),
  costSession: () => ({ transcriptFound: true, usd: 0.4, models: { 'claude-opus-5-5': { tokens: { input: 5, output: 5, cacheRead: 0, cacheCreation: 0 }, usd: 0.4 } } }),
  writeTaskMetrics, now: () => new Date(T('10:05:10')), skillMdPath: 'SKILL.md', projectsDir: '/nowhere', ...over,
})

describe('runEnd writes a task-metrics record', () => {
  it('end in a temp RUN_DIR yields a valid defect_verification record', async () => {
    const runDir = setup()
    const deps = {
      isDir: () => true, now: () => new Date(T('10:05:10')), env: {}, writeStamp: () => ({ code: 0 }),
      appendTrace: async () => ({ written: true, errors: [] }), readTrace: () => [],
      loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00'), main: { measured: false, reason: 'x' }, subagents: [] }),
      writeFile: (p, t) => writeFileSync(p, t), metrics: metricsDeps(),
    }
    const res = await runEnd([runDir], deps)
    expect(res.code).toBe(0)
    expect(res.stderr).toBe('')
    const [{ record, errors }] = readTaskMetrics(runDir)
    expect(errors).toEqual([])
    expect(record).toMatchObject({ task_id: 'BCVE-1', agent_verdict: 'NOT_FIXED', elapsed_seconds: 300, llm_cost_usd: 0.4, model: 'claude-opus-5-5', harness_version: '3.2.0' })
    expect(record.evidence).toContain('screenshots/01-a.png')
    expect(validateTaskMetrics(record, { runDir })).toEqual([])
  })
  it('a metrics failure is a warning, end still exits 0', async () => {
    const runDir = setup()
    const warn = await writeEndMetrics(runDir, metricsDeps({ writeTaskMetrics: () => { throw new Error('disk full') } }))
    expect(warn).toMatch(/task metrics not written: disk full/)
  })
  it('no verdict means a warning and no record', async () => {
    const runDir = setup()
    const warn = await writeEndMetrics(runDir, metricsDeps({ readJson: () => { throw new Error('absent') } }))
    expect(warn).toMatch(/no verdict/)
    expect(readTaskMetrics(runDir)).toEqual([])
  })
  it('is unavailable without a session id', async () => {
    const runDir = setup()
    await writeEndMetrics(runDir, metricsDeps({ loadSession: () => ({ sessionId: null }), costSession }))
    expect(readTaskMetrics(runDir)[0].record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
  })
})

describe('writeEndMetrics in a batch (one session stamps several run folders)', () => {
  const OPUS = 'claude-opus-5-5'
  const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
  const stage = (stageName, lifecycle, s) => ({ kind: 'stage', stage: stageName, lifecycle, ts: T(s) })
  const runIn = (root, key) => {
    const dir = join(root, 'output', 'defect-verify', key, '20261121T1000Z-claude')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'results.json'), JSON.stringify({ verdict: 'pass' }))
    return dir
  }
  const main = [entry('10:05:00', 1000), entry('10:15:00', 2000), entry('10:45:00', 4000)]
  const sub = [entry('10:07:00', 5000)]
  const batch = () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-batch-'))
    const a = runIn(root, 'BCVE-1')
    const b = runIn(root, 'BCVE-2')
    const traces = {
      [a]: [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00')],
      [b]: [stage('read-ticket', 'open', '10:10:00'), stage('read-ticket', 'close', '10:20:00')],
    }
    const deps = metricsDeps({
      readTrace: (dir) => traces[dir] ?? [],
      loadSession: (dir) => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('11:00:00'),
        main: { measured: true, usage: main }, subagents: [{ namesThisRun: dir === a, namesOtherRun: dir !== a, usage: sub }] }),
      sessionPeers: ({ runDir }) => [a, b].filter((d) => d !== runDir),
      costSession: () => { throw new Error('a batch run must not be priced over the whole session window') },
      now: () => new Date(T('11:00:10')),
    })
    return { a, b, deps }
  }
  const usd = (m, s = []) => costSessionUsage({ main: m, subagents: s.length ? [{ id: 'x', usage: s }] : [] }).usd

  it('each record holds only its own share; the records do not add up to more than the session', async () => {
    const { a, b, deps } = batch()
    expect(await writeEndMetrics(a, deps)).toBe('')
    expect(await writeEndMetrics(b, deps)).toBe('')
    const ra = readTaskMetrics(a)[0].record
    const rb = readTaskMetrics(b)[0].record
    expect(ra.llm_cost_usd).toBeCloseTo(usd([main[0]], sub), 12)
    expect(rb.llm_cost_usd).toBeCloseTo(usd([main[1]]), 12)
    expect(ra.llm_cost_usd + rb.llm_cost_usd).toBeLessThan(usd(main, sub))
    expect(validateTaskMetrics(ra, { runDir: a })).toEqual([])
  })

  it('the remainder goes to one verify_batch record in the first run, so the records add up to the session', async () => {
    const { a, b, deps } = batch()
    await writeEndMetrics(a, deps)
    const afterFirstEnd = readTaskMetrics(a).map((x) => x.record).find((r) => r.task_type === 'verify_batch')
    await writeEndMetrics(b, deps)
    const recordsA = readTaskMetrics(a).map((x) => x.record)
    const batchRecord = recordsA.find((r) => r.task_type === 'verify_batch')
    expect(batchRecord).toBeDefined()
    expect(readTaskMetrics(b).map((x) => x.record.task_type)).toEqual(['defect_verification'])
    expect(validateTaskMetrics(batchRecord, { runDir: a })).toEqual([])
    const ra = recordsA.find((r) => r.task_type === 'defect_verification')
    const rb = readTaskMetrics(b)[0].record
    expect(batchRecord.llm_cost_usd).toBeCloseTo(usd([main[2]]), 12)
    expect(ra.llm_cost_usd + rb.llm_cost_usd + batchRecord.llm_cost_usd).toBeCloseTo(usd(main, sub), 12)
    // whichever run's end writes it, the batch record comes out the same
    expect(batchRecord).toEqual(afterFirstEnd)
  })
})
