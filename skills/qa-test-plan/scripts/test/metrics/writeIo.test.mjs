// metrics.mjs + writeIo.mjs (SPEC-plan-run-metrics M2): the I/O edge that writes plan_round records.
// Subprocess tests on a temp main root with a fixture trace, stamp, transcript, TLC run and PBT summary.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { costSessionUsage, readSessionUsage, readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { gatherPlanRounds } from '../../lib/metrics/writeIo.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(HERE, '..', '..', '..')
const REPO_ROOT = join(SKILL_ROOT, '..', '..')
const PLAN_FIXTURE = join(REPO_ROOT, 'lib', 'qa-plans', 'tests', 'fixtures', 'detailed.test-plan.md')
const S1 = '11111111-2222-3333-4444-555555555555'
const T = (s) => `2026-11-26T${s}.000Z`
const SECOND_CLOSE = T('09:40:00')

const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
const user = (s, text) => JSON.stringify({ type: 'user', timestamp: T(s), message: { role: 'user', content: text } })
const lines = (...items) => `${items.join('\n')}\n`
const put = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof text === 'string' ? text : JSON.stringify(text))
}

const stage = (name, lifecycle, s) => JSON.stringify({ schema_version: 1, kind: 'stage', ts: T(s), stage: name, lifecycle, reason: null, error: null })
const TRACE = lines(
  stage('draft', 'open', '09:01:00'), stage('draft', 'close', '09:05:00'),
  stage('owner-review', 'open', '09:06:00'), stage('owner-review', 'close', '09:10:00'),
  stage('model-run', 'open', '09:15:00'), stage('model-run', 'close', '09:20:00'),
  stage('pbt', 'open', '09:21:00'), stage('pbt', 'close', '09:25:00'),
  stage('owner-review', 'open', '09:30:00'), stage('owner-review', 'close', '09:40:00'),
  JSON.stringify({ kind: 'step', ts: SECOND_CLOSE, stage: 'owner-review', name: 'owner-decision', status: 'ok', decision: 'approved', reason: null }),
)

const setup = () => {
  const base = mkdtempSync(join(tmpdir(), 'qtp-metrics-'))
  const projects = join(base, 'projects')
  const featureDir = join(base, 'output', 'qa-test-plan', 'BCIN-1-formal')
  put(join(featureDir, 'trace.jsonl'), TRACE)
  copyFileSync(PLAN_FIXTURE, join(featureDir, 'test-plan.md'))
  put(join(featureDir, 'receipts', `session-claude-${S1}.json`), { schema: 1, skill: 'qa-test-plan', runtime: 'claude', sessionId: S1, startedAt: T('09:00:00'), endedAt: T('09:50:00') })
  put(join(projects, 'proj', `${S1}.jsonl`), lines(
    user('09:00:30', 'plan BCIN-1'), assistant(1, '09:02:00', 1000), assistant(2, '09:12:00', 2000),
    assistant(3, '09:22:00', 3000), assistant(4, '09:35:00', 4000), assistant(5, '09:45:00', 5000),
  ))
  const run = 'output/qa-test-plan/models/M/20261126T091600Z-M/run.json'
  put(join(base, run), { schema: 'formal-tlc-run/v1', startedAt: T('09:16:00'), wallMs: 42_400 })
  put(join(featureDir, 'formal', 'runs.jsonl'), lines(JSON.stringify({ schema: 'formal-tlc-run-pointer/v1', run }), 'not json'))
  put(join(featureDir, 'formal', 'coverage.json'), { schema: 'formal-coverage/v1', at: T('09:24:00'), wallMs: 3000 })
  put(join(base, 'output', 'qa-formal', 'pbt', 'x', 'summary.json'), { schema: 'formal-pbt-run/v1', featureKey: 'BCIN-1', startedAt: T('09:22:00'), wallMs: 90_000 })
  put(join(featureDir, 'metrics', 'human-effort.jsonl'), lines(JSON.stringify({ schema: 'qa-human-effort/v1', at: T('09:10:00'), skill: 'qa-test-plan', activity: 'plan-review', minutes: 12, round: 'r1', note: null })))
  const env = { PATH: process.env.PATH, HOME: base, CLAUDE_PROJECTS_DIR: projects, QA_SKILLS_MAIN_ROOT: base }
  return { base, projects, featureDir, env }
}

