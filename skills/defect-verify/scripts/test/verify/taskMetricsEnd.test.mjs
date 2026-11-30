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
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
// 100k Opus 5.5 input tokens = $0.40; the 11:00 entry is outside the stamp window and is not this run's.
const SESSION_USAGE = [entry('10:01:00', 100000), entry('11:00:00', 50000)]
// The stages behind setup()'s artifacts (inclusion.json, the screenshot, apply.json), so end warns about nothing.
const SETUP_TRACE = [
  { kind: 'stage', stage: 'read-ticket', lifecycle: 'open', ts: T('10:00:30') },
  ...[['build-inclusion', '10:01:00', '10:01:30'], ['browser-confirm', '10:02:00', '10:03:00'], ['apply', '10:04:00', '10:04:10']]
    .flatMap(([stage, a, b]) => [{ kind: 'stage', stage, lifecycle: 'open', ts: T(a) }, { kind: 'stage', stage, lifecycle: 'close', ts: T(b) }]),
]
const metricsDeps = (over = {}) => ({
  readTrace: () => [{ kind: 'stage', stage: 'read-ticket', lifecycle: 'open', ts: T('10:00:30') }],
  loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00'), main: { measured: true, usage: SESSION_USAGE }, subagents: [] }),
  readJson: (p) => JSON.parse(readFileSync(p, 'utf8')),
  readText: () => '---\nversion: 3.2.0\n---\n',
  isFile: (p) => existsSync(p) && statSync(p).isFile(),
  listDir: (p) => (existsSync(p) ? readdirSync(p) : []),
  costSession: () => { throw new Error('a run is priced from its loaded session usage, not costSession') },
  writeTaskMetrics, now: () => new Date(T('10:05:10')), skillMdPath: 'SKILL.md', projectsDir: '/nowhere', ...over,
})

