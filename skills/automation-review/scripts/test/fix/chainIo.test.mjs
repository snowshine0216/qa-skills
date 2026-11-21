// Session D's deterministic part, run by the scheduler (SPEC-actions "Clarified in F5"): the qa-wdio-fix-jobs
// approved-draft verbs for the case (a fake run.sh through the AUTOMATION_REVIEW_TEST_FIX_RUN_SH seam, honoured under
// AUTOMATION_REVIEW_TEST_SEAMS=1 only) and the recorded ending through the real fix-record (a fake gh on PATH).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { finishFix, prepareFix, settleFix } from '../../lib/fix/chainIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { fakeFixRunSh, fixVerbs } from './fakeFixRunSh.mjs'
import { fakeGh } from './fakeGh.mjs'
import { plantFixable, runFolder } from './readyFixture.mjs'

let root
let ctx
let caseId
const NOW = new Date('2026-11-20T06:00:00Z')
const since = '2026-11-20T05:00:00Z'
const verbs = () => fixVerbs(join(root, 'fake'))
const result = () => JSON.parse(readFileSync(join(runFolder(root, 'afternoon', '2026-11-18'), 'handoff', 'fix', `${slug(caseId)}.result.json`), 'utf8'))
const withEnv = (extra) => ({ ...ctx, env: { ...ctx.env, ...extra }, deps: { ...ctx.deps, env: { ...ctx.env, ...extra } } })

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-chain-')))
  caseId = plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
  const plan = join(fixDirOf(runFolder(root, 'afternoon', '2026-11-18'), caseId), 'work', 'fix_plan.json')
  mkdirSync(join(plan, '..'), { recursive: true })
  writeFileSync(plan, JSON.stringify({ authorization: { spec_paths: ['tests/wdio/specs/library/home.spec.js'] }, proposals: [] }))
  const env = {
    ...fakeGh(join(root, 'fake'), { FAKE_GH_HEAD: 'areview/afternoon/LibraryHome-TC76714' }),
    ...fakeFixRunSh(join(root, 'fake')), QA_SKILLS_MAIN_ROOT: root,
  }
  ctx = { dataRoot: root, env, deps: { env, now: () => NOW, profilesDir: PROFILES_DIR } }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('finishFix', () => {
  it('runs validate → candidate → local-run → publish for the case (session case set), then records the draft PR', async () => {
    expect(await finishFix(ctx, caseId, { sessionExit: '0', since })).toMatchObject({ exitCode: 0, status: 'draft-pr' })
    expect(verbs()).toEqual([['validate', caseId], ['candidate', caseId], ['local-run', caseId], ['publish', caseId]])
    expect(result()).toMatchObject({ status: 'draft-pr', pr: 'https://github.com/mstr-kiai/web-dossier/pull/77' })
  })

  it('a proposal-only candidate stops the chain and is recorded with its reason', async () => {
    expect(await finishFix(withEnv({ FAKE_CANDIDATE: 'proposal' }), caseId, { sessionExit: '0', since })).toMatchObject({ exitCode: 0, status: 'proposal-only' })
    expect(verbs().map((v) => v[0])).toEqual(['validate', 'candidate'])
    expect(result()).toMatchObject({ status: 'proposal-only', reason: 'the safety scan flagged retry_added' })
  })

  it('a session that timed out runs no verb, records "session ended without a result (timeout)", exit 1', async () => {
    expect(await finishFix(ctx, caseId, { sessionExit: 'timeout', since })).toMatchObject({ exitCode: 1, status: 'failed' })
    expect(verbs()).toEqual([])
    expect(result()).toMatchObject({ status: 'failed', reason: 'session ended without a result (timeout)' })
  })

  it('a verb that breaks (usage, no JSON) is recorded failed with its exit and message', async () => {
    await finishFix(withEnv({ FAKE_PUBLISH: 'garbage' }), caseId, { sessionExit: '0', since })
    expect(result()).toMatchObject({ status: 'failed', reason: 'publish: exit 1 (Usage: nope)' })
  })

  it('ignores the fake run.sh without AUTOMATION_REVIEW_TEST_SEAMS=1 (the real qa-wdio-fix-jobs verbs run)', async () => {
    await finishFix(withEnv({ AUTOMATION_REVIEW_TEST_SEAMS: '' }), caseId, { sessionExit: '0', since })
    expect(verbs()).toEqual([])
    expect(result()).toMatchObject({ status: 'failed', reason: expect.stringMatching(/^validate: /) })
  })
})

describe('prepareFix and settleFix', () => {
  it('a failed worktree records the case failed; a good one writes the public case view', async () => {
    expect(await prepareFix(withEnv({ FAKE_WORKTREE: 'fail' }), caseId)).toMatchObject({ exitCode: 1, status: 'failed' })
    expect(result()).toMatchObject({ status: 'failed', reason: 'worktree: git failed: no origin' })
    const other = plantFixable(root, { date: '2026-11-18', tc: 'TC2', approvedAt: '2026-11-19T10:00:00Z' })
    expect(await prepareFix(ctx, other)).toMatchObject({ exitCode: 0 })
    const view = JSON.parse(readFileSync(join(fixDirOf(runFolder(root, 'afternoon', '2026-11-18'), other), 'work', 'case.public.json'), 'utf8'))
    expect(view).toMatchObject({ caseId: other, job: 'LibraryHome' })
  })

  it('the public case view\'s hand is the newest hand result of the TC (verdict, when, notes), not the stale case file\'s', async () => {
    const later = runFolder(root, 'afternoon', '2026-11-19')
    const laterCase = caseId.replace('2026-11-18', '2026-11-19')
    mkdirSync(join(later, 'hand'), { recursive: true })
    writeFileSync(join(later, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'afternoon:2026-11-19', hand: { results: [
      { caseId: laterCase, slug: slug(laterCase), siblings: [{ caseId }], verdict: 'FAIL SCRIPT', when: '2026-11-19', notes: 'the close button moved', status: 'checked' },
    ] } }))
    writeFileSync(join(later, 'hand', `${slug(laterCase)}.json`), JSON.stringify({ kind: 'HandResult', caseId: laterCase, verdict: 'FAIL SCRIPT' }))
    expect(await prepareFix(ctx, caseId)).toMatchObject({ exitCode: 0 })
    const view = JSON.parse(readFileSync(join(fixDirOf(runFolder(root, 'afternoon', '2026-11-18'), caseId), 'work', 'case.public.json'), 'utf8'))
    expect(view.hand).toMatchObject({ verdict: 'FAIL SCRIPT', when: '2026-11-19', notes: 'the close button moved', source: 'hand-check', runId: 'afternoon:2026-11-19' })
  })

  it('settleFix records failed only when no result is newer than the session start', async () => {
    expect(await settleFix(ctx, caseId, { since, reason: 'fix chain timed out' })).toMatchObject({ exitCode: 1, status: 'failed' })
    expect(result()).toMatchObject({ status: 'failed', reason: 'fix chain timed out' })
    expect(await settleFix(ctx, caseId, { since, reason: 'again' })).toMatchObject({ exitCode: 0, status: 'settled-already' })
  })
})