const run = (args, env) => spawnSync(process.execPath, ['scripts/metrics.mjs', ...args], { cwd: SKILL_ROOT, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const recordFiles = (dir) => (existsSync(join(dir, 'metrics')) ? readdirSync(join(dir, 'metrics')).filter((f) => f.endsWith('.json')) : [])
const harnessVersion = () => /^version:\s*(\S+)\s*$/m.exec(readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8'))[1]
const byRound = (dir) => Object.fromEntries(readTaskMetrics(dir).map(({ record, errors }) => [record.task_id, { record, errors }]))

const pricedUpTo = (projects, until) => {
  const read = readSessionUsage({ sessionId: S1, projectsDir: projects })
  return costSessionUsage({ main: read.main.filter((e) => Date.parse(e.ts) <= Date.parse(until)), subagents: [] }).usd
}

const request = (s, effort) => JSON.stringify({ type: 'api-request', timestamp: T(s), params: { model: 'claude-opus-5-5', output_config: { effort } } })
const gathered = ({ base, projects, featureDir }) => gatherPlanRounds({ featureDir, mainRoot: base, now: new Date(T('10:00:00')), projectsDir: projects, skillMdPath: join(SKILL_ROOT, 'SKILL.md') })

describe('gatherPlanRounds: thinking effort (SPEC-nft-tab-layout L5)', () => {
  it('sets thinking_effort on each session attempt when the transcript carries effort', () => {
    const ctx = setup()
    const transcript = join(ctx.projects, 'proj', `${S1}.jsonl`)
    writeFileSync(transcript, `${request('09:00:40', 'high')}\n${request('09:30:00', 'xhigh')}\n${readFileSync(transcript, 'utf8')}`)
    const { records } = gathered(ctx)
    expect(records.flatMap((r) => r.attempts.map((a) => a.thinking_effort))).toEqual(['high/xhigh', 'high/xhigh'])
    records.forEach((r) => expect(validateTaskMetrics(r)).toEqual([]))
  })

  it('leaves the key absent when the transcript carries none', () => {
    const { records } = gathered(setup())
    expect(records.flatMap((r) => r.attempts).some((a) => 'thinking_effort' in a)).toBe(false)
  })
})

describe('metrics.mjs writes one plan_round record per closed owner-review round', () => {
  it('writes two valid records whose costs sum to the transcript up to the second close', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { projects, featureDir, env } = setup()
    const r = run([featureDir], env)
    expect(r.status).toBe(0)
    expect(r.stderr).toBe('')
    expect(JSON.parse(r.stdout).written).toHaveLength(2)
    const records = byRound(featureDir)
    const one = records['plan_round:BCIN-1-formal:r1']
    const two = records['plan_round:BCIN-1-formal:r2']
    expect([one.errors, two.errors]).toEqual([[], []])
    expect(validateTaskMetrics(two.record, { runDir: featureDir })).toEqual([])
    expect(one.record.llm_cost_usd + two.record.llm_cost_usd).toBeCloseTo(pricedUpTo(projects, SECOND_CLOSE), 10)
    expect(Math.min(one.record.llm_cost_usd, two.record.llm_cost_usd)).toBeGreaterThan(0)
    expect(pricedUpTo(projects, SECOND_CLOSE)).toBeLessThan(pricedUpTo(projects, T('09:50:00')))
    expect(one.record).toMatchObject({ reference_verdict: null, human_intervention_minutes: 12, harness_version: harnessVersion(), llm_cost_source: 'transcript' })
    expect(one.record.context).toMatchObject({ cases: null, questions: null, has_model: null })
    expect(two.record).toMatchObject({ reference_verdict: 'approved', round_id: 'BCIN-1@plan-r2' })
    expect(two.record.context).toMatchObject({ cases: 5, questions: 0, has_model: 1, tla_machine_seconds: 45, pbt_machine_seconds: 90, pbt_runs: 1, owner_minutes_reported: 0, unstamped_activity: 0 })
    expect(one.record.context.unstamped_activity).toBe(0)
    expect(two.record.steps.find((s) => s.name === 'pbt').machine_seconds).toBe(90)
    expect(two.record.evidence).toEqual(['trace.jsonl', 'test-plan.md', 'formal/runs.jsonl', 'formal/coverage.json', 'metrics/human-effort.jsonl', 'receipts/'])
  })

  it('makes a round unavailable when a PBT run in it started outside every stamped session', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { featureDir, base, env } = setup()
    put(join(featureDir, 'receipts', `session-claude-${S1}.json`), { schema: 1, skill: 'qa-test-plan', runtime: 'claude', sessionId: S1, startedAt: T('09:00:00'), endedAt: T('09:30:00') })
    const before = run([featureDir, '--dry-run'], env)
    expect(before.status).toBe(0)
    expect(JSON.parse(before.stdout).records.map((x) => [x.llm_cost_source, x.context.unstamped_activity])).toEqual([['transcript', 0], ['transcript', 0]])
    put(join(base, 'output', 'qa-formal', 'pbt', 'late', 'summary.json'), { schema: 'formal-pbt-run/v1', featureKey: 'BCIN-1', startedAt: T('09:33:00'), wallMs: 60_000 })
    const r = run([featureDir], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout).written).toHaveLength(2)
    const records = byRound(featureDir)
    const one = records['plan_round:BCIN-1-formal:r1']
    const two = records['plan_round:BCIN-1-formal:r2']
    expect([one.errors, two.errors]).toEqual([[], []])
    expect(two.record).toMatchObject({ llm_cost_usd: null, llm_cost_source: 'unavailable' })
    expect(two.record.attempts.every((a) => a.llm_cost_usd === null && a.cost_source === 'unavailable')).toBe(true)
    expect(two.record.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
    expect(two.record.context).toMatchObject({ unstamped_activity: 1, pbt_machine_seconds: 150, pbt_runs: 2 })
    expect(one.record).toMatchObject({ llm_cost_source: 'transcript' })
    expect(one.record.llm_cost_usd).toBeGreaterThan(0)
    expect(one.record.context.unstamped_activity).toBe(0)
  })

  it('--dry-run prints the records and writes nothing', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { featureDir, env } = setup()
    const r = run([featureDir, '--dry-run'], env)
    expect(r.status).toBe(0)
    const out = JSON.parse(r.stdout)
    expect(out.dryRun).toBe(true)
    expect(out.records.map((x) => x.task_id)).toEqual(['plan_round:BCIN-1-formal:r1', 'plan_round:BCIN-1-formal:r2'])
    expect(recordFiles(featureDir)).toEqual([])
  })

  it('--round 1 writes only that round, without today\'s plan counts', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { featureDir, env } = setup()
    const r = run([featureDir, '--round', '1'], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout).written).toHaveLength(1)
    const [only] = readTaskMetrics(featureDir)
    expect(only.record.task_id).toBe('plan_round:BCIN-1-formal:r1')
    expect(only.record.context.cases).toBeNull()
  })
})

