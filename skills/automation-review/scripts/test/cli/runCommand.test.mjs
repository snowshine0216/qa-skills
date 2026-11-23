import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { validateCase, validateRunSummary, slug } from '../../../../../lib/qa-review/index.mjs'
import { esc } from '../../lib/render/escape.mjs'
import { loginText } from '../../lib/render/login.mjs'
import { countPlaceholders } from '../../lib/render/selfCheck.mjs'
import { pipelineDeps } from './pipelineFixture.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../adapters/wdio-jenkins/parse/fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const J = 'http://jenkins.test:8080/job'
const TS = Date.parse('2026-11-17T22:50:00Z')

const job = (name, color, last, completed) => ({
  name, url: `${J}/${name}/`, color, buildable: true,
  lastBuild: last && { number: last.n, url: `${J}/${name}/${last.n}/`, result: last.result ?? null, timestamp: TS, building: last.building === true },
  lastCompletedBuild: completed && { number: completed.n, url: `${J}/${name}/${completed.n}/`, result: completed.result, timestamp: TS },
})

const VIEW = {
  view: 'ReportEditor',
  jobs: [
    job('LibraryWeb_Report_DerivedElements', 'red', { n: 23, result: 'FAILURE' }, { n: 23, result: 'FAILURE' }),
    job('Menubar', 'red_anime', { n: 1032, building: true }, { n: 1031, result: 'FAILURE' }),
    job('Unreadable', 'yellow', { n: 5, result: 'UNSTABLE' }, { n: 5, result: 'UNSTABLE' }),
    job('Green', 'blue', { n: 9, result: 'SUCCESS' }, { n: 9, result: 'SUCCESS' }),
    job('Formatting', 'disabled', null, null),
  ],
}

const fakeJenkins = (calls) => ({
  viewSnapshot: async (view) => { calls.push(['viewSnapshot', view]); return VIEW },
  console: async (name, n) => {
    calls.push(['console', name, n])
    if (name === 'LibraryWeb_Report_DerivedElements') return fixture('derivedElements-23.console.txt')
    if (name === 'Menubar') return fixture('menubar-1031.console.txt')
    throw new Error('jenkins console Unreadable#5 failed (exit 10)')
  },
  build: async () => { throw new Error('not expected') },
})

