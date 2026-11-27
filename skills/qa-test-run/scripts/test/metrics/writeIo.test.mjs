// metrics.mjs + writeIo.mjs (SPEC-plan-run-metrics M3): the I/O edge that writes the test_run record.
// Subprocess tests with real temp folders and a real fixture transcript in a temp projects dir.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { gatherTestRun } from '../../lib/metrics/writeIo.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(HERE, '..', '..', '..')
const FIXTURES = join(HERE, '..', 'execution', 'fixtures')
const S1 = '11111111-2222-3333-4444-555555555555'
const S2 = '66666666-7777-8888-9999-000000000000'
const T = (s) => `2026-11-26T${s}.000Z`

const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
const user = (s, text) => JSON.stringify({ type: 'user', timestamp: T(s), message: { role: 'user', content: text } })
const lines = (...items) => `${items.join('\n')}\n`

const writeSession = (projects, sessionId, { main, lane }) => {
  const proj = join(projects, 'proj')
  mkdirSync(join(proj, sessionId, 'subagents'), { recursive: true })
  writeFileSync(join(proj, `${sessionId}.jsonl`), main)
  if (lane) writeFileSync(join(proj, sessionId, 'subagents', 'agent-lane1.jsonl'), lane)
}

const stamp = (runDir, sessionId, startedAt, endedAt) => {
  mkdirSync(join(runDir, 'receipts'), { recursive: true })
  writeFileSync(join(runDir, 'receipts', `session-claude-${sessionId}.json`), JSON.stringify({ schema: 1, skill: 'qa-test-run', runtime: 'claude', sessionId, startedAt, endedAt }))
}

const setup = (fixture = 'paused.md') => {
  const base = mkdtempSync(join(tmpdir(), 'qtr-metrics-'))
  const projects = join(base, 'projects')
  const runDir = join(base, 'output', 'qa-test-run', 'BCIN-1', 'runs', '20261126-0900')
  mkdirSync(runDir, { recursive: true })
  copyFileSync(join(FIXTURES, fixture), join(runDir, 'test-results.md'))
  writeSession(projects, S1, {
    main: lines(user('09:01:00', 'run the plan'), assistant(1, '09:02:00', 1000)),
    lane: lines(user('09:03:00', 'Lane 1: sign in as QA_LANE_1 (env QA_LANE_1_USER) and run TC-01'), assistant(2, '09:04:00', 500)),
  })
  stamp(runDir, S1, T('09:00:00'), T('09:30:00'))
  const env = { PATH: process.env.PATH, HOME: base, CLAUDE_PROJECTS_DIR: projects, QA_SKILLS_MAIN_ROOT: base }
  return { base, projects, runDir, env }
}

