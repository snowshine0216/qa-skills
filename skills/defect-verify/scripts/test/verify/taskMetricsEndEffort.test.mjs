// writeEndMetrics records the owner's minutes at the two gates (SPEC-verify-metrics V5, SPEC-contract-ext C2).
import { describe, it, expect } from 'vitest'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendEffort, buildEffortEntry, effortPathOf, readEffort, readTaskMetrics, validateTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { writeEndMetrics } from '../../lib/verify/taskMetricsEnd.mjs'

const T = (s) => `2026-11-24T${s}.000Z`
const OPUS = 'claude-opus-5-5'
const usage = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const pair = (name, open, close) => [{ kind: 'stage', stage: name, lifecycle: 'open', ts: T(open) }, { kind: 'stage', stage: name, lifecycle: 'close', ts: T(close) }]
const record = (runDir, type = 'defect_verification') => readTaskMetrics(runDir).map((x) => x.record).find((r) => r.task_type === type)

const logEffort = (runDir, activity, minutes, round) => {
  const { entry } = buildEffortEntry({ at: T('10:30:00'), skill: 'defect-verify', activity, minutes, round })
  appendEffort(runDir, entry)
}

const metricsDeps = (over = {}) => ({
  readTrace: () => [],
  loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:40:00'), main: { measured: true, usage: [usage('10:01:30', 1000)] }, subagents: [] }),
  readJson: (p) => JSON.parse(readFileSync(p, 'utf8')),
  readText: () => '---\nversion: 3.2.0\n---\n',
  isFile: (p) => existsSync(p) && statSync(p).isFile(),
  listDir: (p) => (existsSync(p) ? readdirSync(p) : []),
  readEffort, writeTaskMetrics, now: () => new Date(T('10:40:10')), skillMdPath: 'SKILL.md', ...over,
})

describe('writeEndMetrics on a full run with an effort log', () => {
  const trace = [
    ...pair('read-ticket', '10:01:00', '10:02:00'), ...pair('build-inclusion', '10:02:00', '10:03:00'),
    ...pair('case-list', '10:05:00', '10:05:10'), ...pair('approve-cases', '10:05:10', '10:06:00'),
    ...pair('browser-confirm', '10:06:00', '10:20:00'), ...pair('verdict', '10:21:00', '10:21:10'),
    ...pair('approve-verdict', '10:21:10', '10:38:00'), ...pair('comment', '10:38:00', '10:39:00'), ...pair('apply', '10:39:10', '10:39:20'),
  ]
  const fullRun = () => {
    const runDir = join(mkdtempSync(join(tmpdir(), 'dv-effort-')), 'output', 'defect-verify', 'BCIN-10936', '20261124T0101Z-claude')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'trace.jsonl'), trace.map((r) => JSON.stringify(r)).join('\n') + '\n')
    writeFileSync(join(runDir, 'apply.json'), JSON.stringify({ verdict: 'pass', outcome: 'applied' }))
    return runDir
  }
  const deps = metricsDeps({ readTrace: () => trace })

  it('sums the two gate answers, keys them per activity, and adds the gate clock', async () => {
    const runDir = fullRun()
    logEffort(runDir, 'approve-cases', 4)
    logEffort(runDir, 'approve-verdict', 6)
    expect(await writeEndMetrics(runDir, deps)).toBe('')
    const r = record(runDir)
    expect(validateTaskMetrics(r, { runDir })).toEqual([])
    expect(r.human_intervention_minutes).toBe(10)
    expect(r.context).toMatchObject({ human_minutes_approve_cases: 4, human_minutes_approve_verdict: 6, gate_wall_seconds: 50 + 1010 })
  })

  it('no effort log means 0 minutes and no human_minutes_* keys', async () => {
    const runDir = fullRun()
    expect(await writeEndMetrics(runDir, deps)).toBe('')
    const r = record(runDir)
    expect(r.human_intervention_minutes).toBe(0)
    expect(Object.keys(r.context).filter((k) => k.startsWith('human_minutes_'))).toEqual([])
    expect(r.context.gate_wall_seconds).toBe(1060)
  })

  it('a bad log line is a warning and the record is still written with the good lines', async () => {
    const runDir = fullRun()
    logEffort(runDir, 'approve-cases', 4)
    appendFileSync(effortPathOf(runDir), 'not json\n')
    const warning = await writeEndMetrics(runDir, deps)
    expect(warning).toMatch(/human-effort\.jsonl line 2: not JSON/)
    expect(warning).not.toMatch(/task metrics not written/)
    const r = record(runDir)
    expect(validateTaskMetrics(r, { runDir })).toEqual([])
    expect(r.human_intervention_minutes).toBe(4)
  })

  it('an unreadable log is a warning and 0 minutes', async () => {
    const runDir = fullRun()
    const warning = await writeEndMetrics(runDir, { ...deps, readEffort: () => { throw new Error('EACCES') } })
    expect(warning).toMatch(/human effort not read: EACCES/)
    expect(record(runDir).human_intervention_minutes).toBe(0)
  })
})