let root
let calls
const deps = (extra = {}) => ({
  // Publish copies go under the temp root, never the real ~/Work.
  env: { QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'publish') },
  now: () => new Date('2026-11-18T05:00:00Z'),
  home: '/Users/u',
  makeJenkinsIo: () => fakeJenkins(calls),
  ...extra,
})
const RUN_DIR = () => join(root, 'output/automation-review/reporteditor/2026-11-18')
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-run-'))); calls = [] })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('run --profile reporteditor (fake io, temp data root)', () => {
  it('--no-judge runs to handed-off and writes run.json, snapshot.json, consoles and valid cases', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(out).toMatchObject({ exitCode: 0, runId: 'reporteditor:2026-11-18', state: 'handed-off', runDir: RUN_DIR(), jobs: 5, selectedJobs: 3, failedOrUnstableJobs: 2, invalidCases: 0 })

    const run = readJson(join(RUN_DIR(), 'run.json'))
    expect(run.history.map((h) => h.state)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules', 'rendered', 'handed-off'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'render', 'handoff'])
    expect(run.errors).toEqual([])
    expect(run.gather.consoleErrors).toEqual([{ job: 'Unreadable', build: 5, error: 'jenkins console Unreadable#5 failed (exit 10)' }])

    expect(readJson(join(RUN_DIR(), 'snapshot.json')).map((s) => s.job)).toEqual(VIEW.jobs.map((j) => j.name))
    expect(existsSync(join(RUN_DIR(), 'evidence/_consoles/LibraryWeb_Report_DerivedElements_23.txt'))).toBe(true)
    expect(existsSync(join(RUN_DIR(), 'evidence/_consoles/Menubar_1031.txt'))).toBe(true)

    const files = readdirSync(join(RUN_DIR(), 'cases'))
    const cases = files.map((f) => readJson(join(RUN_DIR(), 'cases', f)))
    expect(cases.every((c) => validateCase(c).ok)).toBe(true)
    expect(files).toContain(`${slug('reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01')}.json`)
    expect(cases.filter((c) => c.job === 'LibraryWeb_Report_DerivedElements')).toHaveLength(8)
    expect(cases.find((c) => c.job === 'Menubar').build.number).toBe(1031)
    expect(cases.find((c) => c.job === 'Unreadable').tcId).toBe('Unreadable#job')
    expect(out.jobLevelCases).toEqual([{ caseId: 'reporteditor:2026-11-18:wdio-jenkins:Unreadable:Unreadable#job', reason: expect.stringMatching(/^console unreadable/) }])
  })

  it('renders report.html, report.sha256 and a valid review-summary.json', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps({ env: { QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_PUBLISH_DIR: join(root, 'publish'), AUTOMATION_REVIEW_QE: 'Test QE' } }))
    const html = readFileSync(join(RUN_DIR(), 'report.html'), 'utf8')
    const summary = readJson(join(RUN_DIR(), 'review-summary.json'))
    expect(validateRunSummary(summary).errors).toEqual([])
    // Menubar is running; its older completed build failed with TCs, so it counts as failed.
    expect(summary.counts).toEqual({ overall: 5, passed: 1, failed: 2, unstable: 0, notAssessed: 2, running: 0 })
    const unreadable = summary.cases.find((c) => c.job === 'Unreadable')
    expect(unreadable).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'rule:R-NA-CONSOLE' })
    expect(summary.cases.filter((c) => c.job !== 'Unreadable').every((c) => c.class === 'NOT ASSESSED' && c.decidedBy === null)).toBe(true)
    expect(html).toContain('Console unreadable: console unreadable: jenkins console Unreadable#5 failed (exit 10).')
    expect(html).toContain('pending judgment — rule prior: POSSIBLE PROD (R-DATA-STABLE)')
    expect(readFileSync(join(RUN_DIR(), 'report.sha256'), 'utf8')).toBe(`${summary.rendered.sha256}  report.html\n`)
    expect(html).toContain('<h1>ReportEditor automation review — 2026-11-18 (Asia/Shanghai)</h1>')
    expect(html).toContain('<p class="muted">QE: Test QE · ')
    expect(out.render).toMatchObject({ action: 'written', cards: expect.any(Number), counts: summary.counts,
      quality: { placeholders: 0 }, reportPath: join(RUN_DIR(), 'report.html'), reportBytes: Buffer.byteLength(html) })
  })

  it('writes signals and rule decisions into the case files and rules.json with the pending priors', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    const caseFile = (job, tcId) => readJson(join(RUN_DIR(), 'cases', `${slug(`reporteditor:2026-11-18:wdio-jenkins:${job}:${tcId}`)}.json`))
    const de01 = caseFile('LibraryWeb_Report_DerivedElements', 'BCIN-152_01')
    expect(de01.signals.map((s) => s.id)).toEqual(['element-not-found', 'assertion-data', 'retry-consistent'])
    expect(de01.decision).toBeNull()
    const unreadable = caseFile('Unreadable', 'Unreadable#job')
    expect(unreadable.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'rule:R-NA-CONSOLE', rulesFired: ['R-NA-CONSOLE'] })
    expect(unreadable.prose.authoredBy).toBe('rule:R-NA-CONSOLE')
    expect(validateCase(unreadable).errors).toEqual([])

    const rules = readJson(join(RUN_DIR(), 'rules.json'))
    expect(rules.pack).toEqual({ path: 'rules/wdio-jenkins.json', sha: unreadable.decision.versions.pack })
    expect(rules.decided).toEqual([{ caseId: unreadable.caseId, rule: 'R-NA-CONSOLE', class: 'NOT ASSESSED' }])
    expect(rules.pending.find((p) => p.caseId === de01.caseId)).toEqual({ caseId: de01.caseId, prior: 'POSSIBLE PROD', rulesFired: ['R-DATA-STABLE'] })
    expect(out.rules).toMatchObject({ decidedByRule: { 'R-NA-CONSOLE': 1 }, pendingByPrior: { 'POSSIBLE PROD': expect.any(Number) } })
    expect(out.rules.signals['element-not-found']).toBeGreaterThan(0)
  })

  it('an invalid rule pack exits 1 before any I/O', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-pack-'))
    const { writeFileSync } = await import('node:fs')
    const packPath = join(dir, 'bad.json')
    writeFileSync(packPath, JSON.stringify({ apiVersion: 'qa-review-rules/v1', adapter: 'wdio-jenkins', rules: [{ id: 'R-X', family: 'env', when: { nope: [] }, then: { class: 'ENV', terminal: true, note: 'x' } }] }))
    const out = await runCommand(['--profile', 'reporteditor'], deps({ packPath }))
    rmSync(dir, { recursive: true, force: true })
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_PACK', errors: [expect.stringMatching(/R-X.*when\.nope: unknown predicate/)] })
    expect(existsSync(join(root, 'output'))).toBe(false)
    expect(calls).toEqual([])
  })

  it('an invalid known-issue registry in the data root exits 1 before any I/O', async () => {
    const path = join(root, 'output/automation-review/registry/known-issues.json')
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify({ apiVersion: 'qa-review-registry/v1', entries: [{ id: 'K-1' }] }))
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_REGISTRY', path })
    expect(out.errors[0]).toMatch(/^registry: entries\[0\] \(K-1\)\.id: must match K-dddd/)
    expect(existsSync(join(root, 'output/automation-review/reporteditor'))).toBe(false)
    expect(calls).toEqual([])
  })

  it('an invalid approvals registry exits 1 before any run I/O (T15)', async () => {
    const path = join(root, 'output/automation-review/registry/approvals.jsonl')
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, '{"kind":"Approval"}\n')
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_APPROVALS', path })
    expect(out.errors[0]).toMatch(/^approvals\.jsonl:L1: /)
    expect(existsSync(join(root, 'output/automation-review/reporteditor'))).toBe(false)
    expect(calls).toEqual([])
  })

  it('the data-root registry decides KNOWN by R-KNOWN and the page lists expired entries', async () => {
    const path = join(root, 'output/automation-review/registry/known-issues.json')
    const key = 'wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01'
    const base = { reason: 'acceptable', jira: null, addedBy: 'owner', addedAt: '2026-11-01', reviewBy: '2027-01-01' }
    const entries = [
      { ...base, id: 'K-0001', status: 'active', match: { caseKeys: [key], anyFailure: true }, note: 'Accepted element-browser gap.' },
      { ...base, id: 'K-0002', status: 'active', match: { caseKeys: ['wdio-jenkins:Gone:TC1_01'], signature: '0badf00d' }, note: 'Old & stale', reviewBy: '2026-11-10' },
    ]
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify({ apiVersion: 'qa-review-registry/v1', entries }))
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(out.exitCode).toBe(0)
    const de01 = readJson(join(RUN_DIR(), 'cases', `${slug(`reporteditor:2026-11-18:${key}`)}.json`))
    expect(de01.decision).toMatchObject({ class: 'KNOWN', knownRef: 'K-0001', decidedBy: 'rule:R-KNOWN' })
    expect(readJson(join(RUN_DIR(), 'rules.json')).known).toMatchObject({ matched: [{ id: 'K-0001', caseIds: [de01.caseId] }], expired: [{ id: 'K-0002' }] })
    const html = readFileSync(join(RUN_DIR(), 'report.html'), 'utf8')
    expect(html).toContain('<p class="muted"><b>Expired known issues.</b> K-0002 (review by 2026-11-10): Old &amp; stale</p>')
    expect(html).toContain('KNOWN (K-0001)')
    expect(out.known).toMatchObject({ entries: 2, matched: [{ id: 'K-0001' }], expired: [{ id: 'K-0002' }] })
  })

  it('a failed render self-check exits 1, writes no report and keeps the run at decided-by-rules', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps({ renderRun: () => ({ ok: false, errors: ['self-check: 1 placeholder(s) outside <pre>'], html: null, summary: null, cards: [] }) }))
    expect(out).toMatchObject({ exitCode: 1, error: 'RENDER_FAILED', state: 'decided-by-rules', errors: ['self-check: 1 placeholder(s) outside <pre>'] })
    expect(existsSync(join(RUN_DIR(), 'report.html'))).toBe(false)
    expect(existsSync(join(RUN_DIR(), 'review-summary.json'))).toBe(false)
    const run = readJson(join(RUN_DIR(), 'run.json'))
    expect(run.state).toBe('decided-by-rules')
    expect(run.errors).toContain('render: self-check: 1 placeholder(s) outside <pre>')
  })

  it('allocates -2 when the date folder exists', async () => {
    mkdirSync(RUN_DIR(), { recursive: true })
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    expect(out.runId).toBe('reporteditor:2026-11-18-2')
    expect(existsSync(join(`${RUN_DIR()}-2`, 'run.json'))).toBe(true)
  })

  it('a second run reads the first run as history: history.json, the report line, no carry or hand without settlement', async () => {
    const first = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    const second = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(second.runId).toBe('reporteditor:2026-11-18-2')
    const history = readJson(join(`${RUN_DIR()}-2`, 'history.json'))
    expect(history).toMatchObject({ kind: 'History', runId: second.runId, runsRead: [first.runId], warnings: [] })
    const de01 = history.cases['wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01']
    expect(de01.calls).toEqual([expect.objectContaining({ runId: first.runId, class: 'NOT ASSESSED', decidedBy: null, settlement: null, specChangedSince: null })])
    expect(de01.productVersionSince.library.from).toBe(de01.productVersionSince.library.to)
    expect(second.history).toEqual({ runsRead: 1, stats: history.stats, warnings: [] })
    expect(second.rules.decidedByRule).toEqual(first.rules.decidedByRule)
    expect([first.duplicates, second.duplicates]).toEqual([[], []]) // no settled earlier call: no duplicate (always listed)
    expect(readJson(join(RUN_DIR(), 'history.json')).runsRead).toEqual([])
  })

  it('uses --date over today in the profile time zone', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-16'], deps())
    expect(out.runId).toBe('reporteditor:2026-11-16')
  })

  it('--no-judge publishes the copy; a second identical render is a publish no-op; publish.copy false skips', async () => {
    const pub = join(root, 'publish', 'areview-reporteditor-2026-11-18.html')
    const first = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(first.publish).toEqual({ path: pub, sha256: readJson(join(RUN_DIR(), 'review-summary.json')).rendered.sha256, action: 'written' })
    expect(readJson(join(RUN_DIR(), 'run.json')).publish).toEqual(first.publish)
    expect(readFileSync(pub, 'utf8')).toBe(readFileSync(join(RUN_DIR(), 'report.html'), 'utf8'))
    const second = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(second.publish).toMatchObject({ path: pub, action: 'unchanged' })
    const profilesDir = join(root, 'profiles')
    mkdirSync(profilesDir)
    const profile = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../profiles/reporteditor.json'), 'utf8'))
    writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, publish: { copy: false } }))
    const third = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps({ profilesDir }))
    expect(third.publish).toEqual({ action: 'skipped', reason: 'publish.copy is false' })
  })

  it('--dry-run writes nothing under the data root', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--dry-run'], deps())
    expect(out).toMatchObject({ exitCode: 0, dryRun: true, state: 'awaiting-judgment' })
    expect(out.runDir.startsWith(root)).toBe(false)
    expect(existsSync(join(root, 'output'))).toBe(false)
    rmSync(out.dataRoot, { recursive: true, force: true })
  })

  it('a held profile lock exits 2 with the holder', async () => {
    const lockDir = join(root, 'output/automation-review/reporteditor')
    const mutex = createProcessMutex(lockDir, 'automation-review-reporteditor', { lockAttempts: 1, retryMs: 1 })
    let release
    const held = mutex.run(() => new Promise((resolve) => { release = resolve }))
    await new Promise((r) => setTimeout(r, 50))
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    release()
    await held
    expect(out).toMatchObject({ exitCode: 2, error: 'LOCK_HELD' })
    expect(calls).toEqual([])
  })

  it('a snapshot network failure exits 2 and records the error in run.json', async () => {
    const failing = () => ({ ...fakeJenkins(calls), viewSnapshot: async () => { throw new Error('jenkins view-snapshot ReportEditor failed (timeout)') } })
    const out = await runCommand(['--profile', 'reporteditor'], deps({ makeJenkinsIo: failing }))
    expect(out).toMatchObject({ exitCode: 2, error: 'ENVIRONMENT' })
    const run = readJson(join(RUN_DIR(), 'run.json'))
    expect(run.state).toBe('created')
    expect(run.errors[0]).toMatch(/view-snapshot ReportEditor failed/)
  })
})

