// `run.sh fix-record` (SPEC-actions F5) end to end on a pipeline run whose SCRIPT case the owner approved for
// a fix, with a fake gh first on PATH (GitHub is never reached).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug, validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { fixRecordCommand } from '../../lib/cli/fixRecord.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { fakeGh, ghCalls } from '../fix/fakeGh.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXABLE = 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'
const SLUG = slug(FIXABLE)
const BRANCH = 'areview/reporteditor/LibraryWeb_Report_DerivedElements-BCIN-152_02'
const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'

let root
let dir
let fake
let profilesDir
let planPath
const readText = (path) => readFileSync(path, 'utf8')
const readJson = (path) => JSON.parse(readText(path))
const baseDeps = () => ({ ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'), profilesDir })
const deps = (behaviour = {}) => {
  const base = baseDeps()
  return { ...base, env: { ...base.env, ...fakeGh(fake, { FAKE_GH_HEAD: BRANCH, ...behaviour }) }, now: () => new Date('2026-11-19T07:00:00Z') }
}
const record = (extra, behaviour) => fixRecordCommand(['--run', dir, '--case', FIXABLE, ...extra], deps(behaviour))
const draft = (behaviour, extra = []) => record(['--pr', PR, '--plan', planPath, '--ci-build', 'https://ci.example/job/J/812/', ...extra], behaviour)
const outcomes = () => (existsSync(outcomesPath(root)) ? readText(outcomesPath(root)).trim().split('\n').map((l) => JSON.parse(l)) : [])
const opened = () => outcomes().filter((o) => o.event === 'fix-opened')
const resultFile = () => join(dir, 'handoff', 'fix', `${SLUG}.result.json`)
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const copyPath = () => join(root, 'publish', 'areview-reporteditor-2026-11-18.html')
const rowOf = (tc) => readText(join(dir, 'report.html')).split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))

const writeProfile = (fix) => {
  profilesDir = join(root, 'profiles')
  mkdirSync(profilesDir, { recursive: true })
  const profile = readJson(join(PROFILES_DIR, 'reporteditor.json'))
  writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, handoff: { ...profile.handoff, fix } }))
}

