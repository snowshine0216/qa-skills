import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runPilot } from '../../lib/pilot/cli.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'
import { PILOT_JQL } from '../../lib/pilot/sample.mjs'
import { readTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const PILOT_DIR = '/main/output/defect-verify/_pilot/20261125T0310Z-claude'
const KEYS = ['BCFR-7', 'BCDA-12', 'BCVE-3', 'BCED-8', 'BCDA-2', 'BCFR-1', 'BCVE-11']
const issue = (key) => ({ key, fields: { summary: `${key} s`, status: { name: 'Ready For Validation' }, priority: { name: 'High' }, updated: '2026-11-20T00:00:00.000+0000', labels: [] } })

const fakeDeps = (over = {}) => {
  const files = {}
  const log = { queries: [], dirs: [], files, stamps: [] }
  return {
    log,
    writeStamp: (req) => { log.stamps.push(req); return { code: 0 } },
    env: { CLAUDE_CODE_SESSION_ID: 's' },
    now: () => new Date('2026-11-25T03:10:30Z'),
    random: () => 0.5,
    mainRoot: () => '/main',
    listIssues: async (where) => { log.queries.push(where); return KEYS.map(issue) },
    listDir: () => [],
    isDir: () => true,
    makeDir: (p) => { log.dirs.push(p) },
    writeJson: (p, v) => { files[p] = v },
    readJson: (p) => { if (!(p in files)) throw new Error(`ENOENT ${p}`); return files[p] },
    ...over,
  }
}

const sampled = async (d, args = ['--seed', '9']) => {
  const res = await runPilot(['sample', ...args], d)
  return { res, sample: d.log.files[`${PILOT_DIR}/sample.json`] }
}

describe('pilot sample', () => {
  it('queries the filter JQL without ORDER BY, writes sample.json and prints PILOT_DIR', async () => {
    const d = fakeDeps()
    const { res, sample } = await sampled(d)
    expect(res.code).toBe(0)
    expect(d.log.queries).toEqual([PILOT_JQL.replace(/ ORDER BY.*$/, '')])
    expect(d.log.dirs).toEqual([PILOT_DIR])
    expect(res.stdout).toMatch(new RegExp(`^PILOT_DIR=${PILOT_DIR}\n`))
    expect(sample).toMatchObject({ filterId: '30581', jql: PILOT_JQL, seed: 9, count: 5, populationSize: 7, queriedAt: '2026-11-25T03:10:30.000Z' })
    expect(sample.population).toEqual([...KEYS].sort())
    expect(sample.sample).toHaveLength(5)
    expect(sample.sample[0]).toMatchObject({ key: expect.any(String), summary: expect.any(String), priority: 'High' })
    for (const s of sample.sample) expect(res.stdout).toContain(s.key)
  })
  it('the same seed gives the same sample; no seed draws one and records it', async () => {
    const a = (await sampled(fakeDeps())).sample.sample.map((s) => s.key)
    const b = (await sampled(fakeDeps())).sample.sample.map((s) => s.key)
    expect(a).toEqual(b)
    const { sample, res } = await sampled(fakeDeps(), [])
    expect(sample.seed).toBe(2147483648)
    expect(res.stdout).toContain('seed 2147483648')
  })
  it('--count changes the size; --json prints sample.json', async () => {
    const d = fakeDeps()
    const res = await runPilot(['sample', '--count', '2', '--seed', '1', '--json'], d)
    expect(JSON.parse(res.stdout.split('\n').slice(1).join('\n')).sample).toHaveLength(2)
  })
  it('takes the next free folder name in the same minute', async () => {
    const d = fakeDeps({ listDir: () => ['20261125T0310Z-claude'] })
    const res = await runPilot(['sample', '--seed', '1'], d)
    expect(res.stdout).toContain(`PILOT_DIR=${PILOT_DIR}-2\n`)
  })
  it('exits 1 on bad flags without touching Jira or disk', async () => {
    for (const args of [['--count', '0'], ['--count', 'x'], ['--seed', '-1'], ['--bogus']]) {
      const d = fakeDeps()
      expect((await runPilot(['sample', ...args], d)).code).toBe(1)
      expect(d.log.queries).toEqual([])
      expect(d.log.dirs).toEqual([])
    }
  })
  it('exits 3 when Jira fails and creates no folder', async () => {
    const d = fakeDeps({ listIssues: async () => { throw new Error('401') } })
    const res = await runPilot(['sample'], d)
    expect(res).toMatchObject({ code: 3, stderr: 'pilot sample failed: Jira error: 401\n' })
    expect(d.log.dirs).toEqual([])
  })
  it('reports an empty queue and creates no folder', async () => {
    const d = fakeDeps({ listIssues: async () => [] })
    const res = await runPilot(['sample'], d)
    expect(res.code).toBe(0)
    expect(res.stdout).toMatch(/no rtt defects/i)
    expect(d.log.dirs).toEqual([])
  })
})

const assess = (keys) => keys.map((key, i) => (i === 0
  ? { key, testable: true, category: null, reason: 'fix in env, clear repro', evidence: ['inclusion: VERIFY'] }
  : { key, testable: false, category: 'missing-repro', reason: 'no steps', evidence: ['description empty'] }))

describe('pilot check', () => {
  it('validates assessments.json, writes summary.json and prints the tally', async () => {
    const d = fakeDeps()
    const { sample } = await sampled(d)
    const keys = sample.sample.map((s) => s.key)
    d.log.files[`${PILOT_DIR}/assessments.json`] = assess(keys)
    const res = await runPilot(['check', PILOT_DIR], d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('1/5 testable')
    expect(res.stdout).toContain('missing-repro: 4')
    expect(d.log.files[`${PILOT_DIR}/summary.json`]).toMatchObject({ sampled: 5, testable: 1, notTestable: 4, seed: 9, populationSize: 7 })
  })
  it('exits 1 and lists every problem when assessments are incomplete', async () => {
    const d = fakeDeps()
    const { sample } = await sampled(d)
    d.log.files[`${PILOT_DIR}/assessments.json`] = assess(sample.sample.map((s) => s.key)).slice(1)
    const res = await runPilot(['check', PILOT_DIR], d)
    expect(res.code).toBe(1)
    expect(res.stderr).toContain(`${sample.sample[0].key}: not assessed`)
    expect(`${PILOT_DIR}/summary.json` in d.log.files).toBe(false)
  })
  it('exits 1 for a missing assessments.json, a non-pilot dir or no dir', async () => {
    const d = fakeDeps()
    await sampled(d)
    expect((await runPilot(['check', PILOT_DIR], d)).stderr).toMatch(/assessments\.json/)
    expect((await runPilot(['check', '/main/output/defect-verify/BCVE-1/20261125T0310Z-claude'], d)).code).toBe(1)
    expect((await runPilot(['check'], d)).code).toBe(1)
  })
})

describe('runVerify pilot', () => {
  it('routes pilot and rejects an unknown sub-verb', async () => {
    expect((await runVerify(['pilot', 'sample', '--seed', '1'], fakeDeps())).code).toBe(0)
    expect((await runVerify(['pilot', 'lunch'], fakeDeps())).code).toBe(1)
  })
})

describe('run.sh pilot (subprocess)', () => {
  it('check validates a real folder end to end and writes summary.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-pilot-'))
    const dir = join(root, 'output', 'defect-verify', '_pilot', '20261125T0310Z-claude')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'sample.json'), JSON.stringify({ seed: 1, populationSize: 2, sample: [{ key: 'A-1' }, { key: 'B-2' }] }))
    writeFileSync(join(dir, 'assessments.json'), JSON.stringify(assess(['A-1', 'B-2'])))
    const res = spawnSync('bash', ['scripts/run.sh', 'pilot', 'check', dir], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'projects') } })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('1/2 testable')
    expect(existsSync(join(dir, 'summary.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')).notTestable).toBe(1)
  })
})

