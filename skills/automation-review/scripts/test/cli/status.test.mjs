// Read-only views over the data root: `status [--profile p]`, `list [--profile p]`, `show --case <caseId>`.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { listCommand, nextStep, statusCommand } from '../../lib/cli/status.mjs'
import { showCommand } from '../../lib/cli/show.mjs'
import { parseViewArgs } from '../../lib/cli/viewArgs.mjs'
import { secretValues } from '../../lib/judgment/scrub.mjs'
import { fakeJenkins, packWithPriors, pipelineDeps } from './pipelineFixture.mjs'

let root
const deps = () => ({ env: { QA_SKILLS_MAIN_ROOT: root } })
const profileDir = () => join(root, 'output/automation-review/reporteditor')
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const allCases = (dir) => readdirSync(join(dir, 'cases')).map((f) => readJson(join(dir, 'cases', f)))
const mtimes = (dir) => readdirSync(dir, { recursive: true }).map((f) => `${f}:${statSync(join(dir, f)).mtimeMs}`).sort()

// Two runs: -1 handed-off (materialized judge), -2 stopped at awaiting-judgment.
beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-status-')))
  const first = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(first.state).toBe('handed-off')
  const second = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: packWithPriors(root) })
  expect(second.state).toBe('awaiting-judgment')
  plantSecret()
})

// The fixture passwords are empty, so one case gets a real-looking password, also copied into a
// failure message (the leak scrubbing exists for).
const PASSWORD = 'S3cret-Pw-42'
const plantSecret = () => {
  const dir = join(profileDir(), '2026-11-18')
  const kase = allCases(dir).find((c) => c.tcId === 'TC85654')
  const planted = {
    ...kase,
    account: { ...kase.account, password: { ...kase.account.password, value: PASSWORD } },
    attempts: kase.attempts.map((a, i) => (i === 0 ? { ...a, message: `${a.message} (login tqmsuser ${PASSWORD})` } : a)),
  }
  writeFileSync(join(dir, 'cases', `${slug(kase.caseId)}.json`), JSON.stringify(planted, null, 2))
}
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('parseViewArgs', () => {
  it('status and list take an optional --profile; show needs --case', () => {
    expect(parseViewArgs('status', [])).toEqual({ ok: true, args: { profile: null } })
    expect(parseViewArgs('list', ['--profile', 'afternoon'])).toEqual({ ok: true, args: { profile: 'afternoon' } })
    expect(parseViewArgs('show', ['--case', 'x'])).toEqual({ ok: true, args: { case: 'x' } })
    expect(parseViewArgs('show', [])).toEqual({ ok: false, errors: ['--case is required'] })
    expect(parseViewArgs('status', ['--bogus'])).toEqual({ ok: false, errors: ['unknown argument --bogus'] })
    expect(parseViewArgs('list', ['--profile'])).toEqual({ ok: false, errors: ['--profile needs a value'] })
  })
})

describe('status', () => {
  it('per profile: the latest run with its state, the page, and the next step (dispatch + RESUME when it waits)', async () => {
    const out = await statusCommand([], deps())
    expect(out).toMatchObject({ exitCode: 0, command: 'status' })
    expect(out.profiles.map((p) => p.profile)).toEqual(['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'])
    expect(out.profiles[0]).toEqual({ profile: 'customapp', latest: null, lock: null })
    const re = out.profiles[3]
    expect(re.latest).toMatchObject({
      runId: 'reporteditor:2026-11-18-2', state: 'awaiting-judgment', runDir: join(profileDir(), '2026-11-18-2'),
      spawnManifest: join(profileDir(), '2026-11-18-2', 'judgment/manifest.json'),
      resume: `bash skills/automation-review/scripts/run.sh resume --run ${join(profileDir(), '2026-11-18-2')}`,
      page: { report: null, published: null }, counts: null,
    })
    expect(re.latest.next).toMatch(/dispatch .*judgment\/manifest\.json/)
    expect(re.lock).toBeNull()
  })

  it('--profile limits it to one profile; an unknown profile exits 1', async () => {
    const out = await statusCommand(['--profile', 'reporteditor'], deps())
    expect(out.profiles.map((p) => p.profile)).toEqual(['reporteditor'])
    expect(await statusCommand(['--profile', 'nope'], deps())).toMatchObject({ exitCode: 1, error: 'UNKNOWN_PROFILE' })
  })
})

