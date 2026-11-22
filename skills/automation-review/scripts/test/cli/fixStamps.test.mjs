// `run.sh fix` / `run.sh fix-resume` stamp the fix window like prepare-fix / finish-fix (SPEC-verify-areview-cost D5):
// automation-review-fix in handoff/fix/<slug>/receipts/, started by `fix` (the folder exists before the worktree verb),
// ended when `fix-resume` finishes or settles (also when it throws) or when `fix` fails. The real stamp CLI writes the
// file; the qa-wdio-fix-jobs verbs are the fake run.sh and gh a fake on PATH.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { fixCommand } from '../../lib/cli/fix.mjs'
import { fixResumeCommand } from '../../lib/cli/fixResume.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { FIX_SKILL } from '../../lib/io/stampIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { fakeFixRunSh } from '../fix/fakeFixRunSh.mjs'
import { fakeGh } from '../fix/fakeGh.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXABLE = 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'
const BRANCH = 'areview/reporteditor/LibraryWeb_Report_DerivedElements-BCIN-152_02'
const SESSION = { CLAUDE_CODE_SESSION_ID: 'sess-fix' }

let root
let dir
let fake
let profilesDir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const fixDir = () => join(dir, 'handoff', 'fix', slug(FIXABLE))
const stampPath = () => join(fixDir(), 'receipts', 'session-claude-sess-fix.json')
const stampOf = () => readJson(stampPath())

const deps = (behaviour = {}, extra = {}) => {
  const base = pipelineDeps(root)
  return {
    ...base, packPath: join(root, 'pack.json'), profilesDir, now: () => new Date('2026-11-19T07:00:00Z'),
    env: { ...base.env, ...SESSION, ...fakeGh(fake, { FAKE_GH_HEAD: BRANCH }), ...fakeFixRunSh(fake), ...behaviour },
    ...extra,
  }
}
const fix = (behaviour) => fixCommand(['--run', dir, '--case', FIXABLE], deps(behaviour))
const resume = (extra = [], more = {}) => fixResumeCommand(['--run', dir, '--case', FIXABLE, ...extra], deps({}, more))
const approveFix = () => approveCommand(['--run', dir, '--case', FIXABLE, '--for', 'fix', '--note', 'fix it'], { ...pipelineDeps(root), packPath: join(root, 'pack.json'), profilesDir, now: () => new Date('2026-11-19T06:00:00Z') })
const writePlan = () => writeFileSync(join(fixDir(), 'work', 'fix_plan.json'), JSON.stringify({ authorization: { spec_paths: ['tests/wdio/specs/report/derived.spec.js'] }, proposals: [] }))

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-stamps-cli-')))
  fake = join(root, 'fake')
  profilesDir = join(root, 'profiles')
  mkdirSync(profilesDir, { recursive: true })
  const profile = readJson(join(PROFILES_DIR, 'reporteditor.json'))
  writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, handoff: { ...profile.handoff, fix: { mode: 'approved-draft', maxPerRun: 3 } } }))
  await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root), profilesDir })
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('run.sh fix stamps the fix window start', () => {
  it('creates handoff/fix/<slug>/receipts/ before the worktree verb and stamps automation-review-fix start', async () => {
    await approveFix()
    expect(await fix({ FAKE_PROBE_DIR: join(fixDir(), 'receipts') })).toMatchObject({ exitCode: 0, command: 'fix' })
    expect(readFileSync(join(fake, 'probe-worktree'), 'utf8').trim()).toBe('yes')
    expect(stampOf()).toMatchObject({ skill: FIX_SKILL, runtime: 'claude', sessionId: 'sess-fix', startedAt: expect.any(String), endedAt: null })
  })

  it('a refused case is not stamped', async () => {
    expect(await fix()).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED' })
    expect(existsSync(fixDir())).toBe(false)
  })

  it('a failed worktree stamps the end too, so the window closes', async () => {
    await approveFix()
    expect(await fix({ FAKE_WORKTREE: 'fail' })).toMatchObject({ exitCode: 1, error: 'PREPARE_FAILED' })
    expect(stampOf()).toMatchObject({ skill: FIX_SKILL, startedAt: expect.any(String), endedAt: expect.any(String) })
  })
})

describe('run.sh fix-resume stamps the fix window end', () => {
  it('after the chain with the plan', async () => {
    await approveFix()
    await fix()
    writePlan()
    expect(await resume()).toMatchObject({ exitCode: 0, status: 'draft-pr' })
    expect(stampOf()).toMatchObject({ skill: FIX_SKILL, startedAt: expect.any(String), endedAt: expect.any(String) })
  })

  it('after --finalize settles it failed', async () => {
    await approveFix()
    await fix()
    expect(await resume(['--finalize'])).toMatchObject({ exitCode: 0, status: 'failed' })
    expect(stampOf().endedAt).toEqual(expect.any(String))
  })

  it('a refusal (OUTPUTS_MISSING) leaves the window open', async () => {
    await approveFix()
    await fix()
    expect(await resume()).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING' })
    expect(stampOf().endedAt).toBeNull()
  })

  it('a chain that throws still stamps the end, and the error is rethrown', async () => {
    await approveFix()
    await fix()
    writePlan()
    const afterStateSaved = () => { throw new Error('crash after save') }
    await expect(resume([], { afterStateSaved })).rejects.toThrow('crash after save')
    expect(stampOf().endedAt).toEqual(expect.any(String))
  })
})