describe('pilot session stamps (SPEC-verify-metrics V3)', () => {
  it('sample stamps the start in the new pilot folder; a failed stamp is a warning, never fatal', async () => {
    const d = fakeDeps()
    await sampled(d)
    expect(d.log.stamps).toEqual([{ runDir: PILOT_DIR, phase: 'start' }])
    const bad = fakeDeps({ writeStamp: () => ({ code: 2, stderr: 'session id missing' }) })
    const res = (await sampled(bad)).res
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/start stamp not written: session id missing/)
  })
  it('check stamps the end after summary.json, before the metrics; a throwing stamp is a warning', async () => {
    const order = []
    const d = fakeDeps({ writeStamp: (req) => { order.push(`stamp:${req.phase}`); return { code: 0 } } })
    const { sample } = await sampled(d)
    d.log.files[`${PILOT_DIR}/assessments.json`] = assess(sample.sample.map((s) => s.key))
    const metrics = { loadSession: () => { order.push('metrics'); return { sessionId: null, main: { measured: false, reason: 'x' }, subagents: [] } }, isFile: () => false, readText: () => '', skillMdPath: 'S', writeTaskMetrics: () => ({}), now: () => new Date() }
    order.length = 0
    expect((await runPilot(['check', PILOT_DIR], { ...d, metrics })).code).toBe(0)
    expect(order).toEqual(['stamp:end', 'metrics'])
    const thrower = fakeDeps({ writeStamp: () => { throw new Error('boom') } })
    const s2 = (await sampled(thrower)).sample
    thrower.log.files[`${PILOT_DIR}/assessments.json`] = assess(s2.sample.map((s) => s.key))
    const res = await runPilot(['check', PILOT_DIR], thrower)
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/end stamp not written: boom/)
  })
})

