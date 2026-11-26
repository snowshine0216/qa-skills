// SPEC-outcomes integration test: two consecutive materialized runs over the pipeline fixtures.
// Run 1 (2026-11-18) calls TC85654 (Menubar #1031) POSSIBLE PROD. Run 2 (2026-11-19) sees Menubar
// green (#1040, the spec ran and passed) with only the spec changed (git log non-empty, same
// Library build) → exactly one test-changed-only clearance that settles the run-1 call. A rerun
// or a resumed run adds no second event, and the run-1 folder's files are byte-for-byte unchanged.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { fakeGit } from '../../lib/selftest/fixtureIo.mjs'
import { VIEW, fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../adapters/wdio-jenkins/parse/fixtures')
const RUN_1 = 'reporteditor:2026-11-18'
const CALL = `${RUN_1}:wdio-jenkins:Menubar:TC85654`
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'
const FAIL_SHA = '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e'
const PASS_SHA = '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e'

let root
let logCalls
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-clearance-'))); logCalls = [] })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const events = () => (existsSync(outcomesPath(root)) ? readFileSync(outcomesPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const clearances = () => events().filter((e) => e.event === 'clearance')

// Every file under dir → sha256 of its bytes (the run-1 folder fingerprint). metrics/ is left out: a clearance is a
// settling event, so it rewrites the earlier call's evaluation there (SPEC D4); every other file stays untouched.
const hashTree = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).sort()
  .filter((p) => !p.startsWith('metrics'))
  .filter((p) => statSync(join(dir, p)).isFile())
  .map((p) => [p, createHash('sha256').update(readFileSync(join(dir, p))).digest('hex')]))

// Run 2's Jenkins: Menubar is green at #1040; every other job as in run 1.
const greenMenubarJenkins = (round = 2) => {
  const menubar = { name: 'Menubar', url: 'http://jenkins.test:8080/job/Menubar/', color: 'blue', buildable: true, inQueue: false,
    lastBuild: { number: 1040, url: 'http://jenkins.test:8080/job/Menubar/1040/', result: 'SUCCESS', timestamp: Date.parse('2026-11-18T22:50:00Z'), building: false, causes: [] },
    lastCompletedBuild: { number: 1040, url: 'http://jenkins.test:8080/job/Menubar/1040/', result: 'SUCCESS', timestamp: Date.parse('2026-11-18T22:50:00Z') } }
  const base = fakeJenkins({ round, view: { ...VIEW, jobs: VIEW.jobs.map((j) => (j.name === 'Menubar' ? menubar : j)) } })
  return {
    ...base,
    console: async (name, n) => (name === 'Menubar' && n === 1040 ? readFileSync(join(FIXTURES, 'menubar-1040.green.txt'), 'utf8') : base.console(name, n)),
  }
}

// Read-only git: the spec changed between the failing and the passing commit.
const specChangedGit = () => ({
  ...fakeGit(),
  logPaths: async (from, to, paths) => { logCalls.push({ from, to, paths }); return paths.includes(SPEC) ? [SPEC] : [] },
})