describe('run usage and validation errors exit 1 before any I/O', () => {
  it.each([
    [['--profile', 'nope'], 'UNKNOWN_PROFILE'],
    [['--profile', '../etc'], 'UNKNOWN_PROFILE'],
    [[], 'USAGE'],
    [['--profile', 'reporteditor', '--date', 'tomorrow'], 'USAGE'],
  ])('%j → %s', async (argv, error) => {
    const out = await runCommand(argv, deps())
    expect(out).toMatchObject({ exitCode: 1, error })
    expect(existsSync(join(root, 'output'))).toBe(false)
    expect(calls).toEqual([])
  })

  it('an invalid profile file exits 1 with its errors', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-prof-'))
    const bad = { id: 'bad', adapter: 'junit' }
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(dir, 'bad.json'), JSON.stringify(bad))
    const out = await runCommand(['--profile', 'bad'], deps({ profilesDir: dir }))
    rmSync(dir, { recursive: true, force: true })
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_PROFILE' })
    expect(out.errors.some((e) => e.startsWith('adapter:'))).toBe(true)
  })
})

describe('run with a test-repo boundary (T9 spec sources)', () => {
  it('builds the git io for the expanded testRepo path and enriches cases from spec sources', async () => {
    const { fixtureFiles } = await import('../adapters/wdio-jenkins/resolve/fixtureSources.mjs')
    const files = fixtureFiles()
    const repos = []
    const makeGitIo = (profile) => {
      repos.push(profile.testRepo.path)
      return { hasCommit: async () => true, fetchBranch: async () => ({ ok: true }), show: async (sha, path) => files[path] ?? null }
    }
    const out = await runCommand(['--profile', 'reporteditor'], deps({ makeGitIo }))
    expect(out.exitCode).toBe(0)
    expect(repos).toEqual(['/Users/u/Documents/Repository/web-dossier'])
    const cases = readdirSync(join(RUN_DIR(), 'cases')).map((f) => readJson(join(RUN_DIR(), 'cases', f)))
    const menubar = cases.find((c) => c.tcId === 'TC85654')
    expect(menubar.account.user.value).toBe('tqmsuser')
    expect(menubar.evidence.filter((e) => e.kind === 'spec-source').every((e) => existsSync(join(RUN_DIR(), e.path)))).toBe(true)
    expect(cases.every((c) => validateCase(c).ok)).toBe(true)
  })
})