describe('runEnd writes a task-metrics record', () => {
  it('end in a temp RUN_DIR yields a valid defect_verification record', async () => {
    const runDir = setup()
    const deps = {
      isDir: () => true, now: () => new Date(T('10:05:10')), env: {}, writeStamp: () => ({ code: 0 }),
      appendTrace: async () => ({ written: true, errors: [] }), readTrace: () => [],
      loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00'), main: { measured: false, reason: 'x' }, subagents: [] }),
      writeFile: (p, t) => writeFileSync(p, t), metrics: metricsDeps({ readTrace: () => SETUP_TRACE }),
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
    const { record } = readTaskMetrics(runDir)[0]
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
    expect(record.steps).toEqual([{ name: 'read-ticket', group: 'agent', phase: 'Jira read', status: 'open',
      llm_cost_usd: null, tokens: null, ai_seconds: null, wall_seconds: 280, machine_seconds: null }])
  })
  it('an unavailable run with a 3-stage trace keeps 3 unpriced steps and validates', async () => {
    const runDir = setup()
    const trace = SETUP_TRACE.slice(1)
    await writeEndMetrics(runDir, metricsDeps({ readTrace: () => trace, loadSession: () => ({ sessionId: null }), costSession }))
    const { record } = readTaskMetrics(runDir)[0]
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
    expect(record.steps.map(({ name, phase, status, wall_seconds }) => ({ name, phase, status, wall_seconds }))).toEqual([
      { name: 'build-inclusion', phase: 'Build inclusion', status: 'ok', wall_seconds: 30 },
      { name: 'browser-confirm', phase: 'Case verify', status: 'ok', wall_seconds: 60 },
      { name: 'apply', phase: 'Apply', status: 'ok', wall_seconds: 10 },
    ])
    expect(record.steps.every((s) => s.llm_cost_usd === null && s.tokens === null && s.ai_seconds === null)).toBe(true)
    expect(validateTaskMetrics(record, { runDir })).toEqual([])
  })
  it('a single run is priced on the session usage inside its stamp window', async () => {
    const runDir = setup()
    await writeEndMetrics(runDir, metricsDeps())
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.llm_cost_usd).toBe(0.4)
    expect(record.steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)).toBeCloseTo(0.4, 12)
  })
  it('sets thinking_effort on every attempt when the session carries one, and leaves it absent otherwise (SPEC-nft-tab-layout L5)', async () => {
    const withEffort = setup()
    const session = metricsDeps().loadSession()
    await writeEndMetrics(withEffort, metricsDeps({ loadSession: () => ({ ...session, thinkingEffort: 'high/xhigh' }) }))
    const { record } = readTaskMetrics(withEffort)[0]
    expect(record.attempts.map((a) => a.thinking_effort)).toEqual(['high/xhigh'])
    expect(validateTaskMetrics(record, { runDir: withEffort })).toEqual([])
    const without = setup()
    await writeEndMetrics(without, metricsDeps())
    expect(readTaskMetrics(without)[0].record.attempts.some((a) => 'thinking_effort' in a)).toBe(false)
  })
  it('stage facts whose file is absent are null', async () => {
    const runDir = setup()
    await writeEndMetrics(runDir, metricsDeps())
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.context).toMatchObject({
      jira_key: 'BCVE-1', env: 'tec-l-1', inclusion_build: '11.6.1', linked_prs: null, inclusion_next_action: null,
      cases_planned: null, cases_approved: null, cases_passed: null, verdict_proposed: null, verdict_corrected: null,
      comment_posted: null, comment_id: null, screenshots: 1, label_applied: null, transition: null,
    })
    expect(record.evidence).not.toContain('cases.json')
    expect(record.evidence).not.toContain('comment-receipt.json')
  })
  it('context.mode is interactive without mode.json, auto with an auto mode.json (auto-mode A2)', async () => {
    const legacy = setup()
    await writeEndMetrics(legacy, metricsDeps())
    expect(readTaskMetrics(legacy)[0].record.context.mode).toBe('interactive')
    const auto = setup()
    writeFileSync(join(auto, 'mode.json'), JSON.stringify({ mode: 'auto', at: T('10:00:00') }))
    await writeEndMetrics(auto, metricsDeps())
    const { record } = readTaskMetrics(auto)[0]
    expect(record.context.mode).toBe('auto')
    expect(record.human_intervention_minutes).toBe(0)
    expect(validateTaskMetrics(record, { runDir: auto })).toEqual([])
  })
  it('context.effort is the run\'s most-used effort, and steps carry model and effort (auto-mode A6)', async () => {
    const runDir = setup()
    const req = (s, effort) => ({ ts: T(s), model: OPUS, effort })
    const loadSession = () => ({
      runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00'),
      main: { measured: true, usage: SESSION_USAGE, requests: [req('10:00:40', 'high'), req('10:01:00', 'high'), req('10:02:00', 'medium'), req('11:00:00', 'low')] },
      subagents: [],
    })
    await writeEndMetrics(runDir, metricsDeps({ loadSession, readTrace: () => SETUP_TRACE }))
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.context.effort).toBe('high')
    expect(record.steps.find((s) => s.name === 'read-ticket')).toMatchObject({ model: OPUS, effort: 'high' })
    expect(validateTaskMetrics(record, { runDir })).toEqual([])
  })
  it('context.effort is null when no request named one', async () => {
    const runDir = setup()
    await writeEndMetrics(runDir, metricsDeps())
    expect(readTaskMetrics(runDir)[0].record.context.effort).toBeNull()
  })
})