describe('list', () => {
  it('lists the runs per profile newest first with state, counts and page path', async () => {
    const out = await listCommand([], deps())
    expect(out).toMatchObject({ exitCode: 0, command: 'list' })
    const re = out.profiles.find((p) => p.profile === 'reporteditor')
    expect(re.runs.map((r) => [r.runId, r.state])).toEqual([['reporteditor:2026-11-18-2', 'awaiting-judgment'], ['reporteditor:2026-11-18', 'handed-off']])
    const rendered = re.runs[1]
    expect(rendered.counts).toEqual(readJson(join(profileDir(), '2026-11-18', 'review-summary.json')).counts)
    expect(rendered.page).toEqual({ report: join(profileDir(), '2026-11-18', 'report.html'), published: join(root, 'publish', 'areview-reporteditor-2026-11-18.html') })
    expect(rendered.cases).toBe(readJson(join(profileDir(), '2026-11-18', 'review-summary.json')).cases.length)
  })
})

describe('show --case', () => {
  it('prints the public case view: secret fields redacted and secret values scrubbed from all text', async () => {
    const kase = caseWithSecretOf()
    expect(kase).toBeDefined()
    const out = await showCommand(['--case', kase.caseId], deps())
    expect(out).toMatchObject({ exitCode: 0, command: 'show', caseId: kase.caseId, runDir: join(profileDir(), '2026-11-18') })
    expect(out.case.caseId).toBe(kase.caseId)
    expect(out.case.decision.class).toBe(kase.decision.class)
    const text = JSON.stringify(out)
    expect(secretValues(kase)).toContain(PASSWORD)
    expect(text).not.toContain(PASSWORD)
    expect(text).toContain('"redacted":true')
    expect(out.case.attempts[0].message).toContain('(secret)')
  })

  it('an unknown or malformed caseId exits 1', async () => {
    expect(await showCommand(['--case', 'reporteditor:2026-11-18:wdio-jenkins:Nope:TC1'], deps())).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
    expect(await showCommand(['--case', '../../etc'], deps())).toMatchObject({ exitCode: 1, error: 'BAD_CASE_ID' })
    expect(await showCommand([], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
  })
})

describe('the views are read-only', () => {
  it('status, list and show change nothing under the data root, and print no secret value', async () => {
    const before = mtimes(join(root, 'output'))
    const kase = caseWithSecretOf()
    const outs = [await statusCommand([], deps()), await listCommand([], deps()), await showCommand(['--case', kase.caseId], deps())]
    expect(mtimes(join(root, 'output'))).toEqual(before)
    const text = JSON.stringify(outs)
    expect(text).not.toContain(PASSWORD)
  })
})

const caseWithSecretOf = () => allCases(join(profileDir(), '2026-11-18')).find((c) => secretValues(c).some((v) => v.length >= 4))

describe('nextStep (pure)', () => {
  it('awaiting-synthesis points at the synth manifest, or at the synth repair manifest inside the repair round', () => {
    expect(nextStep('/r', 'awaiting-synthesis').spawnManifest).toBe('/r/judgment/synth-manifest.json')
    expect(nextStep('/r', 'awaiting-synthesis', { synthRepair: true }).spawnManifest).toBe('/r/judgment/repair/synth-manifest.json')
    expect(nextStep('/r', 'awaiting-repair', { synthRepair: false }).spawnManifest).toBe('/r/judgment/repair/manifest.json')
  })

  it('a rendered run stopped before its handoff: run the resume command; a handed-off run suggests the hand check', () => {
    expect(nextStep('/r', 'rendered')).toEqual({ next: 'the run stopped between steps: run the resume command', resume: 'bash skills/automation-review/scripts/run.sh resume --run /r' })
    expect(nextStep('/r', 'handed-off')).toEqual({ next: 'handed off: run the hand check (hand) when the qa-test packets should be checked', hand: 'bash skills/automation-review/scripts/run.sh hand --run /r' })
  })

  it('a run awaiting its hand check points at hand/manifest.json (sequential) and hand-resume; hand-done needs hand-resume (T18)', () => {
    expect(nextStep('/r', 'awaiting-hand')).toEqual({
      next: 'dispatch /r/hand/manifest.json (one request at a time, sequentially), then run the resume command',
      spawnManifest: '/r/hand/manifest.json', resume: 'bash skills/automation-review/scripts/run.sh hand-resume --run /r',
    })
    expect(nextStep('/r', 'hand-done')).toEqual({ next: 'the hand check is recorded but not re-rendered: run the resume command', resume: 'bash skills/automation-review/scripts/run.sh hand-resume --run /r' })
    expect(nextStep('/r', 're-rendered')).toEqual({ next: null })
  })
})