const run = (args, env) => spawnSync(process.execPath, ['scripts/metrics.mjs', ...args], { cwd: SKILL_ROOT, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const metricsFiles = (runDir) => (existsSync(join(runDir, 'metrics')) ? readdirSync(join(runDir, 'metrics')).filter((f) => f.endsWith('.json')) : [])

const request = (s, effort) => JSON.stringify({ type: 'api-request', timestamp: T(s), params: { model: 'claude-opus-5-5', output_config: { effort } } })
const gathered = ({ runDir, projects }) => gatherTestRun({ runDir, jiraKey: 'BCIN-1', runId: '20261126-0900', now: new Date(T('11:00:00')), projectsDir: projects, skillMdPath: join(SKILL_ROOT, 'SKILL.md') })

describe('gatherTestRun: thinking effort (SPEC-nft-tab-layout L5)', () => {
  it('sets thinking_effort on the session attempt from the main transcript, then the lanes', async () => {
    const ctx = setup()
    writeSession(ctx.projects, S1, {
      main: lines(user('09:01:00', 'run the plan'), request('09:01:30', 'high'), assistant(1, '09:02:00', 1000)),
      lane: lines(user('09:03:00', 'Lane 1: sign in as QA_LANE_1 (env QA_LANE_1_USER) and run TC-01'), request('09:03:30', 'medium'), assistant(2, '09:04:00', 500)),
    })
    const { record } = await gathered(ctx)
    expect(record.attempts.map((a) => a.thinking_effort)).toEqual(['high/medium'])
    expect(validateTaskMetrics(record)).toEqual([])
  })

  it('leaves the key absent when the transcript carries none', async () => {
    const { record } = await gathered(setup())
    expect(record.attempts.some((a) => 'thinking_effort' in a)).toBe(false)
  })
})

describe('metrics.mjs writes one test_run record per RUN_ID', () => {
  it('writes a valid record at pause, then a second session adds an attempt and keeps the old file', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { projects, runDir, env } = setup()
    const first = run([runDir], env)
    expect(first.status).toBe(0)
    expect(first.stderr).toBe('')
    expect(JSON.parse(first.stdout).written).toMatch(/metrics\/.+\.json$/)
    const [one] = readTaskMetrics(runDir)
    expect(one.errors).toEqual([])
    expect(one.record).toMatchObject({ task_type: 'test_run', task_id: 'test_run:20261126-0900', round_id: 'BCIN-1@run-20261126-0900', agent_verdict: 'paused', attempt: 1, harness_version: '0.2.0', llm_cost_source: 'transcript' })
    expect(one.record.steps.map((s) => s.name)).toEqual(['coordinator', 'lane-1'])
    expect(one.record.evidence).toEqual(['test-results.md', 'receipts/'])
    expect(one.record.context.gate_wall_seconds).toBeNull()

    writeSession(projects, S2, { main: lines(user('10:01:00', 'resume'), assistant(3, '10:02:00', 800)) })
    stamp(runDir, S2, T('10:00:00'), T('10:20:00'))
    const second = run([runDir], env)
    expect(second.status).toBe(0)
    const [two] = readTaskMetrics(runDir)
    expect(validateTaskMetrics(two.record, { runDir })).toEqual([])
    expect(two.record.attempts.map((a) => a.outcome)).toEqual(['stopped', 'paused'])
    expect(readdirSync(join(runDir, 'metrics', 'versions'))).toHaveLength(1)
  })

  it('counts owner-wait time and owner minutes from the trace and effort log', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { runDir, env } = setup('finished.md')
    const stage = (lifecycle, s) => JSON.stringify({ schema_version: 1, kind: 'stage', stage: 'owner-wait', lifecycle, ts: T(s) })
    writeFileSync(join(runDir, 'trace.jsonl'), lines(stage('open', '09:05:00'), stage('close', '09:07:30')))
    mkdirSync(join(runDir, 'metrics'), { recursive: true })
    const effort = (activity, minutes, skill = 'qa-test-run') => JSON.stringify({ schema: 'qa-human-effort/v1', at: T('09:08:00'), skill, activity, minutes, round: '20261126-0900', note: null })
    writeFileSync(join(runDir, 'metrics', 'human-effort.jsonl'), lines(effort('start-approval', 3), effort('other', 9, 'qa-test-plan')))
    const r = run([runDir], env)
    expect(r.status).toBe(0)
    const [one] = readTaskMetrics(runDir)
    expect(one.record).toMatchObject({ agent_verdict: 'finished', human_intervention_minutes: 3 })
    expect(one.record.context).toMatchObject({ gate_wall_seconds: 150, human_minutes_start_approval: 3 })
    expect(one.record.evidence).toEqual(['test-results.md', 'trace.jsonl', 'metrics/human-effort.jsonl', 'receipts/'])
  })

  it('makes the record unavailable when an owner effort entry falls outside the only stamp window', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { runDir, env } = setup('finished.md')
    const stage = (lifecycle, s) => JSON.stringify({ schema_version: 1, kind: 'stage', stage: 'owner-wait', lifecycle, ts: T(s) })
    writeFileSync(join(runDir, 'trace.jsonl'), lines(stage('open', '09:05:00'), stage('close', '09:07:30')))
    const before = run([runDir, '--dry-run'], env)
    expect(before.status).toBe(0)
    expect(JSON.parse(before.stdout).record).toMatchObject({ llm_cost_source: 'transcript', context: { unstamped_activity: 0 } })
    mkdirSync(join(runDir, 'metrics'), { recursive: true })
    const effort = (at, skill) => JSON.stringify({ schema: 'qa-human-effort/v1', at: T(at), skill, activity: 'candidate-review', minutes: 4, round: '20261126-0900', note: null })
    writeFileSync(join(runDir, 'metrics', 'human-effort.jsonl'), lines(effort('09:45:00', 'qa-test-run'), effort('09:50:00', 'qa-test-plan')))
    const r = run([runDir], env)
    expect(r.status).toBe(0)
    const [one] = readTaskMetrics(runDir)
    expect(one.errors).toEqual([])
    expect(validateTaskMetrics(one.record, { runDir })).toEqual([])
    expect(one.record).toMatchObject({ llm_cost_usd: null, llm_cost_source: 'unavailable', human_intervention_minutes: 4 })
    expect(one.record.attempts.every((a) => a.llm_cost_usd === null)).toBe(true)
    expect(one.record.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
    expect(one.record.context.unstamped_activity).toBe(1)
  })

  it('--dry-run prints the record and writes nothing', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { runDir, env } = setup()
    const r = run([runDir, '--dry-run'], env)
    expect(r.status).toBe(0)
    const out = JSON.parse(r.stdout)
    expect(out.dryRun).toBe(true)
    expect(out.record.task_id).toBe('test_run:20261126-0900')
    expect(metricsFiles(runDir)).toEqual([])
  })
})

describe('metrics.mjs is best effort', () => {
  it('a running run gets a warning, exit 0 and no record', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { runDir, env } = setup('midrun.md')
    const r = run([runDir], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stderr.trim())).toEqual({ warning: 'run state running is not finished or paused; no record written' })
    expect(metricsFiles(runDir)).toEqual([])
  })

  it('a run with no test-results.md gets a warning, exit 0', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { runDir, env } = setup()
    const bare = join(dirname(runDir), '20261126-1000')
    mkdirSync(bare)
    const r = run([bare], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stderr.trim()).warning).toMatch(/run state unknown/)
    expect(metricsFiles(bare)).toEqual([])
  })
})

describe('metrics.mjs refuses a bad run folder (exit 2)', () => {
  it('a folder outside <main-root>/output/qa-test-run/', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { base, env } = setup()
    const outside = join(base, 'elsewhere', 'BCIN-1', 'runs', '20261126-0900')
    mkdirSync(outside, { recursive: true })
    const r = run([outside], env)
    expect(r.status).toBe(2)
    expect(JSON.parse(r.stderr.trim()).error).toMatch(/output\/qa-test-run/)
  })

  it('a missing folder or no argument', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { base, env } = setup()
    expect(run([join(base, 'output', 'qa-test-run', 'BCIN-1', 'runs', 'nope')], env).status).toBe(2)
    const none = run([], env)
    expect(none.status).toBe(2)
    expect(JSON.parse(none.stderr.trim()).error).toMatch(/usage/i)
  })
})
