import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runPilot } from '../../lib/pilot/cli.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'
import { PILOT_JQL } from '../../lib/pilot/sample.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const PILOT_DIR = '/main/output/defect-verify/_pilot/20261125T0310Z-claude'
const KEYS = ['BCFR-7', 'BCDA-12', 'BCVE-3', 'BCED-8', 'BCDA-2', 'BCFR-1', 'BCVE-11']
const issue = (key) => ({ key, fields: { summary: `${key} s`, status: { name: 'Ready For Validation' }, priority: { name: 'High' }, updated: '2026-11-20T00:00:00.000+0000', labels: [] } })

const fakeDeps = (over = {}) => {
  const files = {}
  const log = { queries: [], dirs: [], files }
  return {
    log,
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
    const res = spawnSync('bash', ['scripts/run.sh', 'pilot', 'check', dir], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: root } })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('1/2 testable')
    expect(existsSync(join(dir, 'summary.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')).notTestable).toBe(1)
  })
})