describe('writeEndMetrics on a full 9-stage run (modelled on BCIN-10936)', () => {
  const OPUS = 'claude-opus-5-5'
  const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 77, cacheRead: 900, cacheCreation: 30, cacheCreation5m: 30, cacheCreation1h: 0 })
  const pair = (name, open, close) => [{ kind: 'stage', stage: name, lifecycle: 'open', ts: T(open) }, { kind: 'stage', stage: name, lifecycle: 'close', ts: T(close) }]
  const trace = [
    ...pair('read-ticket', '10:01:00', '10:02:00'), ...pair('build-inclusion', '10:02:00', '10:03:00'),
    ...pair('case-list', '10:05:00', '10:05:10'), ...pair('approve-cases', '10:05:10', '10:06:00'),
    ...pair('browser-confirm', '10:06:00', '10:20:00'), ...pair('verdict', '10:21:00', '10:21:10'),
    ...pair('approve-verdict', '10:21:10', '10:38:00'), ...pair('comment', '10:38:00', '10:39:00'), ...pair('apply', '10:39:10', '10:39:20'),
  ]
  const main = ['10:00:30', '10:01:30', '10:02:30', '10:04:00', '10:05:05', '10:05:30', '10:21:05', '10:30:00', '10:38:30', '10:39:15']
    .map((s, i) => entry(s, 1000 + i * 37))
  const sub = [entry('10:10:00', 8000), entry('10:15:00', 9000)]
  const fullRun = () => {
    const runDir = join(mkdtempSync(join(tmpdir(), 'dv-full-')), 'output', 'defect-verify', 'BCIN-10936', '20261124T0101Z-claude')
    mkdirSync(join(runDir, 'screenshots'), { recursive: true })
    ;['01-a.png', '02-b.png', '03-c.png'].forEach((f) => writeFileSync(join(runDir, 'screenshots', f), 'x'))
    const json = (f, v) => writeFileSync(join(runDir, f), JSON.stringify(v))
    writeFileSync(join(runDir, 'trace.jsonl'), trace.map((r) => JSON.stringify(r)).join('\n') + '\n')
    json('inclusion.json', { nextAction: 'VERIFY', target: { env: 'TEC_L_1183620', container: '11.6.1' }, prs: [{ url: 'u1' }] })
    json('cases.json', { key: 'BCIN-10936', approvedBy: 'human', cases: [{ id: 'TC-01', action: 'run' }, { id: 'TC-02', action: 'run' }] })
    json('results.json', { key: 'BCIN-10936', verdict: 'pass', screenshots: ['01-a.png'], cases: [{ id: 'TC-01', verdict: 'pass' }, { id: 'TC-02', verdict: 'pass' }] })
    json('apply.json', { key: 'BCIN-10936', verdict: 'pass', outcome: 'applied', exitCode: 0, plan: [{ kind: 'label', args: [] }], transition: { id: '31', name: 'Resolve', to: 'Done' } })
    json('comment-receipt.json', { issue: 'BCIN-10936', commentId: '1103513' })
    return runDir
  }
  const deps = metricsDeps({
    readTrace: () => trace,
    loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:40:00'),
      main: { measured: true, usage: main, active: [{ ts: T('10:01:30'), ms: 20000 }] },
      subagents: [{ namesThisRun: true, namesOtherRun: false, usage: sub, active: [{ ts: T('10:10:00'), ms: 90000 }] }] }),
    now: () => new Date(T('10:40:10')),
  })

  it('9 steps under 7 phases, gates grouped gate, step costs sum to the record, and the record validates', async () => {
    const runDir = fullRun()
    expect(await writeEndMetrics(runDir, deps)).toBe('')
    const { record, errors } = readTaskMetrics(runDir)[0]
    expect(errors).toEqual([])
    expect(validateTaskMetrics(record, { runDir })).toEqual([])
    const staged = record.steps.filter((s) => s.name !== '(between steps)')
    expect(staged).toHaveLength(9)
    expect(new Set(staged.map((s) => s.phase))).toEqual(new Set(['Jira read', 'Build inclusion', 'Case plan', 'Case verify', 'Verdict', 'Comment post', 'Apply']))
    expect(record.steps.filter((s) => s.group === 'gate').map((s) => s.name)).toEqual(['approve-cases', 'approve-verdict'])
    expect(record.steps.find((s) => s.name === 'browser-confirm')).toMatchObject({ group: 'subagent', ai_seconds: 90, status: 'ok' })
    expect(record.steps.find((s) => s.name === 'read-ticket').ai_seconds).toBe(20)
    expect(Math.abs(record.steps.reduce((sum, s) => sum + s.llm_cost_usd, 0) - record.llm_cost_usd)).toBeLessThanOrEqual(1e-6)
    expect(record.llm_cost_usd).toBeCloseTo(costSessionUsage({ main, subagents: [{ id: 'x', usage: sub }] }).usd, 12)
  })

  it('stage facts come from the run folder artifacts, and cases.json and comment-receipt.json are evidence', async () => {
    const runDir = fullRun()
    await writeEndMetrics(runDir, deps)
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.context).toMatchObject({
      jira_key: 'BCIN-10936', linked_prs: 1, inclusion_next_action: 'VERIFY', inclusion_checks: 1, inclusion_build: '11.6.1', install_app: 0,
      cases_planned: 2, cases_approved: 2, case_plan_revisions: null, cases_passed: 2, cases_failed: 0, cases_blocked: 0, screenshots: 3,
      verdict_proposed: 'pass', verdict_corrected: 0, comment_posted: 1, comment_id: '1103513', label_applied: 1, transition: 'closed',
    })
    expect(record.evidence).toEqual(expect.arrayContaining(['cases.json', 'comment-receipt.json']))
    expect(record.context).toMatchObject({ inclusion_fallback: 0, inclusion_original_next_action: null })
    expect(record.evidence).not.toContain('inclusion-original.json')
  })

  it('a fallback run records inclusion_fallback 1, the original next action, and inclusion-original.json as evidence (P3.4)', async () => {
    const runDir = fullRun()
    writeFileSync(join(runDir, 'inclusion-original.json'), JSON.stringify({ nextAction: 'WAITING_FOR_BUILD', target: { env: 'PQ2SM' } }))
    await writeEndMetrics(runDir, deps)
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.context).toMatchObject({ inclusion_fallback: 1, inclusion_original_next_action: 'WAITING_FOR_BUILD', inclusion_next_action: 'VERIFY' })
    expect(record.evidence).toContain('inclusion-original.json')
  })

  it('a full run has a complete trace', async () => {
    const runDir = fullRun()
    await writeEndMetrics(runDir, deps)
    expect(readTaskMetrics(runDir)[0].record.context).toMatchObject({ trace_complete: 1, stages_missing: 0 })
  })

  it('an auto-mode run without approve-cases or approve-verdict has a complete trace', async () => {
    const runDir = fullRun()
    writeFileSync(join(runDir, 'mode.json'), JSON.stringify({ mode: 'auto', at: T('10:00:00') }))
    await writeEndMetrics(runDir, { ...deps, readTrace: () => trace.filter((r) => r.stage !== 'approve-cases' && r.stage !== 'approve-verdict') })
    expect(readTaskMetrics(runDir)[0].record.context).toMatchObject({ mode: 'auto', trace_complete: 1, stages_missing: 0 })
  })

  it('a run missing its comment stage is incomplete by one', async () => {
    const runDir = fullRun()
    await writeEndMetrics(runDir, { ...deps, readTrace: () => trace.filter((r) => r.stage !== 'comment') })
    expect(readTaskMetrics(runDir)[0].record.context).toMatchObject({ trace_complete: 0, stages_missing: 1 })
  })
})

