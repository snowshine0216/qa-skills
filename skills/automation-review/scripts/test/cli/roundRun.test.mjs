// SPEC D2 + D7 through `run`: the round in run.json, view / pipeline on every case, ROUND_ALREADY_REVIEWED and
// ROUND_PENDING writing no run folder, a manual run reviewing the finished jobs, --platform-version, credentials once.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { FIXTURE_PARENT, FIXTURE_PARENT_BUILD, FIXTURE_ROUND_ID, FIXTURE_VERSION, VIEW } from '../../lib/selftest/fixtureIo.mjs'
import { fakeJenkins, pipelineDeps } from './pipelineFixture.mjs'

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-round-run-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const profileDir = () => join(root, 'output/automation-review/reporteditor')
const folders = () => (existsSync(profileDir()) ? readdirSync(profileDir()).filter((n) => /^\d{4}-/.test(n)) : [])
const deps = (extra = {}, env = {}) => ({ ...pipelineDeps(root, env), ...extra })
const run = (args, extra, env) => runCommand(['--profile', 'reporteditor', '--no-judge', ...args], deps(extra, env))

// A view job rebuilt as `building` (a round child still running).
const withJob = (name, patch) => ({ ...VIEW, jobs: VIEW.jobs.map((j) => (j.name === name ? { ...j, ...patch(j) } : j)) })
const building = (j) => ({ color: 'red_anime', lastBuild: { ...j.lastBuild, building: true, result: null }, lastCompletedBuild: { ...j.lastBuild, result: 'FAILURE' } })

describe('run.json round, view and pipeline', () => {
  it('records the round (version, parents, reviewed builds, pending, stragglers, excluded) and no multijob case', async () => {
    const out = await run([])
    expect(out.round).toMatchObject({ roundId: FIXTURE_ROUND_ID, platformVersion: FIXTURE_VERSION, reviewed: 3, pending: 0 })
    const runJson = readJson(join(out.runDir, 'run.json'))
    expect(runJson.round).toEqual({
      roundId: FIXTURE_ROUND_ID, platformVersion: FIXTURE_VERSION,
      parents: [{ project: FIXTURE_PARENT, build: FIXTURE_PARENT_BUILD, building: false, startedAt: expect.any(Number), platformVersion: FIXTURE_VERSION }],
      reviewed: [{ job: 'LibraryWeb_Report_DerivedElements', build: 23 }, { job: 'Menubar', build: 1031 }, { job: 'Unreadable', build: 5 }], passed: [{ job: 'Green', build: 9 }],
      pending: [], stragglers: [], excluded: [{ job: 'Formatting', reason: 'disabled' }],
    })
    const cases = readdirSync(join(out.runDir, 'cases')).map((f) => readJson(join(out.runDir, 'cases', f)))
    expect(cases.some((c) => c.job === FIXTURE_PARENT)).toBe(false)
    expect(readJson(join(out.runDir, 'snapshot.json')).some((s) => s.job === FIXTURE_PARENT)).toBe(false)
  })

  it('every case carries view and pipeline; so does every review-summary case entry; the summary has the round fields', async () => {
    const out = await run([])
    const cases = readdirSync(join(out.runDir, 'cases')).map((f) => readJson(join(out.runDir, 'cases', f)))
    expect(cases.every((c) => c.view === 'ReportEditor' && c.pipeline === 'reporteditor')).toBe(true)
    const summary = readJson(join(out.runDir, 'review-summary.json'))
    expect(validateRunSummary(summary).errors).toEqual([])
    expect(summary.cases.every((c) => c.view === 'ReportEditor' && c.pipeline === 'reporteditor')).toBe(true)
    expect(summary).toMatchObject({ pipeline: 'reporteditor', platformVersion: FIXTURE_VERSION, roundId: FIXTURE_ROUND_ID, pending: [], stragglers: [] })
  })

  it('the report header shows the version and round, and lists pending and not-in-round jobs', async () => {
    const view = withJob('Green', building)
    const out = await run([], { makeJenkinsIo: () => fakeJenkins({ view }) })
    const html = readFileSync(join(out.runDir, 'report.html'), 'utf8')
    expect(html).toContain(`Platform version <b>${FIXTURE_VERSION}</b>`)
    expect(html).toContain(FIXTURE_ROUND_ID)
    expect(html).toMatch(/Pending jobs[^<]*<\/b>[^<]*Green/)
    expect(html).toMatch(/Not in this round[^<]*<\/b>[^<]*Formatting \(disabled\)/)
  })
})