describe('run with a Spectre boundary (T10)', () => {
  it('builds the Spectre io for the profile proxy, Spectre host and the run folder', async () => {
    const made = []
    const makeSpectreIo = (profile, runDir) => {
      made.push({ proxy: profile.network.proxy, baseUrl: profile.spectre.baseUrl, runDir })
      return { fetchPage: async () => { throw new Error('not expected: no screenshot console') }, download: async () => { throw new Error('not expected') } }
    }
    const out = await runCommand(['--profile', 'reporteditor'], deps({ makeSpectreIo }))
    expect(out.exitCode).toBe(0)
    expect(made).toEqual([{ proxy: 'http://10.23.37.244:8888', baseUrl: 'http://10.23.33.4:3000', runDir: RUN_DIR() }])
    expect(readJson(join(RUN_DIR(), 'run.json')).gather.spectre).toEqual([])
  })
})

describe('run hands pending cases to the judge (T11)', () => {
  it('stops at awaiting-judgment: frozen inputs + manifest written, SPAWN_MANIFEST and RESUME returned, no report', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    const manifestPath = join(RUN_DIR(), 'judgment/manifest.json')
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-judgment', spawnManifest: manifestPath,
      resume: `bash skills/automation-review/scripts/run.sh resume --run ${RUN_DIR()}` })
    expect(existsSync(join(RUN_DIR(), 'report.html'))).toBe(false)
    expect(existsSync(join(RUN_DIR(), 'review-summary.json'))).toBe(false)

    const run = readJson(join(RUN_DIR(), 'run.json'))
    expect(run.history.map((h) => h.state)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules'])
    expect(run.judgment).toMatchObject({ manifest: 'judgment/manifest.json', requests: out.judgment.requests, preparedAt: '2026-11-18T05:00:00Z' })

    const rules = readJson(join(RUN_DIR(), 'rules.json'))
    const manifest = readJson(manifestPath)
    expect(out.judgment).toMatchObject({ pendingCases: rules.pending.length, requests: manifest.requests.length, manifest: manifestPath })
    expect(manifest.requests.every((r) => r.dispatch.agentName === 'automation-review-judge' && existsSync(join(RUN_DIR(), r.input)))).toBe(true)
    const inputs = manifest.requests.map((r) => readJson(join(RUN_DIR(), r.input)))
    expect(inputs.flatMap((i) => i.cases.map((c) => c.caseId)).sort()).toEqual(rules.pending.map((p) => p.caseId).sort())
    expect(inputs.every((i) => i.versions.pack === rules.pack.sha && i.versions.model === 'sonnet')).toBe(true)
  })

  it('renders as before when nothing is pending', async () => {
    const view = { view: 'ReportEditor', jobs: VIEW.jobs.filter((j) => ['Unreadable', 'Green'].includes(j.name)) }
    const out = await runCommand(['--profile', 'reporteditor'], deps({ makeJenkinsIo: () => ({ ...fakeJenkins(calls), viewSnapshot: async () => view }) }))
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off' })
    expect(out.spawnManifest).toBeUndefined()
    expect(existsSync(join(RUN_DIR(), 'report.html'))).toBe(true)
    expect(existsSync(join(RUN_DIR(), 'judgment'))).toBe(false)
  })

  it('--no-judge renders the pending cases as NOT ASSESSED and writes no judgment folder', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', noJudge: true })
    expect(existsSync(join(RUN_DIR(), 'judgment'))).toBe(false)
    expect(readFileSync(join(RUN_DIR(), 'report.html'), 'utf8')).toContain('pending judgment')
  })
})

