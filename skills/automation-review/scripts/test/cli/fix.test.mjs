// `run.sh fix` and `run.sh fix-resume` (SPEC-actions F5 as amended 2026-11-21, owner decision: a fix runs from any
// session, any time) end to end on a pipeline run whose SCRIPT case the owner approved for a fix. The qa-wdio-fix-jobs
// verbs are a fake run.sh (AUTOMATION_REVIEW_TEST_FIX_RUN_SH, honoured under AUTOMATION_REVIEW_TEST_SEAMS=1 only) and
// gh a fake first on PATH: no worktree, Jenkins or GitHub is reached.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { main } from '../../run.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { fixCommand } from '../../lib/cli/fix.mjs'
import { fixResumeCommand } from '../../lib/cli/fixResume.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { FAKE_PR, fakeFixRunSh, fixVerbs } from '../fix/fakeFixRunSh.mjs'
import { fakeGh } from '../fix/fakeGh.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXABLE = 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'
const SLUG = slug(FIXABLE)
const BRANCH = 'areview/reporteditor/LibraryWeb_Report_DerivedElements-BCIN-152_02'

let root
let dir
let fake
let profilesDir
const readText = (path) => readFileSync(path, 'utf8')
const readJson = (path) => JSON.parse(readText(path))
const fixDir = () => join(dir, 'handoff', 'fix', SLUG)
const manifestPath = () => join(fixDir(), 'manifest.json')
const planPath = () => join(fixDir(), 'work', 'fix_plan.json')
const resultFile = () => join(dir, 'handoff', 'fix', `${SLUG}.result.json`)
const verbs = () => fixVerbs(fake).map(([verb]) => verb)
const rowOf = (tc) => readText(join(dir, 'report.html')).split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))

const deps = (behaviour = {}) => {
  const base = pipelineDeps(root)
  return {
    ...base, packPath: join(root, 'pack.json'), profilesDir, now: () => new Date('2026-11-19T07:00:00Z'),
    env: { ...base.env, ...fakeGh(fake, { FAKE_GH_HEAD: BRANCH }), ...fakeFixRunSh(fake), ...behaviour },
  }
}
const fix = (behaviour, caseId = FIXABLE) => fixCommand(['--run', dir, '--case', caseId], deps(behaviour))
const resume = (extra = [], behaviour = {}) => fixResumeCommand(['--run', dir, '--case', FIXABLE, ...extra], deps(behaviour))
const approveFix = () => approveCommand(['--run', dir, '--case', FIXABLE, '--for', 'fix', '--note', 'fix it'], { ...pipelineDeps(root), packPath: join(root, 'pack.json'), profilesDir, now: () => new Date('2026-11-19T06:00:00Z') })
const writePlan = () => writeFileSync(planPath(), JSON.stringify({ authorization: { spec_paths: ['tests/wdio/specs/report/derived.spec.js'] }, proposals: [] }))

const writeProfile = (fixPolicy) => {
  profilesDir = join(root, 'profiles')
  mkdirSync(profilesDir, { recursive: true })
  const profile = readJson(join(PROFILES_DIR, 'reporteditor.json'))
  writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, handoff: { ...profile.handoff, fix: fixPolicy } }))
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-cli-')))
  fake = join(root, 'fake')
  writeProfile({ mode: 'approved-draft', maxPerRun: 3 })
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root), profilesDir })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('run.sh fix: refusals (exit 1, nothing run or written)', () => {
  it('a case that is not approved for a fix', async () => {
    expect(await fix()).toMatchObject({ exitCode: 1, command: 'fix', error: 'NOT_APPROVED', actionState: 'awaiting-approval' })
    expect(verbs()).toEqual([])
    expect(existsSync(fixDir())).toBe(false)
  })

  it('a plan-only profile (a person runs the fix)', async () => {
    await approveFix()
    writeProfile({ mode: 'plan-only', maxPerRun: 3 })
    expect(await fix()).toMatchObject({ exitCode: 1, command: 'fix', error: 'FIX_MODE_PLAN_ONLY' })
    expect(verbs()).toEqual([])
    expect(existsSync(fixDir())).toBe(false)
  })

  it('an unknown case, or a case of another run', async () => {
    await approveFix()
    expect(await fix({}, 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:NOPE_1')).toMatchObject({ exitCode: 1, command: 'fix', error: 'CASE_NOT_FOUND' })
    expect(await fix({}, 'reporteditor:2026-11-17:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02')).toMatchObject({ exitCode: 1, command: 'fix', error: 'CASE_NOT_IN_RUN' })
    expect(verbs()).toEqual([])
  })
})

describe('run.sh fix: an approved case', () => {
  it('prepares the worktree, writes the one-request manifest and the start stamp, stops for dispatch', async () => {
    await approveFix()
    const out = await fix()
    expect(out).toMatchObject({ exitCode: 0, command: 'fix', caseId: FIXABLE, spawnManifest: manifestPath(), startedAt: '2026-11-19T07:00:00Z' })
    expect(out.resume).toBe(`bash skills/automation-review/scripts/run.sh fix-resume --run ${dir} --case ${FIXABLE}`)
    expect(fixVerbs(fake)).toEqual([['worktree', FIXABLE]])
    const manifest = readJson(manifestPath())
    expect(manifest).toMatchObject({ kind: 'FixManifest', stage: 'fix', caseId: FIXABLE, resume: out.resume })
    expect(manifest.requests).toHaveLength(1)
    const { dispatch } = manifest.requests[0]
    expect(dispatch).toMatchObject({ agentName: 'automation-review-fix', args: { label: `fix:${SLUG}`, output_file: planPath() } })
    expect(dispatch.args.task).toContain(FIXABLE)
    expect(dispatch.args.task).toContain(join(root, 'output/automation-review/fix-worktrees/reporteditor/LibraryWeb_Report_DerivedElements-BCIN-152_02'))
    expect(dispatch.args.task).toContain('FIX-RESULT: fix=<planned|proposals-only>')
    expect(dispatch.args.task).not.toContain('scheduled.sh')
    expect(dispatch.args.task).toContain('\n- hand evidence: none\n')
    expect(dispatch.args.task).not.toMatch(/\{\{[A-Z_]+\}\}/)
    expect(readJson(join(fixDir(), 'work', 'case.public.json'))).toMatchObject({ caseId: FIXABLE })
    expect(readJson(join(fixDir(), 'fix-session.json'))).toMatchObject({ caseId: FIXABLE, startedAt: '2026-11-19T07:00:00Z' })
    expect(existsSync(resultFile())).toBe(false)
  })

  it('prints the JSON line, then SPAWN_MANIFEST: <abs path> and RESUME: <command> (run.mjs main)', async () => {
    await approveFix()
    const lines = []
    expect(await main(['fix', '--run', dir, '--case', FIXABLE], deps(), (s) => lines.push(s))).toBe(0)
    const [json, spawn, resumeLine] = lines.join('').trim().split('\n')
    expect(JSON.parse(json)).toMatchObject({ apiVersion: 'automation-review/v1', exitCode: 0, command: 'fix' })
    expect(spawn).toBe(`SPAWN_MANIFEST: ${manifestPath()}`)
    expect(resumeLine).toBe(`RESUME: bash skills/automation-review/scripts/run.sh fix-resume --run ${dir} --case ${FIXABLE}`)
  })

  it('a failed worktree records the case failed (no manifest), exit 1', async () => {
    await approveFix()
    expect(await fix({ FAKE_WORKTREE: 'fail' })).toMatchObject({ exitCode: 1, command: 'fix', error: 'PREPARE_FAILED', status: 'failed' })
    expect(existsSync(manifestPath())).toBe(false)
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: 'worktree: git failed: no origin' })
  })
})