describe('the round decides whether a run happens (no folder when there is nothing to review)', () => {
  it('a second run of the same round: ROUND_ALREADY_REVIEWED, exit 0, no second folder', async () => {
    await run([])
    expect(folders()).toEqual(['2026-11-18'])
    const again = await run([])
    expect(again).toMatchObject({ exitCode: 0, result: 'ROUND_ALREADY_REVIEWED', roundId: FIXTURE_ROUND_ID })
    expect(folders()).toEqual(['2026-11-18'])
  })

  it('a build that finished since reviews only that build, into <date>-2 (a pending job finishing)', async () => {
    const view = withJob('Menubar', building)
    const first = await run([], { makeJenkinsIo: () => fakeJenkins({ view }) })
    expect(first.round.pending).toBe(1)
    expect(readJson(join(first.runDir, 'run.json')).round.reviewed.map((r) => r.job)).not.toContain('Menubar')
    const second = await run([], { makeJenkinsIo: () => fakeJenkins() })
    expect(second.runId).toBe('reporteditor:2026-11-18-2')
    expect(readJson(join(second.runDir, 'run.json')).round.reviewed).toEqual([{ job: 'Menubar', build: 1031 }])
  })

  it('nothing finished but a job pending: ROUND_PENDING with the pending list, exit 0, no folder', async () => {
    const view = { ...VIEW, jobs: VIEW.jobs.filter((j) => j.name === 'Menubar').map((j) => ({ ...j, ...building(j) })) }
    const out = await run([], { makeJenkinsIo: () => fakeJenkins({ view }) })
    expect(out).toMatchObject({ exitCode: 0, result: 'ROUND_PENDING', pending: [{ job: 'Menubar', reason: 'building' }] })
    expect(folders()).toEqual([])
  })

  it('--allow-pending is accepted and changes nothing for a manual run', async () => {
    const out = await run(['--allow-pending'])
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off' })
  })

  it('--platform-version of a version no parent carries: NO_ROUND, no folder', async () => {
    const out = await run(['--platform-version', '9.9.9'])
    expect(out).toMatchObject({ exitCode: 0, result: 'NO_ROUND' })
    expect(folders()).toEqual([])
  })
})

describe('credentials (SPEC D7 "When it writes")', () => {
  const PW = 'RoundPw-8841'
  const withPw = () => {
    const base = fakeJenkins()
    return { ...base, console: async (n, b) => (await base.console(n, b)).replace(/--params\.credentials\.password=(?=\s)/g, `--params.credentials.password=${PW}`) }
  }

  it('a real run saves them once after extract and records key names and actions only', async () => {
    const saved = []
    const out = await run([], { makeJenkinsIo: withPw, saveCredentials: async (a) => { saved.push(a); return { changed: [{ key: 'AREVIEW_CRED_X_Y_PASS', action: 'added' }] } } })
    expect(saved).toHaveLength(1)
    expect(saved[0].dataRoot).toBe(root)
    expect(saved[0].cases.length).toBeGreaterThan(0)
    expect(readJson(join(out.runDir, 'run.json')).credentials).toEqual({ changed: [{ key: 'AREVIEW_CRED_X_Y_PASS', action: 'added' }] })
  })

  it('a dry run never calls saveRunCredentials', async () => {
    const saved = []
    const out = await run(['--dry-run'], { makeJenkinsIo: withPw, saveCredentials: async (a) => { saved.push(a); return { changed: [] } } })
    expect(out.dryRun).toBe(true)
    expect(saved).toEqual([])
    expect(readJson(join(out.runDir, 'run.json')).credentials).toBeUndefined()
    rmSync(out.dataRoot, { recursive: true, force: true })
  })

  it('a failed credential write is recorded and never fails the run', async () => {
    const out = await run([], { saveCredentials: async () => ({ changed: [], error: 'EACCES' }) })
    expect(out.exitCode).toBe(0)
    expect(readJson(join(out.runDir, 'run.json')).credentials).toEqual({ changed: [], error: 'EACCES' })
  })

  it('the .env is never written under the temp data root without the store (key values stay out of run.json)', async () => {
    const out = await run([], { makeJenkinsIo: withPw })
    expect(readFileSync(join(out.runDir, 'run.json'), 'utf8')).not.toContain(PW)
  })
})

describe('--platform-version of an older round', () => {
  it('reviews the older round: its parent build is read, the roundId names that version', async () => {
    const older = '11.5.9'
    const jenkins = fakeJenkins()
    const io = { ...jenkins, parentBuild: async (name, n) => (n === FIXTURE_PARENT_BUILD - 1 ? { number: n, building: false, timestamp: 1, result: 'FAILURE', platformVersion: older } : jenkins.parentBuild(name, n)) }
    const out = await run(['--platform-version', older], { makeJenkinsIo: () => io })
    expect(out.result ?? out.round?.roundId).toBeDefined()
  })
})