const run1Deps = () => ({ ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
const run2Deps = (extra = {}) => ({
  ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), now: () => new Date('2026-11-19T05:00:00Z'),
  makeJenkinsIo: () => greenMenubarJenkins(), makeGitIo: () => specChangedGit(), packPath: join(root, 'pack.json'), ...extra,
})

const runOne = async () => {
  const out = await runCommand(['--profile', 'reporteditor'], run1Deps())
  expect(out.state).toBe('handed-off')
  const summary = readJson(join(runDirOf(root), 'review-summary.json'))
  expect(summary.cases.find((c) => c.caseId === CALL).class).toBe('POSSIBLE PROD')
  return hashTree(runDirOf(root))
}

const RUN_2_DIR = () => join(root, 'output/automation-review/reporteditor/2026-11-19')

describe('two consecutive runs: a pass with only the spec changed clears the earlier POSSIBLE PROD call', () => {
  it('run 2 writes exactly one test-changed-only clearance settling the run-1 call; run 1 is untouched', async () => {
    const before = await runOne()
    expect(clearances()).toEqual([])

    const out = await runCommand(['--profile', 'reporteditor'], run2Deps())
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', runId: 'reporteditor:2026-11-19' })

    expect(clearances()).toEqual([{
      apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Menubar:TC85654', settles: CALL, event: 'clearance',
      value: {
        call: CALL, callClass: 'POSSIBLE PROD', failRun: RUN_1, passRun: 'reporteditor:2026-11-19',
        failBuild: { job: 'Menubar', number: 1031 }, passBuild: { job: 'Menubar', number: 1040 },
        failCommit: FAIL_SHA, passCommit: PASS_SHA, specChanged: [SPEC],
        productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' }, attribution: 'test-changed-only',
      },
      observedAt: '2026-11-19T05:00:00Z', source: { kind: 'review-run', ref: 'reporteditor:2026-11-19' },
    }])
    expect(logCalls).toEqual([expect.objectContaining({ from: FAIL_SHA, to: PASS_SHA, paths: expect.arrayContaining([SPEC]) })])

    const run2 = readJson(join(RUN_2_DIR(), 'run.json'))
    expect(run2.clearance).toMatchObject({ passesSeen: 1, eventsWritten: 1, eventsThisRun: 1, grokUnavailable: true, notes: ['GROK_OPEN_CALLS_UNAVAILABLE'], byAttribution: { 'test-changed-only': 1 } })
    expect(run2.clearance.openCalls).toBeGreaterThanOrEqual(1)
    expect(readJson(join(RUN_2_DIR(), 'gathered.json')).clearance.consoles).toEqual([expect.objectContaining({ job: 'Menubar', build: 1040, path: 'evidence/_consoles/Menubar_1040.txt' })])

    // The rule engine's history is fed by outcomes.jsonl: run 2's still-failing TCs list their open run-1 calls.
    const history = readJson(join(RUN_2_DIR(), 'history.json'))
    const open = Object.entries(history.cases).filter(([, e]) => e.openCalls.length > 0)
    expect(open.length).toBeGreaterThan(0)
    expect(open.every(([key, e]) => e.openCalls.every((id) => id === `${RUN_1}:${key}`))).toBe(true)

    expect(hashTree(runDirOf(root))).toEqual(before)
  })

  it('a rerun the same day adds no second event (the call is settled, and one event per call ever)', async () => {
    await runOne()
    await runCommand(['--profile', 'reporteditor'], run2Deps())
    const rerun = await runCommand(['--profile', 'reporteditor'], run2Deps({ makeJenkinsIo: () => greenMenubarJenkins(3) })) // a newer round, the same day
    expect(rerun).toMatchObject({ exitCode: 0, runId: 'reporteditor:2026-11-19-2' })
    expect(clearances()).toHaveLength(1)
    expect(readJson(join(root, 'output/automation-review/reporteditor/2026-11-19-2/run.json')).clearance).toMatchObject({ eventsWritten: 0, eventsThisRun: 0 })
  })

  it('run 2 crashed after the clearance was appended, then resumed: still exactly one event', async () => {
    const before = await runOne()
    let crashed = false
    const crashAfterRules = (run) => {
      if (crashed || run.state !== 'decided-by-rules') return
      crashed = true
      throw new Error('simulated crash')
    }
    await expect(runCommand(['--profile', 'reporteditor'], run2Deps({ afterStateSaved: crashAfterRules }))).rejects.toThrow('simulated crash')
    expect(clearances()).toHaveLength(1)
    const resumed = await resumeCommand(['--run', RUN_2_DIR()], run2Deps())
    expect(resumed).toMatchObject({ exitCode: 0, state: 'awaiting-judgment' })
    expect(clearances()).toHaveLength(1)
    expect(hashTree(runDirOf(root))).toEqual(before)
  })

  it('run 2 crashed at extracted (before the clearance), then resumed: the clearance is written once from the saved gather', async () => {
    await runOne()
    let crashed = false
    const crashAtExtracted = (run) => {
      if (crashed || run.state !== 'extracted') return
      crashed = true
      throw new Error('simulated crash')
    }
    await expect(runCommand(['--profile', 'reporteditor'], run2Deps({ afterStateSaved: crashAtExtracted }))).rejects.toThrow('simulated crash')
    expect(clearances()).toHaveLength(0)
    const resumed = await resumeCommand(['--run', RUN_2_DIR()], run2Deps())
    expect(resumed.exitCode).toBe(0)
    expect(clearances()).toHaveLength(1)
    expect(clearances()[0].value.attribution).toBe('test-changed-only')
  })

  it('an invalid outcomes.jsonl stops run before any run I/O (exit 1)', async () => {
    const path = outcomesPath(root)
    await runOne()
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, 'not json\n')
    const out = await runCommand(['--profile', 'reporteditor'], run2Deps())
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES', path })
    expect(existsSync(RUN_2_DIR())).toBe(false)
    expect(relative(root, path)).toBe('output/automation-review/registry/outcomes.jsonl')
  })
})