describe('writeEndMetrics in a batch (one session stamps several run folders)', () => {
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
    expect(validateTaskMetrics(rb, { runDir: b })).toEqual([])
    expect(ra.steps.map((s) => s.name)).toEqual(['read-ticket', '(between steps)'])
    expect(ra.steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)).toBeCloseTo(ra.llm_cost_usd, 12)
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
    expect('thinking_effort' in batchRecord.attempts[0]).toBe(false)
  })

  it('the batch record attempt carries the session thinking effort when known', async () => {
    const { a, b, deps } = batch()
    const effortDeps = { ...deps, loadSession: (dir) => ({ ...deps.loadSession(dir), thinkingEffort: 'medium' }) }
    await writeEndMetrics(a, effortDeps)
    await writeEndMetrics(b, effortDeps)
    const batchRecord = readTaskMetrics(a).map((x) => x.record).find((r) => r.task_type === 'verify_batch')
    expect(batchRecord.attempts[0].thinking_effort).toBe('medium')
    expect(readTaskMetrics(b)[0].record.attempts[0].thinking_effort).toBe('medium')
    expect(validateTaskMetrics(batchRecord, { runDir: a })).toEqual([])
  })
})

describe('writeEndMetrics in a batch does not depend on when or in which order the runs end', () => {
  const stage = (stageName, lifecycle, s) => ({ kind: 'stage', stage: stageName, lifecycle, ts: T(s) })
  const runIn = (root, key) => {
    const dir = join(root, 'output', 'defect-verify', key, '20261121T1000Z-claude')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'results.json'), JSON.stringify({ verdict: 'pass' }))
    return dir
  }
  const main = [entry('10:05:00', 1000), entry('10:15:00', 2000), entry('10:45:00', 4000)]
  const batch = (now) => {
    const root = mkdtempSync(join(tmpdir(), 'dv-batch-order-'))
    const a = runIn(root, 'BCVE-1')
    const b = runIn(root, 'BCVE-2')
    const traces = {
      [a]: [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00')],
      [b]: [stage('read-ticket', 'open', '10:10:00'), stage('read-ticket', 'close', '10:20:00')],
    }
    // b's stamp never closed (endedAt null): its end must not become "now".
    const windows = { [a]: [T('10:00:00'), T('10:30:00')], [b]: [T('10:10:00'), null] }
    const deps = metricsDeps({
      readTrace: (dir) => traces[dir] ?? [],
      loadSession: (dir) => ({ runtime: 'claude', sessionId: 's1', startedAt: windows[dir][0], endedAt: windows[dir][1], main: { measured: true, usage: main }, subagents: [] }),
      sessionPeers: ({ runDir }) => [a, b].filter((d) => d !== runDir),
      now: () => new Date(now),
    })
    return { a, b, deps }
  }
  const batchRecordOf = (dir) => readTaskMetrics(dir).map((x) => x.record).find((r) => r.task_type === 'verify_batch')
  const stable = ({ recorded_at: _r, ...rest }) => rest

  it('the batch record is the same whichever run ends last and at whatever time', async () => {
    const first = batch(T('11:00:10'))
    await writeEndMetrics(first.a, first.deps)
    await writeEndMetrics(first.b, first.deps)
    const second = batch('2026-12-15T00:00:00.000Z')
    await writeEndMetrics(second.b, second.deps)
    await writeEndMetrics(second.a, second.deps)
    const x = batchRecordOf(first.a)
    const y = batchRecordOf(second.a)
    expect(x.attempts[0]).toMatchObject({ started_at: T('10:00:00'), ended_at: T('10:30:00') })
    expect(stable(y)).toEqual({ ...stable(x), context: { ...x.context, batch_runs: y.context.batch_runs } })
  })
})