const approveFix = () => approveCommand(['--run', dir, '--case', FIXABLE, '--for', 'fix', '--note', 'fix it'], baseDeps())

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-record-')))
  fake = join(root, 'fake')
  writeProfile({ mode: 'approved-draft', maxPerRun: 3 })
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root), profilesDir })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  planPath = join(dir, 'handoff', 'fix', SLUG, 'work', 'fix_plan.json')
  mkdirSync(join(dir, 'handoff', 'fix', SLUG, 'work'), { recursive: true })
  writeFileSync(planPath, JSON.stringify({ authorization: { spec_paths: ['tests/wdio/specs/report/derived.spec.js'] }, proposals: [{ kind: 'assertion', summary: 'expect the new element count' }] }))
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('run.sh fix-record --pr', () => {
  it('a draft PR of the fix branch → fix-opened (settles the case), result draft-pr, report re-rendered', async () => {
    expect((await approveFix()).exitCode).toBe(0)
    const out = await draft()
    expect(out).toMatchObject({ exitCode: 0, command: 'fix-record', caseId: FIXABLE, status: 'draft-pr', pr: PR, resultPath: `handoff/fix/${SLUG}.result.json` })
    expect(ghCalls(fake)).toEqual([['pr', 'view', PR, '--json', 'isDraft,url,headRefName']])
    const [event] = opened()
    expect(validateOutcome(event).ok).toBe(true)
    expect(event).toMatchObject({
      settles: FIXABLE, caseKey: FIXABLE.slice('reporteditor:2026-11-18:'.length), source: { kind: 'areview-fix' },
      value: { pr: PR, branch: BRANCH, repo: 'web-dossier', specs: ['tests/wdio/specs/report/derived.spec.js'], ciBuild: 'https://ci.example/job/J/812/', proposals: [{ kind: 'assertion', summary: 'expect the new element count' }], draft: true },
    })
    expect(readJson(resultFile())).toMatchObject({ status: 'draft-pr', pr: PR, at: '2026-11-19T07:00:00Z' })
    expect(rowOf('BCIN-152_02')).toMatch(/fix: <a [^>]*href="https:\/\/github.com\/mstr-kiai\/web-dossier\/pull\/567"[^>]*>draft PR #567<\/a>/)
  })

  it('refreshes the publish copy from the re-rendered page (#1266)', async () => {
    await approveFix()
    const out = await draft()
    expect(out).toMatchObject({ exitCode: 0, status: 'draft-pr', publish: { path: copyPath(), action: 'replaced', sha256: sha(join(dir, 'report.html')) } })
    expect(sha(copyPath())).toBe(sha(join(dir, 'report.html')))
  })

  it('a publish that cannot be written: exit 2 PUBLISH_FAILED, the result, the outcome and the new page kept (#1266)', async () => {
    await approveFix()
    const blocker = join(root, 'not-a-folder')
    writeFileSync(blocker, 'x')
    const base = deps()
    const out = await fixRecordCommand(['--run', dir, '--case', FIXABLE, '--pr', PR, '--plan', planPath], { ...base, env: { ...base.env, AUTOMATION_REVIEW_PUBLISH_DIR: blocker } })
    expect(out).toMatchObject({ exitCode: 2, error: 'PUBLISH_FAILED', status: 'draft-pr', render: { action: 'versioned' }, publish: { action: 'failed' } })
    expect(readJson(resultFile())).toMatchObject({ status: 'draft-pr', pr: PR })
    expect(opened()).toHaveLength(1)
    expect(rowOf('BCIN-152_02')).toContain('draft PR #567')
  })

  it('refuses a PR that is not a draft: nothing written', async () => {
    await approveFix()
    expect(await draft({ FAKE_GH_DRAFT: 'false' })).toMatchObject({ exitCode: 1, error: 'NOT_DRAFT' })
    expect(opened()).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('refuses a PR of another branch, a non-web-dossier or non-github URL (gh not asked for the URL refusals)', async () => {
    await approveFix()
    expect(await draft({ FAKE_GH_HEAD: 'm2021' })).toMatchObject({ exitCode: 1, error: 'BAD_BRANCH' })
    const before = ghCalls(fake).length
    expect(await record(['--pr', 'https://github.com/mstr-kiai/qa-skills/pull/1', '--plan', planPath])).toMatchObject({ exitCode: 1, error: 'BAD_PR' })
    expect(await record(['--pr', 'https://ghe.example.com/mstr-kiai/web-dossier/pull/1', '--plan', planPath])).toMatchObject({ exitCode: 1, error: 'BAD_PR' })
    expect(ghCalls(fake)).toHaveLength(before)
    expect(opened()).toEqual([])
  })

  it('refuses a case that is not approved for a fix: nothing written, gh not asked', async () => {
    expect(await draft()).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'awaiting-approval' })
    expect(ghCalls(fake)).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('attack: a plan outside the case\'s derived fix folder is BAD_PLAN (gh not asked, nothing written)', async () => {
    await approveFix()
    const elsewhere = join(root, 'elsewhere', 'work', 'fix_plan.json')
    mkdirSync(join(elsewhere, '..'), { recursive: true })
    writeFileSync(elsewhere, readFileSync(planPath))
    expect(await record(['--pr', PR, '--plan', elsewhere])).toMatchObject({ exitCode: 1, error: 'BAD_PLAN', message: expect.stringMatching(/handoff\/fix\//) })
    expect(await record(['--status', 'failed', '--reason', 'x', '--plan', elsewhere])).toMatchObject({ exitCode: 1, error: 'BAD_PLAN' })
    expect(ghCalls(fake)).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('gh failing is exit 2 GH_FAILED with nothing written; an unreadable plan is BAD_PLAN', async () => {
    await approveFix()
    expect(await draft({ FAKE_GH: 'fail' })).toMatchObject({ exitCode: 2, error: 'GH_FAILED' })
    writeFileSync(planPath, '{')
    expect(await draft()).toMatchObject({ exitCode: 1, error: 'BAD_PLAN' })
    expect(opened()).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('the outcome cannot be appended: the result still says draft-pr, the case is settled (reviewer #5)', async () => {
    await approveFix()
    writeFileSync(outcomesPath(root), '')
    chmodSync(outcomesPath(root), 0o444)
    const out = await draft()
    chmodSync(outcomesPath(root), 0o644)
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTCOME_NOT_RECORDED', status: 'draft-pr', pr: PR })
    expect(readJson(resultFile())).toMatchObject({ status: 'draft-pr', pr: PR, reason: expect.stringMatching(/^outcome not recorded/) })
    expect(await record(['--check'])).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'draft-pr' })
  })

  it('a case already recorded draft-pr is not approved any more: a second record is refused', async () => {
    await approveFix()
    await draft()
    expect(await draft()).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'draft-pr' })
    expect(opened()).toHaveLength(1)
  })
})

describe('run.sh fix-record --status', () => {
  it('proposal-only: the result file with the plan and its proposals, no outcome; the report shows it', async () => {
    await approveFix()
    const out = await record(['--status', 'proposal-only', '--reason', 'the safety scan flagged timeout_increased', '--plan', planPath])
    expect(out).toMatchObject({ exitCode: 0, status: 'proposal-only' })
    expect(readJson(resultFile())).toEqual({
      status: 'proposal-only', reason: 'the safety scan flagged timeout_increased', at: '2026-11-19T07:00:00Z',
      plan: `handoff/fix/${SLUG}/work/fix_plan.json`, proposals: [{ kind: 'assertion', summary: 'expect the new element count' }],
    })
    expect(outcomes()).toEqual([])
    expect(rowOf('BCIN-152_02')).toMatch(/fix: proposals only/)
    expect(ghCalls(fake)).toEqual([])
  })

  it('failed: the result file with the reason; approving again makes the case approved (retry)', async () => {
    await approveFix()
    expect(await record(['--status', 'failed', '--reason', 'local headless run 2 red'])).toMatchObject({ exitCode: 0, status: 'failed' })
    expect(readJson(resultFile())).toEqual({ status: 'failed', reason: 'local headless run 2 red', at: '2026-11-19T07:00:00Z' })
    expect(await record(['--check'])).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'failed' })
  })
})

describe('run.sh fix-record under a scheduled session', () => {
  it('attack: any case other than the session case is refused (AUTOMATION_REVIEW_SESSION_CASE), nothing written', async () => {
    await approveFix()
    expect(await draft({ AUTOMATION_REVIEW_SESSION_CASE: 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_03' }))
      .toMatchObject({ exitCode: 1, error: 'SESSION_CASE' })
    expect(ghCalls(fake)).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })
})

describe('run.sh fix-record --check', () => {
  it('exit 0 only for an approved case in an approved-draft profile; writes nothing', async () => {
    expect(await record(['--check'])).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED' })
    await approveFix()
    expect(await record(['--check'])).toMatchObject({ exitCode: 0, caseId: FIXABLE, fixState: 'approved', approvedAt: expect.any(String) })
    expect(existsSync(resultFile())).toBe(false)
    writeProfile({ mode: 'plan-only', maxPerRun: 3 })
    expect(await record(['--check'])).toMatchObject({ exitCode: 1, error: 'FIX_MODE_PLAN_ONLY' })
  })
})