describe('TEST_SPAWN_OUTPUT_MODE=materialize: run → stub outputs → resume → handed-off, in one process (T12)', () => {
  const PIPELINE_PACK = join(dirname(fileURLToPath(import.meta.url)), '../../../rules/wdio-jenkins.json')
  // The default pack plus two test-only priors, so the stub judge sees SCRIPT and POSSIBLE PROD priors,
  // the latter on a case whose open URL and account the spec sources resolve (TC85654).
  const packWithPriors = () => {
    const pack = readJson(PIPELINE_PACK)
    const extra = [
      { id: 'R-TEST-PROD', family: 'prior', when: { tcIn: ['TC85654'] }, then: { prior: 'POSSIBLE PROD', terminal: false } },
      { id: 'R-TEST-SCRIPT', family: 'prior', when: { tcIn: ['BCIN-152_02'] }, then: { prior: 'SCRIPT', terminal: false } },
    ]
    const path = join(root, 'pack.json')
    writeFileSync(path, JSON.stringify({ ...pack, rules: [...pack.rules, ...extra] }))
    return path
  }

  it('decides every pending case by the judge (llm/guardrail) with versions; the POSSIBLE PROD card opens the URL as user / password', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors() })
    expect(out).toMatchObject({ exitCode: 0, command: 'run', state: 'handed-off', materialized: { requests: out.judgment.requests, synth: 1 } })
    expect(out.spawnManifest).toBeUndefined()

    const run = readJson(join(RUN_DIR(), 'run.json'))
    expect(run.history.map((h) => h.state)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'judged', 'awaiting-synthesis', 'synthesized', 'rendered', 'handed-off'])
    expect(run.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'handoff'])
    expect(run.synthesis).toMatchObject({ status: 'ok', headline: expect.stringMatching(/^Materialized test stub/) })

    const rules = readJson(join(RUN_DIR(), 'rules.json'))
    const cases = readdirSync(join(RUN_DIR(), 'cases')).map((f) => readJson(join(RUN_DIR(), 'cases', f)))
    const pendingIds = new Set(rules.pending.map((p) => p.caseId))
    const judged = cases.filter((c) => pendingIds.has(c.caseId))
    expect(judged.length).toBe(rules.pending.length)
    expect(judged.every((c) => /^(llm|guardrail):/.test(c.decision.decidedBy) && validateCase(c).ok)).toBe(true)
    expect(judged.every((c) => c.decision.versions.pack === rules.pack.sha && /^[0-9a-f]{8}$/.test(c.decision.versions.judge)
      && c.decision.versions.model === 'sonnet' && c.decision.versions.synth === null)).toBe(true)

    const byTc = Object.fromEntries(cases.map((c) => [c.tcId, c]))
    expect(byTc['BCIN-152_02'].decision).toMatchObject({ class: 'SCRIPT', handTo: 'fix', llm: { scriptReason: 'selector-changed' }, rulesFired: ['R-TEST-SCRIPT'] })
    expect(byTc['BCIN-152_03'].decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: expect.stringMatching(/^llm:/) })
    const prod = byTc.TC85654
    expect(prod.decision).toMatchObject({ class: 'POSSIBLE PROD', handTo: 'qa-test', couldBeProduct: true, prior: 'POSSIBLE PROD' })
    expect(prod.prose.steps[0]).toBe(`Open ${prod.openUrl.value} as {{login}}`)

    const html = readFileSync(join(RUN_DIR(), 'report.html'), 'utf8')
    expect(loginText(prod.account)).toMatch(/^tqmsuser \/ /)
    expect(html).toContain(`<li>${esc(`Open ${prod.openUrl.value} as ${loginText(prod.account)}`)}</li>`)
    expect(html).not.toContain('{{')
    expect(html).not.toContain('pending judgment')
    const summary = readJson(join(RUN_DIR(), 'review-summary.json'))
    expect(validateRunSummary(summary).errors).toEqual([])
    expect(summary.cases.find((c) => c.tcId === 'TC85654')).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: expect.stringMatching(/^llm:/), handTo: 'qa-test' })
    expect(summary.handoff.qaTest).toContain(prod.caseId)

    // Synthesis (stub): notes on the page, .pat on every referenced card, the headline in the meta line.
    expect(summary.patternNotes.length).toBeGreaterThan(0)
    expect(summary.patternNotes.every((n) => n.text.startsWith('Materialized test stub'))).toBe(true)
    expect(html).toMatch(/<p><b>Pattern notes\.<\/b> A\) Materialized test stub/)
    const prodCard = summary.cases.find((c) => c.caseId === prod.caseId).card
    const prodNote = summary.patternNotes.find((n) => n.caseIds.includes(prod.caseId))
    const section = html.slice(html.indexOf(`<section class="card" id="${prodCard}"`), html.indexOf('</section>', html.indexOf(`id="${prodCard}"`)))
    expect(section).toContain(`<div class="pat">${prodNote.letter}) ${esc(prodNote.text)}</div>`)
    expect(html).toContain(`· ${esc(run.synthesis.headline)}</p>`)
    expect(countPlaceholders(html)).toBe(0)
    expect(out.publish).toMatchObject({ action: 'written', path: join(root, 'publish', 'areview-reporteditor-2026-11-18.html') })
  })

  it('writes handoff packets that agree with the summary; the qa-test markdown opens the URL as user / password (T15)', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors() })
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', handoff: { queue: join(RUN_DIR(), 'handoff', 'QUEUE.md') } })
    const cases = readdirSync(join(RUN_DIR(), 'cases')).map((f) => readJson(join(RUN_DIR(), 'cases', f)))
    const prod = cases.find((c) => c.tcId === 'TC85654')
    const summary = readJson(join(RUN_DIR(), 'review-summary.json'))
    const files = (target) => (existsSync(join(RUN_DIR(), 'handoff', target)) ? readdirSync(join(RUN_DIR(), 'handoff', target)) : [])
    const packets = (target) => files(target).filter((f) => f.endsWith('.json')).map((f) => readJson(join(RUN_DIR(), 'handoff', target, f)))
    const keys = { 'qa-test': 'qaTest', fix: 'fix', diagnose: 'diagnose', jira: 'jira' }
    for (const [target, key] of Object.entries(keys)) expect(packets(target).flatMap((p) => p.caseIds).toSorted(), target).toEqual(summary.handoff[key])
    expect(summary.handoff.qaTest).toContain(prod.caseId)
    const qaMd = readFileSync(join(RUN_DIR(), 'handoff', 'qa-test', `${slug(prod.caseId)}.md`), 'utf8')
    expect(qaMd).toContain(`Open ${prod.openUrl.value} as ${loginText(prod.account)}`)
    expect(statSync(join(RUN_DIR(), 'handoff', 'qa-test', `${slug(prod.caseId)}.md`)).mode & 0o777).toBe(0o600)
  })

  it('--dry-run never publishes, even when it renders', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--dry-run'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors() })
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off', dryRun: true, publish: { action: 'skipped', reason: 'dry-run' } })
    expect(existsSync(join(root, 'publish'))).toBe(false)
    rmSync(out.dataRoot, { recursive: true, force: true })
  })

  it('any other value of TEST_SPAWN_OUTPUT_MODE stops at awaiting-judgment as in production', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialise' }))
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-judgment', spawnManifest: join(RUN_DIR(), 'judgment/manifest.json') })
    expect(existsSync(join(RUN_DIR(), 'judgment/out'))).toBe(false)
  })
})