describe('writeEndMetrics in a batch where one run\'s record reads another session (forked session)', () => {
  const stage = (stageName, lifecycle, s) => ({ kind: 'stage', stage: stageName, lifecycle, ts: T(s) })
  const runIn = (root, key) => {
    const dir = join(root, 'output', 'defect-verify', key, '20261121T1000Z-claude')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'results.json'), JSON.stringify({ verdict: 'pass' }))
    return dir
  }
  it('the other run\'s windows claim nothing of this session: run record + batch record = the session', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-batch-fork-'))
    const a = runIn(root, 'BCVE-1')
    const b = runIn(root, 'BCVE-2')
    const main = [entry('10:05:00', 1000), entry('10:15:00', 2000), entry('10:45:00', 4000)]
    const traces = {
      [a]: [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00')],
      [b]: [stage('read-ticket', 'open', '10:10:00'), stage('read-ticket', 'close', '10:20:00')],
    }
    // a was stamped by s2 too, but its record reads s1 (its latest-started stamp).
    const sessions = { [a]: 's1', [b]: 's2' }
    const deps = metricsDeps({
      readTrace: (dir) => traces[dir] ?? [],
      loadSession: (dir) => ({ runtime: 'claude', sessionId: sessions[dir], startedAt: T('10:00:00'), endedAt: T('11:00:00'), main: { measured: true, usage: sessions[dir] === 's2' ? main : [] }, subagents: [] }),
      sessionPeers: ({ runDir, sessionId }) => (sessionId === 's2' ? [a, b] : []).filter((d) => d !== runDir),
      now: () => new Date(T('11:00:10')),
    })
    await writeEndMetrics(b, deps)
    const rb = readTaskMetrics(b).find((x) => x.record.task_type === 'defect_verification').record
    const batchRecord = readTaskMetrics(a).map((x) => x.record).find((r) => r.task_type === 'verify_batch')
    const usd = (m) => costSessionUsage({ main: m, subagents: [] }).usd
    expect(rb.llm_cost_usd).toBeCloseTo(usd([main[1]]), 12)
    expect(batchRecord.llm_cost_usd).toBeCloseTo(usd([main[0], main[2]]), 12)
  })
})