describe('pilot check writes task-metrics records', () => {
  const T = (s) => `2026-11-25T${s}.000Z`
  const entry = (s, input) => ({ ts: T(s), model: 'claude-opus-5-5', input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
  const realPilot = (session) => {
    const dir = join(mkdtempSync(join(tmpdir(), 'dv-pilotc-')), 'output', 'defect-verify', '_pilot', '20261125T1000Z-claude')
    mkdirSync(dir, { recursive: true })
    const files = {
      [join(dir, 'sample.json')]: { seed: 1, populationSize: 2, sample: [{ key: 'A-1' }, { key: 'B-2' }] },
      [join(dir, 'assessments.json')]: assess(['A-1', 'B-2']),
    }
    Object.entries(files).forEach(([p, v]) => writeFileSync(p, JSON.stringify(v)))
    const metrics = { loadSession: () => session, isFile: (p) => existsSync(p) && statSync(p).isFile(), readText: () => '---\nversion: 3.2.0\n---\n', skillMdPath: 'S', writeTaskMetrics, now: () => new Date(T('10:41:00')) }
    const d = fakeDeps({ readJson: (p) => JSON.parse(readFileSync(p, 'utf8')), writeJson: (p, v) => writeFileSync(p, JSON.stringify(v)), metrics })
    return { dir, d }
  }
  it('a measured session: 2 defect_assessment records + 1 verify_batch record, all valid', async () => {
    const { dir, d } = realPilot({ runtime: 'claude', sessionId: 's', startedAt: T('10:00:00'), endedAt: T('10:40:00'),
      main: { measured: true, usage: [entry('10:01:00', 100)] }, subagents: [{ names: ['A-1'], usage: [entry('10:02:00', 200)] }] })
    const res = await runPilot(['check', dir], d)
    expect(res).toMatchObject({ code: 0, stderr: '' })
    const read = readTaskMetrics(dir)
    expect(read.map((x) => x.errors)).toEqual([[], [], []])
    expect(read.map((x) => x.record.task_type).sort()).toEqual(['defect_assessment', 'defect_assessment', 'verify_batch'])
  })
  it('an unmeasured session still writes every record, unavailable', async () => {
    const { dir, d } = realPilot({ runtime: 'codex', sessionId: 't', main: { measured: false, reason: 'codex' }, subagents: [] })
    expect((await runPilot(['check', dir], d)).code).toBe(0)
    const read = readTaskMetrics(dir)
    expect(read).toHaveLength(3)
    expect(read.every((x) => x.record.llm_cost_source === 'unavailable' && x.errors.length === 0)).toBe(true)
  })
})

describe('verify.mjs pilot check (subprocess, real transcript reading)', () => {
  const SESSION = '11111111-2222-3333-4444-555555555555'
  const T = (s) => `2026-11-25T${s}.000Z`
  const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
  const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } })
  it('writes one record per sampled key and the batch record from the session transcripts', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-pilot-e2e-'))
    const projects = join(root, 'projects')
    const subs = join(projects, 'proj', SESSION, 'subagents')
    mkdirSync(subs, { recursive: true })
    writeFileSync(join(projects, 'proj', `${SESSION}.jsonl`), [user('pilot'), assistant(1, '10:01:00', 1000)].join('\n') + '\n')
    writeFileSync(join(subs, 'agent-a.jsonl'), [user('Assess A-1 read-only'), assistant(2, '10:02:00', 2000)].join('\n') + '\n')
    writeFileSync(join(subs, 'agent-b.jsonl'), [user('Assess B-2 read-only'), assistant(3, '10:03:00', 3000)].join('\n') + '\n')
    writeFileSync(join(subs, 'agent-c.jsonl'), [user('look around'), assistant(4, '10:04:00', 4000)].join('\n') + '\n')
    const dir = join(root, 'output', 'defect-verify', '_pilot', '20261125T1000Z-claude')
    mkdirSync(join(dir, 'receipts'), { recursive: true })
    writeFileSync(join(dir, 'receipts', `session-claude-${SESSION}.json`), JSON.stringify({ schema: 1, skill: 'defect-verify', runtime: 'claude', sessionId: SESSION, startedAt: T('10:00:00'), endedAt: null }))
    writeFileSync(join(dir, 'sample.json'), JSON.stringify({ seed: 1, populationSize: 2, sample: [{ key: 'A-1' }, { key: 'B-2' }] }))
    writeFileSync(join(dir, 'assessments.json'), JSON.stringify(assess(['A-1', 'B-2'])))
    const env = { PATH: process.env.PATH, HOME: root, CLAUDE_PROJECTS_DIR: projects, QA_SKILLS_MAIN_ROOT: root, CLAUDE_CODE_SESSION_ID: SESSION }
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'pilot', 'check', dir], { cwd: SKILL_ROOT, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.stderr).toBe('')
    expect(r.status).toBe(0)
    const records = readTaskMetrics(dir)
    expect(records.map((x) => x.errors)).toEqual([[], [], []])
    const byId = Object.fromEntries(records.map((x) => [x.record.task_id, x.record]))
    expect(byId['defect_assessment:A-1'].llm_cost_source).toBe('transcript')
    const sum = Object.values(byId).reduce((s, rec) => s + rec.llm_cost_usd, 0)
    const all = byId['defect_assessment:A-1'].llm_cost_usd * 5
    expect(sum).toBeCloseTo(all, 12)
    expect(byId[`verify_batch:${SESSION}`].context).toMatchObject({ batch_runs: 'A-1;B-2', batch_size: 2 })
  })
})