describe('run.sh fix-resume', () => {
  it('before run.sh fix: exit 1 NOT_STARTED, nothing run', async () => {
    await approveFix()
    expect(await resume()).toMatchObject({ exitCode: 1, command: 'fix-resume', error: 'NOT_STARTED' })
    expect(verbs()).toEqual([])
  })

  it('no fix plan yet: exit 1 OUTPUTS_MISSING (dispatch first), nothing run or recorded', async () => {
    await approveFix()
    await fix()
    expect(await resume()).toMatchObject({ exitCode: 1, command: 'fix-resume', error: 'OUTPUTS_MISSING', manifest: manifestPath() })
    expect(verbs()).toEqual(['worktree'])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('a plan older than this fix start (an earlier attempt) is not this dispatch\'s output', async () => {
    await approveFix()
    await fix()
    writePlan()
    utimesSync(planPath(), new Date('2026-11-01T00:00:00Z'), new Date('2026-11-01T00:00:00Z'))
    expect(await resume()).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING' })
  })

  it('--finalize without a plan records failed ("no fix output") like a session that ended without a result', async () => {
    await approveFix()
    await fix()
    expect(await resume(['--finalize'])).toMatchObject({ exitCode: 0, command: 'fix-resume', status: 'failed', reason: 'session ended without a result (no fix output)' })
    expect(verbs()).toEqual(['worktree'])
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: 'session ended without a result (no fix output)' })
  })

  it('with the plan: validate → candidate → local-run → publish, the draft PR recorded, re-rendered and published', async () => {
    await approveFix()
    await fix()
    writePlan()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 0, command: 'fix-resume', caseId: FIXABLE, status: 'draft-pr', pr: FAKE_PR, publish: { action: expect.stringMatching(/^(replaced|written|unchanged)$/) } })
    expect(verbs()).toEqual(['worktree', 'validate', 'candidate', 'local-run', 'publish'])
    expect(fixVerbs(fake).every(([, sessionCase]) => sessionCase === FIXABLE)).toBe(true)
    expect(readJson(resultFile())).toMatchObject({ status: 'draft-pr', pr: FAKE_PR })
    expect(rowOf('BCIN-152_02')).toMatch(/draft PR #77/)
    expect(readText(join(root, 'publish', 'areview-reporteditor-2026-11-18.html'))).toBe(readText(join(dir, 'report.html')))
    expect(readJson(join(dir, 'run.json')).publish).toMatchObject({ sha256: expect.any(String) })
  })

  it('a proposal-only candidate: status proposal-only with the reason', async () => {
    await approveFix()
    await fix()
    writePlan()
    expect(await resume([], { FAKE_CANDIDATE: 'proposal' })).toMatchObject({ exitCode: 0, status: 'proposal-only', reason: 'the safety scan flagged retry_added' })
    expect(verbs()).toEqual(['worktree', 'validate', 'candidate'])
  })

  it('an ending already recorded for this fix is reported again, nothing re-run', async () => {
    await approveFix()
    await fix()
    writePlan()
    await resume()
    expect(await resume()).toMatchObject({ exitCode: 0, status: 'draft-pr', pr: FAKE_PR, noop: true })
    expect(verbs()).toEqual(['worktree', 'validate', 'candidate', 'local-run', 'publish'])
  })
})
