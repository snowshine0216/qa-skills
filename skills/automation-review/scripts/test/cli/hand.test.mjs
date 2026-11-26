// `hand` and `hand-resume` over a real handed-off pipeline run (temp data root, materialized judge,
// fake stamps). TC85654 is a POSSIBLE PROD case with its open URL and account resolved (a planted
// password in its case file); BCIN-152_01 is POSSIBLE PROD with an unresolved open URL and account
// (BLOCKED (unresolved account): owner decision B dispatches an unresolved open URL, never a missing account).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { handCommand, handResumeCli, recheckedStep } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { tcVerdicts } from '../hand/handReportRows.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
const OPEN = `${RUN}:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_01`
const PROD_SLUG = slug(PROD)
const PLANTED = 'Planted-Pw-7781'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

let root
let dir
let stamps
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const readText = (path) => readFileSync(path, 'utf8')
const deps = (extra = {}) => ({
  ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
  stampIo: { stamp: async (a) => { stamps.push(a); return { ok: true } }, hasSessionStamp: () => false }, ...extra,
})
const hand = (extra) => handCommand(['--run', dir], deps(extra))
const resume = (args = [], extra) => handResumeCli(['--run', dir, ...args], deps(extra))
const caseFile = (id) => join(dir, 'cases', `${slug(id)}.json`)
const editCase = (id, edit) => writeFileSync(caseFile(id), JSON.stringify(edit(readJson(caseFile(id))), null, 2))
const outcomes = () => (existsSync(outcomesPath(root)) ? readText(outcomesPath(root)).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const handEvents = () => outcomes().filter((o) => o.event === 'hand-verdict')

// SPEC-hand-check F1 "Evidence on disk": the screenshots, a step log per attempt and REPRO.md.
const shots = (attempts = []) => {
  mkdirSync(join(dir, 'hand', PROD_SLUG), { recursive: true })
  for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', PROD_SLUG, `attempt-${n}.png`), PNG)
  for (const a of attempts) writeFileSync(join(dir, 'hand', PROD_SLUG, `attempt-${a.n}.json`), JSON.stringify({ n: a.n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: a.outcome, steps: [{ action: 'open the report', url: null, observation: 'File menu open' }] }))
  writeFileSync(join(dir, 'hand', PROD_SLUG, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\n')
}
const agentOutput = (over = {}) => ({
  caseId: PROD, verdict: 'PASS', class: null,
  attempts: [1, 2, 3].map((n) => ({ n, outcome: 'expected', observation: 'File menu lists Close', screenshot: join(dir, 'hand', PROD_SLUG, `attempt-${n}.png`) })),
  actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
  notes: `Logged in with ${PLANTED}; Close is listed every time.`, when: '2026-11-19', jira: null, ...over,
})
const writeOutput = (over) => {
  const out = agentOutput(over)
  shots(out.attempts)
  writeFileSync(join(dir, 'hand', `${PROD_SLUG}.json`), JSON.stringify(out))
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-hand-')))
  stamps = []
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  editCase(PROD, (k) => ({ ...k, account: { ...k.account, password: { ...k.account.password, value: PLANTED } } }))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('hand: selection, secrets, manifest', () => {
  it('writes the manifest and the 0600 secrets file, stops at awaiting-hand and prints the dispatch', async () => {
    const out = await hand()
    expect(out).toMatchObject({ exitCode: 0, command: 'hand', runId: RUN, state: 'awaiting-hand', spawnManifest: join(dir, 'hand', 'manifest.json'), resume: `bash skills/automation-review/scripts/run.sh hand-resume --run ${dir}` })
    expect(out.selection).toEqual({ selected: 1, blocked: 1, batches: 1, cleared: 0 })
    expect(out.cleared).toBeUndefined()
    const manifest = readJson(join(dir, 'hand', 'manifest.json'))
    expect(manifest).toMatchObject({ kind: 'HandManifest', sequential: true, repeats: 3, when: '2026-11-19' })
    expect(manifest.requests.map((r) => r.caseId)).toEqual([PROD])
    expect(manifest.requests[0].dispatch.agentName).toBe('automation-review-hand')
    const secrets = join(dir, 'hand', 'secrets', `${PROD_SLUG}.json`)
    expect(statSync(secrets).mode & 0o777).toBe(0o600)
    expect(statSync(join(dir, 'hand', 'secrets')).mode & 0o777).toBe(0o700)
    expect(readJson(secrets)).toEqual({ caseId: PROD, user: 'tqmsuser', password: PLANTED })
    const run = readJson(join(dir, 'run.json'))
    expect(run.hand.selection.blocked).toEqual([expect.objectContaining({ caseId: OPEN, verdict: 'BLOCKED (unresolved account)' })])
    for (const text of [readText(join(dir, 'hand', 'manifest.json')), readText(join(dir, 'run.json'))]) expect(text).not.toContain(PLANTED)
    expect(stamps).toEqual([{ skill: 'automation-review-hand', runDir: dir, phase: 'start' }])
  })

  // F1g: playwright-cli writes only under the cwd its session starts in; a run folder outside it made every
  // screenshot fail (live, a /private/tmp data root). The refusal comes before any secret, manifest or stamp.
  it('refuses a run folder outside the cwd: exit 1 HAND_ROOT_OUTSIDE_CWD, nothing written, lock released', async () => {
    const elsewhere = realpathSync(mkdtempSync(join(tmpdir(), 'ar-cwd-')))
    try {
      const out = await hand({ cwd: elsewhere })
      expect(out).toMatchObject({ exitCode: 1, command: 'hand', error: 'HAND_ROOT_OUTSIDE_CWD', handDir: join(dir, 'hand'), allowedRoots: [elsewhere, join(elsewhere, '.playwright-cli')] })
      expect(existsSync(join(dir, 'hand', 'secrets'))).toBe(false)
      expect(existsSync(join(dir, 'hand', 'manifest.json'))).toBe(false)
      expect(readJson(join(dir, 'run.json')).state).toBe('handed-off')
      expect(stamps).toEqual([])
      expect((await hand({ cwd: root })).state).toBe('awaiting-hand')
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })

  it('takes the process cwd when no cwd is injected (the test runner cwd is not the temp data root)', async () => {
    expect(await hand({ cwd: undefined })).toMatchObject({ exitCode: 1, error: 'HAND_ROOT_OUTSIDE_CWD', allowedRoots: [process.cwd(), join(process.cwd(), '.playwright-cli')] })
  })

  it('refuses a run that is not handed off, and a second hand while one waits', async () => {
    await hand()
    expect(await hand()).toMatchObject({ exitCode: 1, error: 'HAND_PENDING', state: 'awaiting-hand' })
    const other = join(root, 'not-a-run')
    mkdirSync(other)
    expect(await handCommand(['--run', other], deps())).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
    expect(await handCommand([], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
  })

  it('with nothing to dispatch, records the BLOCKED reasons and re-renders in one call', async () => {
    editCase(PROD, (k) => ({ ...k, account: { ...k.account, user: { unresolved: 'need the spec user' } } }))
    const out = await hand()
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered', selection: { selected: 0, blocked: 2, batches: 0 } })
    expect(out.spawnManifest).toBeUndefined()
    expect(existsSync(join(dir, 'hand', 'manifest.json'))).toBe(false)
    expect(tcVerdicts(readText(join(dir, 'hand', 'HAND-REPORT.md')))).toEqual([['BCIN-152_01', 'BLOCKED (unresolved account)'], ['TC85654', 'BLOCKED (unresolved account)']])
    expect(handEvents().map((e) => [e.settles, e.value.verdict])).toEqual([[OPEN, 'BLOCKED (unresolved account)'], [PROD, 'BLOCKED (unresolved account)']])
    expect(readJson(join(dir, 'run.json')).history.map((h) => h.state).slice(-4)).toEqual(['handed-off', 'awaiting-hand', 'hand-done', 're-rendered'])
  })
})

describe('hand: an unresolved open URL warns and goes ahead (owner decision B)', () => {
  const WARNING = 'unresolved openUrl: need the dossier GUID'

  it('dispatches it with the warning in the JSON line, run.json, the task and HAND-REPORT', async () => {
    editCase(PROD, (k) => ({ ...k, openUrl: { unresolved: 'need the dossier GUID' } }))
    const out = await hand()
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-hand', selection: { selected: 1, blocked: 1, batches: 1 } })
    expect(out.warnings).toContain(`${PROD}: ${WARNING}`)
    expect(readJson(join(dir, 'run.json')).hand.selection.selected).toEqual([expect.objectContaining({ caseId: PROD, unresolved: ['openUrl'], warnings: [WARNING] })])
    const [request] = readJson(join(dir, 'hand', 'manifest.json')).requests
    expect(request.caseId).toBe(PROD)
    expect(request.dispatch.args.task).toMatch(/^Open: start at the Library home /m)
    expect(request.dispatch.args.task).toContain('UNRESOLVED openUrl — need the dossier GUID. Follow the spec\'s Actions in order')
    writeOutput({ verdict: 'INCONCLUSIVE (unresolved openUrl)', attempts: [], notes: 'The Actions did not reach the dossier.' })
    expect(await resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    const report = readText(join(dir, 'hand', 'HAND-REPORT.md'))
    expect(report).toContain('Dispatched with unresolved openUrl.')
    expect(tcVerdicts(report)).toEqual([['TC85654', 'INCONCLUSIVE (unresolved openUrl)'], ['BCIN-152_01', 'BLOCKED (unresolved account)']])
    expect(handEvents()[0].value.verdict).toBe('INCONCLUSIVE (unresolved openUrl)')
  })
})

describe('hand-resume', () => {
  it('waits while an output is missing: exit 1 OUTPUTS_MISSING, nothing changed, secrets kept', async () => {
    await hand()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', state: 'awaiting-hand', missing: [PROD] })
    expect(existsSync(join(dir, 'hand', 'secrets', `${PROD_SLUG}.json`))).toBe(true)
    expect(readJson(join(dir, 'run.json')).state).toBe('awaiting-hand')
  })

  it('validates, records outcomes and HAND-REPORT, deletes the secrets and re-renders keeping the pre-hand page', async () => {
    const before = readText(join(dir, 'report.html'))
    await hand()
    writeOutput()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, command: 'hand-resume', state: 're-rendered' })
    expect(existsSync(join(dir, 'hand', 'secrets'))).toBe(false)
    expect(tcVerdicts(readText(join(dir, 'hand', 'HAND-REPORT.md')))).toEqual([['TC85654', 'PASS'], ['BCIN-152_01', 'BLOCKED (unresolved account)']])
    expect(handEvents().map((e) => [e.settles, e.value.verdict])).toEqual([[PROD, 'PASS'], [OPEN, 'BLOCKED (unresolved account)']])
    expect(readJson(join(dir, 'hand', `${PROD_SLUG}.json`))).toMatchObject({ kind: 'HandResult', caseId: PROD, verdict: 'PASS', status: 'checked', jira: null })
    expect(readJson(join(dir, 'hand', PROD_SLUG, 'output.json')).verdict).toBe('PASS')
    const html = readText(join(dir, 'report.html'))
    expect(html).toContain('2026-11-19 PASS')
    expect(html).toContain('2026-11-19 BLOCKED (unresolved account)')
    const kept = readdirSync(join(dir, 'versions'))
    expect(kept).toHaveLength(1)
    expect(readText(join(dir, 'versions', kept[0]))).toBe(before)
    const summary = readJson(join(dir, 'review-summary.json'))
    expect(validateRunSummary(summary).errors).toEqual([])
    expect(summary.phases.map((p) => p.name)).toContain('hand')
    expect(readText(join(dir, 'report.sha256'))).toContain(summary.rendered.sha256)
    expect(readText(out.publish.path)).toBe(html)
    expect(stamps.at(-1)).toEqual({ skill: 'automation-review-hand', runDir: dir, phase: 'end' })
    const trace = stageRecordsOf(readText(traceFile(dir))).filter((r) => r.stage === 'hand').map((r) => r.lifecycle)
    expect(trace).toEqual(['open', 'close'])
  })

  it('never writes the password into the manifest, outputs, HAND-REPORT, outcomes, run.json or the summary', async () => {
    await hand()
    writeOutput()
    await resume()
    const handFiles = readdirSync(join(dir, 'hand'), { recursive: true }).filter((n) => /\.(json|md)$/.test(n)).map((n) => join(dir, 'hand', n))
    const texts = [...handFiles, outcomesPath(root), join(dir, 'run.json'), join(dir, 'review-summary.json')].map(readText)
    expect(texts.filter((t) => t.includes(PLANTED))).toEqual([])
  })

  it('voids a scope violation (an action outside the script) and shows the red notice at the top of the page', async () => {
    await hand()
    writeOutput({ actionsPerformed: [{ step: 1, action: 'libraryPage.deleteReport({})', target: 'the report' }] })
    const out = await resume()
    expect(out.state).toBe('re-rendered')
    expect(handEvents()[0].value.verdict).toBe('INCONCLUSIVE (scope violation)')
    const html = readText(join(dir, 'report.html'))
    expect(html.indexOf('<b>Hand check.</b> Hand check scope violation: TC85654')).toBeGreaterThan(html.indexOf('</h1>'))
  })

  it('accepts a scripted data-changing action without any approval (owner decision C)', async () => {
    await hand()
    expect(readJson(join(dir, 'hand', 'manifest.json')).requests[0].audit.approvedSteps).toEqual([])
    writeOutput({ actionsPerformed: [{ step: 1, action: 'libraryPage.createNewReportByUrl({})', target: 'new report' }] })
    await resume()
    expect(handEvents()[0].value.verdict).toBe('PASS')
  })

  it('still records a hand-action approval made before hand in the audit', async () => {
    const approvals = join(root, 'output', 'automation-review', 'registry', 'approvals.jsonl')
    mkdirSync(join(approvals, '..'), { recursive: true })
    writeFileSync(approvals, `${JSON.stringify({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: PROD, for: 'hand-action', note: 'owner: go ahead', approvedAt: '2026-11-19T05:00:00Z', by: 'owner' })}\n`)
    await hand()
    expect(readJson(join(dir, 'hand', 'manifest.json')).requests[0].audit.approvedSteps).toEqual([1])
    writeOutput({ actionsPerformed: [{ step: 1, action: 'libraryPage.createNewReportByUrl({})', target: 'new report' }] })
    await resume()
    expect(handEvents()[0].value.verdict).toBe('PASS')
  })

  it('--finalize turns a missing output into INCONCLUSIVE (no output) after the one re-dispatch, and deletes the secrets', async () => {
    await hand()
    expect(await resume(['--finalize'])).toMatchObject({ state: 'awaiting-hand', spawnManifest: join(dir, 'hand', 'manifest-retry.json') })
    const out = await resume(['--finalize'])
    expect(out.state).toBe('re-rendered')
    expect(handEvents()[0].value.verdict).toBe('INCONCLUSIVE (no output)')
    expect(existsSync(join(dir, 'hand', 'secrets'))).toBe(false)
  })

  it('deletes the secrets even when it throws mid-way, and the run stays awaiting-hand', async () => {
    await hand()
    writeOutput()
    rmSync(outcomesPath(root), { force: true })
    mkdirSync(outcomesPath(root), { recursive: true })
    await expect(resume()).rejects.toThrow()
    expect(existsSync(join(dir, 'hand', 'secrets'))).toBe(false)
    expect(readJson(join(dir, 'run.json')).state).toBe('awaiting-hand')
  })

  it('a failed re-render stays at hand-done; hand-resume then re-renders', async () => {
    await hand()
    writeOutput()
    const failed = await resume([], { renderRun: () => ({ ok: false, errors: ['stop'] }) })
    expect(failed).toMatchObject({ exitCode: 1, error: 'RENDER_FAILED', state: 'hand-done' })
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(handEvents()).toHaveLength(2)
  })

  it('a re-rendered run is a no-op for hand-resume and refused by hand', async () => {
    await hand()
    writeOutput()
    await resume()
    expect(await resume()).toMatchObject({ exitCode: 0, noop: true, state: 're-rendered' })
    expect(await hand()).toMatchObject({ exitCode: 1, error: 'NOT_HANDED_OFF' })
  })
})

describe('hand over two runs: an earlier open call on the same TC', () => {
  // #1265: hand-resume re-renders the earlier run in place, so its page files (report.html, report.sha256,
  // review-summary.json, versions/, the render trace) change; nothing else of that run does.
  const PAGE = /^(report\.html|report\.sha256|review-summary\.json|versions\/|trace\/)/
  const folderHash = (path) => readdirSync(path, { recursive: true }).toSorted()
    .filter((n) => statSync(join(path, n)).isFile() && !PAGE.test(n))
    .map((n) => `${n}:${createHash('sha256').update(readFileSync(join(path, n))).digest('hex')}`).join('\n')

  it('checks the TC once, settles the earlier call as an inherited sibling, and rewrites only the earlier run page', async () => {
    const later = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-19'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(root, 'pack.json') })
    expect(later.state).toBe('handed-off')
    const first = dir
    const before = folderHash(first)
    dir = later.runDir
    const prod2 = `reporteditor:2026-11-19:wdio-jenkins:Menubar:TC85654`
    await hand()
    const [request] = readJson(join(dir, 'hand', 'manifest.json')).requests
    expect(request).toMatchObject({ caseId: prod2, siblings: [PROD] })
    const slug2 = slug(prod2)
    mkdirSync(join(dir, 'hand', slug2), { recursive: true })
    for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', slug2, `attempt-${n}.png`), PNG)
    for (const n of [1, 2, 3]) writeFileSync(join(dir, 'hand', slug2, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
    writeFileSync(join(dir, 'hand', slug2, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
    const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(dir, 'hand', slug2, `attempt-${n}.png`) }))
    writeFileSync(join(dir, 'hand', `${slug2}.json`), JSON.stringify({ ...agentOutput(), caseId: prod2, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts }))
    expect(await resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    const settled = handEvents().filter((e) => e.caseKey === 'wdio-jenkins:Menubar:TC85654').map((e) => [e.settles, e.value.verdict, e.value.inherited ?? false])
    expect(settled).toEqual([[prod2, 'FAIL PRODUCT', false], [PROD, 'FAIL PRODUCT', true]])
    expect(folderHash(first)).toBe(before)
    expect(readFileSync(join(first, 'report.html'), 'utf8')).toContain('2026-11-19 FAIL PRODUCT (hand check of reporteditor:2026-11-19)')
  })
})

describe('under the profile lock (Checkpoint D 8)', () => {
  it('repeats the state check on the run.json read inside the lock before the step runs', async () => {
    await hand()
    const calls = []
    const step = async () => { calls.push('step'); return {} }
    expect(await recheckedStep('hand', dir, step)({ run: { state: 'handed-off' } })).toMatchObject({ exitCode: 1, error: 'HAND_PENDING', state: 'awaiting-hand' })
    expect(await recheckedStep('hand-resume', dir, step)({ run: { state: 'handed-off' } })).toEqual({})
    expect(calls).toEqual(['step'])
  })
})
