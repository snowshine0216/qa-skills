// readFixContext (SPEC-actions "Clarified in F5"): everything an unattended fix acts on derived in code from the
// caseId and the data root (QA_SKILLS_MAIN_ROOT only): the run folder (must be the data root's folder of the run),
// the fix run folder, worktree, branch, the profile's test repo (realpath), base branch and CI, the case's job,
// build and redacted console. Attack tests: a caseId of a run the data root does not hold, a run.json naming
// another run, and AUTOMATION_REVIEW_SESSION_CASE naming another case are refused.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFixContext } from '../fixContextIo.mjs'
import { slug } from '../ids.mjs'

const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654'
let root
let env
const runDir = () => join(root, 'output', 'automation-review', 'afternoon', '2026-11-19')

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'fix-context-')))
  mkdirSync(join(root, 'web-dossier'))
  mkdirSync(join(root, 'profiles'))
  writeFileSync(join(root, 'profiles', 'afternoon.json'), JSON.stringify({ id: 'afternoon', ci: 'web_dossier_ci', testRepo: { path: join(root, 'web-dossier'), branch: 'm2021' } }))
  mkdirSync(join(runDir(), 'cases'), { recursive: true })
  writeFileSync(join(runDir(), 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'afternoon:2026-11-19', profile: 'afternoon' }))
  writeFileSync(join(runDir(), 'cases', `${slug(CASE)}.json`), JSON.stringify({ caseId: CASE, job: 'Menubar', build: { number: 812 } }))
  env = { QA_SKILLS_MAIN_ROOT: root, AUTOMATION_REVIEW_TEST_SEAMS: '1', AUTOMATION_REVIEW_TEST_PROFILES_DIR: join(root, 'profiles') }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('readFixContext', () => {
  it('derives every value from the caseId, the data root and the profile', async () => {
    expect(await readFixContext({ caseId: CASE, env })).toEqual({
      ok: true,
      context: {
        dataRoot: root, caseId: CASE, caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', job: 'Menubar', build: 812,
        runId: 'afternoon:2026-11-19', profileId: 'afternoon', runDir: runDir(),
        fixDir: join(runDir(), 'handoff', 'fix', slug(CASE)),
        worktree: join(root, 'output', 'automation-review', 'fix-worktrees', 'afternoon', 'Menubar-TC85654'),
        pushRecord: join(root, 'output', 'automation-review', 'fix-worktrees', 'afternoon', 'Menubar-TC85654.push.json'),
        branch: 'areview/afternoon/Menubar-TC85654', repo: join(root, 'web-dossier'), baseBranch: 'm2021', base: 'origin/m2021', ci: 'web_dossier_ci',
        console: join(runDir(), 'evidence', '_consoles', 'Menubar_812.redacted.txt'),
      },
    })
  })

  it('refuses a run the data root does not hold, and a run.json naming another run', async () => {
    expect(await readFixContext({ caseId: 'afternoon:2026-11-18:wdio-jenkins:Menubar:TC85654', env })).toMatchObject({ ok: false, error: expect.stringMatching(/no run afternoon:2026-11-18/) })
    const run = JSON.parse(readFileSync(join(runDir(), 'run.json'), 'utf8'))
    writeFileSync(join(runDir(), 'run.json'), JSON.stringify({ ...run, runId: 'afternoon:2026-11-17' }))
    expect(await readFixContext({ caseId: CASE, env })).toMatchObject({ ok: false, error: expect.stringMatching(/no run afternoon:2026-11-19/) })
  })

  it('refuses another case than the session\'s (AUTOMATION_REVIEW_SESSION_CASE)', async () => {
    expect(await readFixContext({ caseId: CASE, env: { ...env, AUTOMATION_REVIEW_SESSION_CASE: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC1' } }))
      .toMatchObject({ ok: false, error: expect.stringMatching(/session case/) })
  })

  it('ignores the test profiles folder unless AUTOMATION_REVIEW_TEST_SEAMS=1 (the committed profile is used)', async () => {
    const out = await readFixContext({ caseId: CASE, env: { ...env, AUTOMATION_REVIEW_TEST_SEAMS: '' } })
    expect(out.ok ? out.context.repo : out.error).not.toBe(join(root, 'web-dossier'))
  })

  it('refuses a malformed caseId and a missing case file', async () => {
    expect(await readFixContext({ caseId: 'TC1', env })).toMatchObject({ ok: false, error: expect.stringMatching(/not a caseId/) })
    expect(await readFixContext({ caseId: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC9', env })).toMatchObject({ ok: false, error: expect.stringMatching(/no case/) })
  })
})