describe('writeEndMetrics for a run skipped at build-inclusion (SPEC-verify-metrics V3)', () => {
  const pair = (name, open, close) => [{ kind: 'stage', stage: name, lifecycle: 'open', ts: T(open) }, { kind: 'stage', stage: name, lifecycle: 'close', ts: T(close) }]
  const trace = [...pair('read-ticket', '10:00:30', '10:01:30'), ...pair('build-inclusion', '10:01:30', '10:04:00')]
  const skippedRun = (nextAction) => {
    const runDir = join(mkdtempSync(join(tmpdir(), 'dv-skip-')), 'output', 'defect-verify', 'BCFR-6572', '20261125T0240Z-claude')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'trace.jsonl'), trace.map((r) => JSON.stringify(r)).join('\n') + '\n')
    writeFileSync(join(runDir, 'inclusion.json'), JSON.stringify({ nextAction, target: { env: 'PQ2SM', container: null }, prs: [{ url: 'u' }] }))
    return runDir
  }
  const deps = metricsDeps({ readTrace: () => trace })

  for (const nextAction of ['AWAIT_ENV_UPGRADE', 'WAITING_FOR_BUILD']) {
    it(`inclusion ${nextAction} with no verdict writes a valid SKIPPED record with the stages that ran`, async () => {
      const runDir = skippedRun(nextAction)
      expect(await writeEndMetrics(runDir, deps)).toBe('')
      const [{ record, errors }] = readTaskMetrics(runDir)
      expect(errors).toEqual([])
      expect(validateTaskMetrics(record, { runDir })).toEqual([])
      expect(record).toMatchObject({ task_id: 'BCFR-6572', task_type: 'defect_verification', agent_verdict: 'SKIPPED', llm_cost_usd: 0.4, llm_cost_source: 'transcript' })
      expect(record.attempts.at(-1).outcome).toBe('SKIPPED')
      expect(record.context).toMatchObject({ skip_reason: nextAction, inclusion_next_action: nextAction, linked_prs: 1, cases_planned: null })
      expect(record.steps.map((s) => s.name).filter((n) => n !== '(between steps)')).toEqual(['read-ticket', 'build-inclusion'])
      expect(record.evidence).toEqual(expect.arrayContaining(['trace.jsonl', 'inclusion.json']))
      expect(record.context).toMatchObject({ trace_complete: 1, stages_missing: 0 })
    })
  }

  it('inclusion UNKNOWN "no ready env" with no verdict writes a valid NO_ENV record (V5)', async () => {
    const runDir = skippedRun('UNKNOWN')
    writeFileSync(join(runDir, 'inclusion.json'), JSON.stringify({ nextAction: 'UNKNOWN', reason: 'no ready env' }))
    expect(await writeEndMetrics(runDir, deps)).toBe('')
    const [{ record, errors }] = readTaskMetrics(runDir)
    expect(errors).toEqual([])
    expect(validateTaskMetrics(record, { runDir })).toEqual([])
    expect(record).toMatchObject({ agent_verdict: 'NO_ENV', llm_cost_source: 'transcript' })
    expect(record.attempts.at(-1).outcome).toBe('NO_ENV')
    expect(record.context).toMatchObject({ skip_reason: 'NO_ENV', trace_complete: 1, stages_missing: 0 })
  })

  it('inclusion UNKNOWN with no verdict keeps the warning and writes nothing', async () => {
    const runDir = skippedRun('UNKNOWN')
    expect(await writeEndMetrics(runDir, deps)).toMatch(/task metrics not written: no verdict/)
    expect(readTaskMetrics(runDir)).toEqual([])
  })

  it('a verdict wins over a skip nextAction, and a verdict record has no skip_reason', async () => {
    const runDir = skippedRun('AWAIT_ENV_UPGRADE')
    writeFileSync(join(runDir, 'results.json'), JSON.stringify({ verdict: 'blocked' }))
    await writeEndMetrics(runDir, deps)
    const { record } = readTaskMetrics(runDir)[0]
    expect(record.agent_verdict).toBe('BLOCKED')
    expect(record.context).not.toHaveProperty('skip_reason')
  })

  it('in a batch a skipped run keeps its own share, and run records + batch record = the session', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-skip-batch-'))
    const dirOf = (key) => join(root, 'output', 'defect-verify', key, '20261121T1000Z-claude')
    const [a, b] = [dirOf('BCVE-1'), dirOf('BCVE-2')]
    ;[a, b].forEach((d) => mkdirSync(d, { recursive: true }))
    writeFileSync(join(a, 'inclusion.json'), JSON.stringify({ nextAction: 'WAITING_FOR_BUILD' }))
    writeFileSync(join(b, 'results.json'), JSON.stringify({ verdict: 'pass' }))
    const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: T(s) })
    const traces = {
      [a]: [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00')],
      [b]: [stage('read-ticket', 'open', '10:10:00'), stage('read-ticket', 'close', '10:20:00')],
    }
    const main = [entry('10:05:00', 1000), entry('10:15:00', 2000), entry('10:45:00', 4000)]
    const sub = [entry('10:07:00', 5000)]
    const batchDeps = metricsDeps({
      readTrace: (dir) => traces[dir] ?? [],
      loadSession: (dir) => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('11:00:00'),
        main: { measured: true, usage: main }, subagents: [{ namesThisRun: dir === b, namesOtherRun: dir !== b, usage: sub }] }),
      sessionPeers: ({ runDir }) => [a, b].filter((d) => d !== runDir),
      now: () => new Date(T('11:00:10')),
    })
    expect(await writeEndMetrics(a, batchDeps)).toBe('')
    expect(await writeEndMetrics(b, batchDeps)).toBe('')
    const recordsA = readTaskMetrics(a).map((x) => x.record)
    const ra = recordsA.find((r) => r.task_type === 'defect_verification')
    const batchRecord = recordsA.find((r) => r.task_type === 'verify_batch')
    const rb = readTaskMetrics(b)[0].record
    const usd = (m, s = []) => costSessionUsage({ main: m, subagents: s.length ? [{ id: 'x', usage: s }] : [] }).usd
    expect(ra).toMatchObject({ agent_verdict: 'SKIPPED', context: expect.objectContaining({ skip_reason: 'WAITING_FOR_BUILD' }) })
    expect(ra.llm_cost_usd).toBeCloseTo(usd([main[0]]), 12)
    expect(rb.llm_cost_usd).toBeCloseTo(usd([main[1]], sub), 12)
    expect(ra.llm_cost_usd + rb.llm_cost_usd + batchRecord.llm_cost_usd).toBeCloseTo(usd(main, sub), 12)
  })
})