describe('metrics.mjs is best effort', () => {
  it('a folder with no closed owner-review round gets a warning, exit 0, nothing written', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { base, env } = setup()
    const bare = join(base, 'output', 'qa-test-plan', 'BCIN-2')
    mkdirSync(bare)
    const r = run([bare], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout)).toEqual({ written: [] })
    expect(JSON.parse(r.stderr.trim())).toEqual({ warning: 'no closed owner-review round; nothing written' })
    expect(recordFiles(bare)).toEqual([])
  })

  it('a round that is not closed gets a warning, exit 0', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { featureDir, env } = setup()
    const r = run([featureDir, '--round', '3'], env)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stderr.trim()).warning).toMatch(/round 3 is not a closed owner-review round/)
    expect(recordFiles(featureDir)).toEqual([])
  })
})

describe('metrics.mjs refuses bad arguments (exit 2)', () => {
  it('a folder outside <main-root>/output/qa-test-plan/', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { base, env } = setup()
    const outside = join(base, 'elsewhere', 'BCIN-1-formal')
    mkdirSync(outside, { recursive: true })
    const r = run([outside], env)
    expect(r.status).toBe(2)
    expect(JSON.parse(r.stderr.trim()).error).toMatch(/output\/qa-test-plan/)
  })

  it('a missing folder or no argument', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { base, env } = setup()
    expect(run([join(base, 'output', 'qa-test-plan', 'nope')], env).status).toBe(2)
    const none = run([], env)
    expect(none.status).toBe(2)
    expect(JSON.parse(none.stderr.trim()).error).toMatch(/usage/i)
  })

  it('a bad --round, or a --backfill flag (there is none)', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const { featureDir, env } = setup()
    expect(run([featureDir, '--round', 'zero'], env).status).toBe(2)
    expect(run([featureDir, '--backfill'], env).status).toBe(2)
  })
})
