// `run.sh --self-test`: a fully materialized pipeline on committed fixtures with a fake Jenkins,
// in a temp data root; one JSON line { ok, checks }, exit 0 / 1.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { SELF_TEST_CHECKS, selfTestChecks } from '../../lib/cli/selfTest.mjs'

const RUN_SH = join(dirname(fileURLToPath(import.meta.url)), '../../run.sh')

const triageFile = (kind, source) => ({ path: `m/${kind}.json`, errors: [], record: { task_type: 'failure_triage', task_id: kind, llm_cost_source: source, attempts: [{ kind }] } })

const goodFacts = () => ({
  body: { exitCode: 0, state: 'handed-off', materialized: { requests: 3, synth: 1 }, publish: { action: 'canonical', path: '/t/root/output/automation-review/reporteditor/run/report.html' } },
  root: '/t/root',
  summaryErrors: [],
  undecided: 0,
  reportSha: 'a'.repeat(64),
  summarySha: 'a'.repeat(64),
  phases: { gather: ['open', 'close'], extract: ['open', 'close'], rules: ['open', 'close'], judge: ['open', 'close'], synth: ['open', 'close'], render: ['open', 'close'], handoff: ['open', 'close'] },
  queue: true,
  round: { roundId: 'reporteditor@11.6.1200.0167', platformVersion: '11.6.1200.0167', reviewed: [{ job: 'A', build: 1 }] },
  caseJobs: ['A'],
  stamps: [{ startedAt: '2026-11-18T05:00:00Z', endedAt: '2026-11-18T05:00:09Z' }],
  summarySecrets: 0,
  caseCount: 2,
  metrics: [triageFile('rule', 'reported'), triageFile('judge', 'unavailable'), { path: 'm/run.json', errors: [], record: { task_type: 'review_run', attempts: [{ kind: 'review' }] } }],
})

describe('selfTestChecks (pure)', () => {
  it('every check passes on a good run, in the documented order', () => {
    const checks = selfTestChecks(goodFacts())
    expect(checks.map((c) => c.name)).toEqual(SELF_TEST_CHECKS)
    expect(checks.every((c) => c.ok)).toBe(true)
  })

  it('names the checks: handed-off first, the handoff queue before no-secrets (T15)', () => {
    expect(SELF_TEST_CHECKS).toEqual(['handed-off', 'materialized', 'summary-valid', 'all-decided', 'report-sha', 'trace', 'stamps', 'canonical-report', 'handoff-queue', 'no-secrets', 'round', 'metrics'])
  })

  it('the metrics check (SPEC D4): a valid triage record per case, one review_run, rule or judge attempts, judged cost unavailable', () => {
    const run = (over) => selfTestChecks({ ...goodFacts(), ...over }).find((c) => c.name === 'metrics')
    expect(run({}).ok).toBe(true)
    expect(run({ metrics: [] }).detail).toMatch(/0 triage records for 2 cases/)
    expect(run({ metrics: [{ ...triageFile('judge', 'unavailable'), errors: ['bad'] }, triageFile('rule', 'reported'), goodFacts().metrics[2]] }).ok).toBe(false)
    expect(run({ metrics: [triageFile('hand', 'unavailable'), triageFile('rule', 'reported'), goodFacts().metrics[2]] }).detail).toMatch(/attempt kind hand/)
    expect(run({ metrics: [triageFile('judge', 'transcript'), triageFile('rule', 'reported'), goodFacts().metrics[2]] }).detail).toMatch(/cost source transcript/)
  })

  it('the round check (SPEC D2): the fixture version in run.json round, a reviewed list, and the multijob is not a case', () => {
    const round = (facts) => selfTestChecks(facts).find((c) => c.name === 'round')
    expect(round(goodFacts()).ok).toBe(true)
    expect(round({ ...goodFacts(), round: null }).ok).toBe(false)
    expect(round({ ...goodFacts(), round: { ...goodFacts().round, platformVersion: '1.0' } }).detail).toContain('platformVersion')
    expect(round({ ...goodFacts(), round: { ...goodFacts().round, reviewed: [] } }).ok).toBe(false)
    expect(round({ ...goodFacts(), caseJobs: ['A', 'ReportEditor_MultiJob_Perbuild'] }).detail).toContain('multijob')
  })

  it('names what failed: not handed off, invalid summary, a phase without close, no end stamp, a report outside the temp root, no queue', () => {
    const facts = {
      ...goodFacts(),
      body: { exitCode: 1, state: 'awaiting-judgment', publish: { action: 'canonical', path: '/Users/u/Work/x.html' } },
      summaryErrors: ['counts: bad'],
      phases: { ...goodFacts().phases, render: ['open'] },
      stamps: [{ startedAt: '2026-11-18T05:00:00Z', endedAt: null }],
      queue: false,
    }
    const failed = selfTestChecks(facts).filter((c) => !c.ok).map((c) => c.name)
    expect(failed).toEqual(expect.arrayContaining(['handed-off', 'summary-valid', 'trace', 'stamps', 'canonical-report', 'handoff-queue']))
    expect(selfTestChecks(facts).find((c) => c.name === 'summary-valid').detail).toContain('counts: bad')
  })
})

describe('run.sh --self-test (subprocess)', () => {
  it('reaches handed-off with a valid summary, prints one JSON line ok:true, exits 0, and leaves the real data root and home alone', () => {
    const sentinel = mkdtempSync(join(tmpdir(), 'ar-selftest-root-'))
    const home = mkdtempSync(join(tmpdir(), 'ar-selftest-home-'))
    const out = spawnSync('bash', [RUN_SH, '--self-test'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: sentinel, HOME: home, AUTOMATION_REVIEW_PUBLISH_DIR: join(sentinel, 'publish'), TEST_SPAWN_OUTPUT_MODE: '' },
    })
    const lines = out.stdout.trim().split('\n')
    expect(lines, out.stderr).toHaveLength(1)
    const body = JSON.parse(lines[0])
    expect(body).toMatchObject({ apiVersion: 'automation-review/v1', command: 'self-test', exitCode: 0, ok: true })
    expect(body.checks.map((c) => c.name)).toEqual(SELF_TEST_CHECKS)
    expect(body.checks.filter((c) => !c.ok)).toEqual([])
    expect(out.status).toBe(0)
    expect(readdirSync(sentinel)).toEqual([])
    expect(readdirSync(home)).toEqual([])
    expect(body.dataRoot.startsWith(sentinel)).toBe(false)
    expect(existsSync(body.dataRoot)).toBe(false)
    rmSync(sentinel, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  })
})