describe('end warns about artifacts without their stage (SPEC-verify-metrics V4)', () => {
  const endDeps = (metrics) => ({
    isDir: () => true, now: () => new Date(T('10:05:10')), env: {}, writeStamp: () => ({ code: 0 }),
    appendTrace: async () => ({ written: true, errors: [] }), readTrace: () => [],
    loadSession: () => ({ runtime: 'claude', sessionId: 's1', startedAt: T('10:00:00'), endedAt: T('10:05:00'), main: { measured: false, reason: 'x' }, subagents: [] }),
    writeFile: (p, t) => writeFileSync(p, t), metrics,
  })
  const warningLines = (stderr) => stderr.split('\n').filter((l) => l.includes('exists but no'))

  it('prints one line per artifact whose stage is missing, and still exits 0', async () => {
    const runDir = setup()
    writeFileSync(join(runDir, 'comment.json'), '{}')
    writeFileSync(join(runDir, 'comment-receipt.json'), JSON.stringify({ issue: 'BCVE-1', commentId: '9' }))
    writeFileSync(join(runDir, 'cases.json'), '{}')
    const res = await runEnd([runDir], endDeps(metricsDeps()))
    expect(res.code).toBe(0)
    expect(warningLines(res.stderr)).toEqual([
      'defect-verify warning: comment.json exists but no comment step was recorded',
      'defect-verify warning: comment-receipt.json exists but no comment step was recorded',
      'defect-verify warning: apply.json exists but no apply step was recorded',
      'defect-verify warning: cases.json exists but no case-list step was recorded',
      'defect-verify warning: inclusion.json exists but no build-inclusion step was recorded',
      'defect-verify warning: screenshots/ exists but no browser-confirm step was recorded',
    ])
  })
  it('warns even when no task-metrics record can be written', async () => {
    const runDir = setup()
    const res = await runEnd([runDir], endDeps(metricsDeps({ readJson: () => { throw new Error('absent') } })))
    expect(res.code).toBe(0)
    expect(warningLines(res.stderr)).toHaveLength(3)
  })
  it('prints no gap warning when every artifact has its stage', async () => {
    const runDir = setup()
    const res = await runEnd([runDir], endDeps(metricsDeps({ readTrace: () => SETUP_TRACE })))
    expect(warningLines(res.stderr)).toEqual([])
  })
})