describe('writeEndMetrics in a batch: the combined case-list approval lands only on verify_batch', () => {
  const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: T(s) })
  const batch = () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-effort-batch-'))
    const dirOf = (key) => join(root, 'output', 'defect-verify', key, '20261124T1000Z-claude')
    const [a, b] = [dirOf('BCVE-1'), dirOf('BCVE-2')]
    ;[a, b].forEach((d) => {
      mkdirSync(d, { recursive: true })
      writeFileSync(join(d, 'results.json'), JSON.stringify({ verdict: 'pass' }))
    })
    const traces = {
      [a]: [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00'), ...pair('approve-verdict', '10:10:00', '10:12:00')],
      [b]: [stage('read-ticket', 'open', '10:15:00'), stage('read-ticket', 'close', '10:20:00'), ...pair('approve-verdict', '10:20:00', '10:21:00')],
    }
    logEffort(a, 'approve-cases', 5, 'batch')
    logEffort(a, 'approve-verdict', 3)
    logEffort(b, 'approve-verdict', 2)
    const deps = metricsDeps({
      readTrace: (dir) => traces[dir] ?? [],
      loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('11:00:00'), main: { measured: true, usage: [usage('10:05:00', 1000)] }, subagents: [] }),
      sessionPeers: ({ runDir }) => [a, b].filter((d) => d !== runDir),
      now: () => new Date(T('11:00:10')),
    })
    return { a, b, deps }
  }

  it('run records hold their own verdict minutes; verify_batch holds the batch round', async () => {
    const { a, b, deps } = batch()
    expect(await writeEndMetrics(b, deps)).toBe('')
    expect(await writeEndMetrics(a, deps)).toBe('')
    const [ra, rb, rbatch] = [record(a), record(b), record(a, 'verify_batch')]
    ;[[ra, a], [rb, b], [rbatch, a]].forEach(([r, dir]) => expect(validateTaskMetrics(r, { runDir: dir })).toEqual([]))
    expect(ra.human_intervention_minutes).toBe(3)
    expect(ra.context).not.toHaveProperty('human_minutes_approve_cases')
    expect(ra.context).toMatchObject({ human_minutes_approve_verdict: 3, gate_wall_seconds: 120 })
    expect(rb.human_intervention_minutes).toBe(2)
    expect(rbatch.human_intervention_minutes).toBe(5)
    expect(rbatch.context).toMatchObject({ human_minutes_approve_cases: 5 })
    expect(rbatch.context).not.toHaveProperty('human_minutes_approve_verdict')
  })

  it('whichever run ends last, the batch record holds the same minutes', async () => {
    const { a, b, deps } = batch()
    await writeEndMetrics(a, deps)
    const first = record(a, 'verify_batch')
    await writeEndMetrics(b, deps)
    expect(record(a, 'verify_batch')).toEqual(first)
    expect(first.human_intervention_minutes).toBe(5)
  })
})
