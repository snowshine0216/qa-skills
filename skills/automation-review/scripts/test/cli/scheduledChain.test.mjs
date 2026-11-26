// The fix chain verbs of scheduled.mjs stamp the fix window (SPEC-verify-areview-cost D5): prepare-fix starts
// automation-review-fix in handoff/fix/<slug>/receipts/, finish-fix and settle-fix end it. A refused case is not
// stamped; a stamp failure is a `warnings` entry on the one JSON line, never a changed exit code.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { scheduledMain } from '../../lib/cli/scheduled.mjs'
import { FIX_SKILL } from '../../lib/io/stampIo.mjs'
import { FAKE_RUN_SH } from '../fix/fakeFixRunSh.mjs'
import { plantFixable, runFolder } from '../fix/readyFixture.mjs'

let root
let out
let calls
let caseId
let fixDir
const since = '2026-11-20T05:00:00Z'

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-chain-stamps-')))
  caseId = plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
  fixDir = fixDirOf(runFolder(root, 'customapp', '2026-11-18'), caseId)
  mkdirSync(join(root, 'fake'), { recursive: true })
  writeFileSync(join(root, 'fake', 'run.sh'), FAKE_RUN_SH)
  chmodSync(join(root, 'fake', 'run.sh'), 0o755)
  out = []
  calls = []
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const okStamp = { stamp: async (a) => { calls.push(a); return { ok: true } }, hasSessionStamp: () => false }
const failingStamp = { stamp: async ({ phase }) => ({ ok: false, warning: `stamp ${phase}: session id must be 1-128 characters of [A-Za-z0-9._-]` }), hasSessionStamp: () => false }
const deps = (stampIo, extra = {}) => ({
  env: { ...extra, QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_TEST_SEAMS: '1', AUTOMATION_REVIEW_TEST_FIX_RUN_SH: join(root, 'fake', 'run.sh'), FAKE_DIR: join(root, 'fake') },
  now: () => new Date('2026-11-20T06:00:00Z'), write: (s) => out.push(s), writeErr: () => {}, stampIo,
})
const call = (argv, stampIo = okStamp, extra) => scheduledMain([...argv, '--profile', 'customapp'], deps(stampIo, extra))
const line = () => JSON.parse(out.at(-1))

describe('prepare-fix', () => {
  it('stamps automation-review-fix start in the fix folder (receipts/ created) before the worktree', async () => {
    expect(await call(['prepare-fix', '--case', caseId])).toBe(0)
    expect(line()).toMatchObject({ verb: 'prepare-fix', caseId, exitCode: 0, status: 'ready' })
    expect(line().warnings).toBeUndefined()
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'start' }])
    expect(existsSync(join(fixDir, 'receipts'))).toBe(true)
  })

  // qa-wdio-fix-jobs (T11) stamps and traces into the fix folder in --case mode only when it already exists.
  it('the fix folder and its receipts/ exist before the worktree verb runs, even with a failing stamp', async () => {
    expect(existsSync(fixDir)).toBe(false)
    expect(await call(['prepare-fix', '--case', caseId], failingStamp, { FAKE_PROBE_DIR: join(fixDir, 'receipts') })).toBe(0)
    expect(readFileSync(join(root, 'fake', 'probe-worktree'), 'utf8').trim()).toBe('yes')
  })

  it('a refused worktree stamps the end too, so the fix window closes', async () => {
    expect(await call(['prepare-fix', '--case', caseId], okStamp, { FAKE_WORKTREE: 'fail' })).toBe(1)
    expect(line()).toMatchObject({ verb: 'prepare-fix', caseId, exitCode: 1, status: 'failed' })
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'start' }, { skill: FIX_SKILL, runDir: fixDir, phase: 'end' }])
  })

  it('a prepare that throws stamps the end too, and the error is rethrown', async () => {
    mkdirSync(fixDir, { recursive: true })
    writeFileSync(join(fixDir, 'work'), 'a file where the work folder belongs')
    await expect(call(['prepare-fix', '--case', caseId])).rejects.toThrow()
    expect(calls.map((c) => c.phase)).toEqual(['start', 'end'])
  })

  it('a case not in fixReady is refused and not stamped', async () => {
    const other = plantFixable(root, { date: '2026-11-18', tc: 'TC2' })
    expect(await call(['prepare-fix', '--case', other])).toBe(1)
    expect(line()).toMatchObject({ error: 'REFUSED' })
    expect(calls).toEqual([])
  })

  it('a failed stamp is a warning on the line; the verb and its exit code are unchanged', async () => {
    await call(['prepare-fix', '--case', caseId], failingStamp)
    expect(out).toHaveLength(1)
    expect(line()).toMatchObject({ exitCode: 0, status: 'ready', warnings: ['stamp start: session id must be 1-128 characters of [A-Za-z0-9._-]'] })
  })
})

describe('finish-fix and settle-fix', () => {
  it('finish-fix stamps automation-review-fix end in the fix folder after the chain', async () => {
    expect(await call(['finish-fix', '--case', caseId, '--started-at', since, '--session-exit', 'timeout'])).toBe(1)
    expect(line()).toMatchObject({ verb: 'finish-fix', caseId, status: 'failed' })
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'end' }])
  })

  it('settle-fix stamps the end too; a failed stamp is a warning only', async () => {
    expect(await call(['settle-fix', '--case', caseId, '--started-at', since, '--reason', 'fix chain timed out'])).toBe(1)
    expect(calls).toEqual([{ skill: FIX_SKILL, runDir: fixDir, phase: 'end' }])
    expect(await call(['settle-fix', '--case', caseId, '--started-at', since, '--reason', 'again'], failingStamp)).toBe(0)
    expect(line()).toMatchObject({ verb: 'settle-fix', status: 'settled-already', warnings: ['stamp end: session id must be 1-128 characters of [A-Za-z0-9._-]'] })
  })

  it('a case of another profile is refused and not stamped', async () => {
    expect(await call(['finish-fix', '--case', 'morning:2026-11-18:wdio-jenkins:LibraryHome:TC1', '--started-at', since, '--session-exit', '0'])).toBe(1)
    expect(await call(['settle-fix', '--case', 'morning:2026-11-18:wdio-jenkins:LibraryHome:TC1', '--started-at', since, '--reason', 'x'])).toBe(1)
    expect(calls).toEqual([])
  })
})
