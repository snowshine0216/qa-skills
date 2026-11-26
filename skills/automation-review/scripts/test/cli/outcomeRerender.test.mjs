// `outcome add` re-renders the run of the reported call in place (handed-off, awaiting-hand, re-rendered): the
// person's verdict, as new as or newer than the run's hand check, shows in the Hand check column and drives the
// action gate (PASS → no ticket). The run state, run.json and hand/ stay as they were. The publish copy is refreshed
// from the new page (#1266), checked against report.sha256 like every publish.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { outcomeCommand } from '../../lib/cli/outcome.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { loadProfile } from '../../lib/runstate/loadProfile.mjs'
import { publishRun } from '../../lib/runstate/publishPhase.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
let root
let dir
const readText = (path) => readFileSync(path, 'utf8')
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const copyPath = () => join(root, 'publish', 'areview-reporteditor-2026-11-18.html')
const deps = () => ({
  ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
  stampIo: { stamp: async () => ({ ok: true }), hasSessionStamp: () => false },
})
const rowOf = (tc) => readText(join(dir, 'report.html')).split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))
const report = (verdict, when) => outcomeCommand(['add', '--case', PROD, '--event', 'hand-verdict', '--verdict', verdict, '--when', when,
  '--note', 'expected: baseline updated after the test user privilege change'], deps())

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

// The hand agent's FAIL PRODUCT output for TC85654, with its evidence on disk (as approveAfterHand.test.mjs).
const failProduct = () => {
  const at = join(dir, 'hand', slug(PROD))
  mkdirSync(at, { recursive: true })
  for (const n of [1, 2, 3]) {
    writeFileSync(join(at, `attempt-${n}.png`), PNG)
    writeFileSync(join(at, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(at, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(at, `attempt-${n}.png`) }))
  writeFileSync(join(dir, 'hand', `${slug(PROD)}.json`), JSON.stringify({
    caseId: PROD, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-outcome-render-')))
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  expect((await handCommand(['--run', dir], deps())).state).toBe('awaiting-hand')
  failProduct()
  expect(await handResumeCli(['--run', dir], deps())).toMatchObject({ exitCode: 0, state: 're-rendered' })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('outcome add on a call of a re-rendered run', () => {
  it('re-renders the report: the person PASS replaces the agent FAIL PRODUCT and the ticket is no longer awaited', async () => {
    expect(rowOf('TC85654')).toContain('<td>2026-11-19 FAIL PRODUCT</td><td>ticket: awaiting approval</td>')
    const run = readText(join(dir, 'run.json'))
    const out = await report('PASS', '2026-11-20')
    expect(out).toMatchObject({ exitCode: 0, appended: 1, verdict: 'PASS', render: { action: 'versioned' } })
    expect(rowOf('TC85654')).toContain('<td>2026-11-20 PASS (reported by a person)</td><td>—</td>')
    expect(readText(join(dir, 'run.json'))).toBe(run)
    const summary = JSON.parse(readText(join(dir, 'review-summary.json')))
    expect(summary.cases.find((c) => c.caseId === PROD).actions.ticket.state).toBe('not-needed')
  })

  it('a throwing renderRun: exit 1 RENDER_FAILED, the outcome line kept (review 6)', async () => {
    const out = await outcomeCommand(['add', '--case', PROD, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-20'],
      { ...deps(), renderRun: () => { throw new Error('render boom') } })
    expect(out).toMatchObject({ exitCode: 1, error: 'RENDER_FAILED', errors: ['render boom'] })
    const outcomes = readText(join(root, 'output/automation-review/registry/outcomes.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l))
    expect(outcomes.filter((o) => o.source?.kind === 'person')).toEqual([expect.objectContaining({ settles: PROD, event: 'hand-verdict', value: expect.objectContaining({ verdict: 'PASS' }) })])
  })

  it('refreshes the publish copy from the new page (#1266); run.json untouched, and a later publish from it succeeds', async () => {
    const run = readText(join(dir, 'run.json'))
    const before = sha(copyPath())
    const out = await report('PASS', '2026-11-20')
    expect(out).toMatchObject({ exitCode: 0, publish: { path: copyPath(), sha256: sha(join(dir, 'report.html')), action: 'replaced' } })
    expect(sha(copyPath())).toBe(sha(join(dir, 'report.html')))
    expect(sha(out.publish.prior)).toBe(before)
    expect(readText(join(dir, 'run.json'))).toBe(run)
    const ctx = { runDir: dir, profile: (await loadProfile('reporteditor')).profile, env: deps().env, home: '/Users/u', clock: deps().now }
    expect(await publishRun(ctx, JSON.parse(run))).toMatchObject({ failed: false, publish: { action: 'unchanged', sha256: sha(join(dir, 'report.html')) } })
  })

  it('a publish that cannot be written: exit 2 PUBLISH_FAILED, the outcome and the new page kept (#1266)', async () => {
    const blocker = join(root, 'not-a-folder')
    writeFileSync(blocker, 'x')
    const env = { ...deps().env, AUTOMATION_REVIEW_PUBLISH_DIR: blocker }
    const out = await outcomeCommand(['add', '--case', PROD, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-20'], { ...deps(), env })
    expect(out).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', appended: 1, render: { action: 'versioned' }, publish: { action: 'failed' } })
    expect(rowOf('TC85654')).toContain('<td>2026-11-20 PASS (reported by a person)</td>')
  })

  it('on a call of an older same-day run: re-rendered, but the later run of the date keeps the publish copy (#1265/#1266)', async () => {
    const rerun = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-18'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(root, 'pack.json') })
    expect(rerun).toMatchObject({ state: 'handed-off', runId: `${RUN}-2` })
    const copy = sha(copyPath())
    expect(copy).toBe(sha(join(rerun.runDir, 'report.html')))
    const out = await report('PASS', '2026-11-20')
    expect(out).toMatchObject({ exitCode: 0, appended: 1, render: { action: 'versioned' }, publish: { action: 'skipped', reason: `a later run of 2026-11-18 owns the publish copy (${RUN}-2)` } })
    expect(rowOf('TC85654')).toContain('<td>2026-11-20 PASS (reported by a person)</td>')
    expect(sha(copyPath())).toBe(copy)
  })

  it('a person verdict older than the run hand check is recorded but does not change the page', async () => {
    const out = await report('PASS', '2026-11-18')
    expect(out).toMatchObject({ exitCode: 0, appended: 1 })
    expect(rowOf('TC85654')).toContain('<td>2026-11-19 FAIL PRODUCT</td><td>ticket: awaiting approval</td>')
  })
})
