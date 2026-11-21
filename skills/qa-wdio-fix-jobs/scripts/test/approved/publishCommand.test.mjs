// ADR 0055 / security audit: `run.sh publish --mode approved-draft --case <caseId>` (run by the scheduler): branch,
// base, CI label and job derived from the case; the approval check; the gate again; the CI parameters read BEFORE
// the push (no push without them); push with --force-with-lease to the fix ref only; a DRAFT PR in origin's own
// repository, checked to be a draft. Fakes for automation-review, git push, Jenkins and gh; the rest is real.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { candidate } from '../../lib/approved/candidateCommand.mjs'
import { publish } from '../../lib/approved/publishCommand.mjs'
import { SPEC } from '../validation/fixture.mjs'
import { BRANCH, createAreviewFixture, git, readJson, runApproved, writeAgentWork, writeJson } from './areviewFixture.mjs'

const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'
const BUDGET_MS = 60000
const roots = []

const prepared = async ({ edit, red = false, prose, proposals } = {}) => {
  const f = createAreviewFixture()
  roots.push(f.root)
  runApproved(f, 'worktree')
  writeAgentWork(f, { ...(edit ? { edit } : {}), ...(proposals ? { proposals } : {}) })
  if (prose) writeFileSync(join(f.fixDir, 'work', 'PR.md'), prose)
  await candidate({ caseId: f.caseId, env: f.env })
  const head = git(f.worktree, ['rev-parse', 'HEAD'])
  const run = (n) => ({ n, exitCode: red && n === 2 ? 1 : 0, green: !(red && n === 2), reason: red && n === 2 ? 'WDIO exited 1' : 'local-green', log: `work/local-run-${n}.log` })
  writeJson(join(f.fixDir, 'work', 'local_runs.json'), { candidateRevision: head, runs: red ? [run(1), run(2)] : [run(1), run(2), run(3)], green: !red })
  return { ...f, head }
}

const fakes = ({ approved = true, jobParameters = { Branch: 'm2021', tcList: '', ExtraArgs: '' }, isDraft = true, existing = [], created = PR, remote = 'git@github.com:mstr-kiai/web-dossier.git' } = {}) => {
  const calls = []
  const gitEnvs = []
  const record = (kind, args) => calls.push([kind, ...args])
  return {
    calls,
    gitEnvs,
    deps: {
      checkApproval: async ({ run, caseId }) => (record('approval', [run, caseId]), approved ? { ok: true } : { ok: false, reason: 'fix.state is draft-pr' }),
      git: async (cwd, args, env) => (record('git', args), gitEnvs.push(env), args.includes('remote') ? { ok: true, stdout: `${remote}\n` } : { ok: true, stdout: '' }),
      jenkins: async (ci, args) => {
        record('jenkins', [ci, ...args])
        if (args[0] === 'job') return { ok: true, json: { parameters: jobParameters } }
        if (args[0] === 'build') return { ok: true, json: { queueUrl: 'https://ci.example/queue/item/9/' } }
        return { ok: true, json: { executable: { url: 'https://ci.example/job/Menubar/812/' } } }
      },
      gh: async (args) => {
        record('gh', args)
        if (args[1] === 'list') return { ok: true, stdout: JSON.stringify(existing) }
        if (args[1] === 'create') return { ok: true, stdout: `${created}\n` }
        if (args[1] === 'view') return { ok: true, stdout: JSON.stringify({ isDraft, url: created, headRefName: BRANCH }) }
        return { ok: true, stdout: '' }
      },
    },
  }
}

const run = (f, deps) => publish({ caseId: f.caseId, env: f.env }, deps)
const ISOLATING = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null']
const pushes = (calls) => calls.filter((c) => c[0] === 'git' && c.includes('push'))
const kinds = (calls) => calls.map((c) => c[0])

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('publish --mode approved-draft --case', () => {
  it('ready: CI params read first, push with lease to the derived fix ref only, rerun on that branch, draft PR checked', async () => {
    const f = await prepared()
    const { deps, calls } = fakes()
    expect(await run(f, deps)).toMatchObject({ ok: true, status: 'draft-pr', pr: PR, branch: BRANCH, repo: 'web-dossier', specs: [SPEC], draft: true, ciBuild: 'https://ci.example/job/Menubar/812/', candidateRevision: f.head })
    expect(pushes(calls)).toEqual([['git', ...ISOLATING, 'push', '--no-verify', `--force-with-lease=refs/heads/${BRANCH}:`, 'origin', `HEAD:refs/heads/${BRANCH}`]])
    const order = calls.map((c) => `${c[0]}:${c[1] === 'web_dossier_ci' ? c[2] : c[0] === 'git' ? c[ISOLATING.length + 1] : c[1]}`)
    expect(order.indexOf('jenkins:job')).toBeLessThan(order.indexOf('git:push'))
    expect(calls.find((c) => c[0] === 'jenkins' && c[2] === 'build')).toEqual(['jenkins', 'web_dossier_ci', 'build', '--job', 'Menubar', '--params', JSON.stringify({ Branch: BRANCH, tcList: 'TC_FIX_01', ExtraArgs: '' })])
    expect(calls.find((c) => c[0] === 'gh' && c[2] === 'create')).toEqual(expect.arrayContaining(['--draft', '--repo', 'mstr-kiai/web-dossier', '--head', BRANCH, '--base', 'm2021']))
    expect(calls.some((c) => c.includes('merge') || c.includes('ready'))).toBe(false)
    expect(JSON.parse(readFileSync(f.pushRecordPath ?? join(f.root, 'output/automation-review/fix-worktrees/afternoon/Menubar-TC_FIX_01.push.json'), 'utf8'))).toMatchObject({ branch: BRANCH, sha: f.head })
  }, BUDGET_MS)

  // Checkpoint F H2(c): every git call runs against the recorded gitdir, never the worktree's .git pointer.
  it('remote get-url and push run with GIT_DIR / GIT_WORK_TREE from work/worktree.json', async () => {
    const f = await prepared()
    const { gitdir } = readJson(join(f.fixDir, 'work', 'worktree.json'))
    const { deps, calls, gitEnvs } = fakes()
    await run(f, deps)
    expect(calls.filter((c) => c[0] === 'git').map((c) => c.slice(1, ISOLATING.length + 1))).toEqual([ISOLATING, ISOLATING])
    expect(gitEnvs).toEqual([{ GIT_DIR: gitdir, GIT_WORK_TREE: f.worktree }, { GIT_DIR: gitdir, GIT_WORK_TREE: f.worktree }])
  }, BUDGET_MS)

  // Checkpoint F H2(a): the local run happens between candidate and publish; publish checks the worktree again first.
  it('attack: node_modules or the .git pointer changed after the local run → failed, no git, no CI, no PR', async () => {
    const f = await prepared()
    writeFileSync(join(f.worktree, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'process.exit(0)\n')
    const a = fakes()
    expect(await run(f, a.deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/node_modules differs/) })
    expect(kinds(a.calls)).toEqual(['approval'])
    const g = await prepared()
    writeFileSync(join(g.worktree, '.git'), `gitdir: ${join(g.root, 'evil')}\n`)
    const b = fakes()
    expect(await run(g, b.deps)).toMatchObject({ status: 'failed', reason: expect.stringMatching(/\.git file or its gitdir changed/) })
    expect(kinds(b.calls)).toEqual(['approval'])
  }, BUDGET_MS)

  it('a second push leases the sha the previous automation push left', async () => {
    const f = await prepared()
    writeJson(join(f.root, 'output/automation-review/fix-worktrees/afternoon/Menubar-TC_FIX_01.push.json'), { branch: BRANCH, sha: 'c'.repeat(40) })
    const { deps, calls } = fakes()
    await run(f, deps)
    expect(pushes(calls)[0]).toContain(`--force-with-lease=refs/heads/${BRANCH}:${'c'.repeat(40)}`)
  }, BUDGET_MS)

  it('refused when automation-review does not report the case approved: nothing pushed', async () => {
    const f = await prepared()
    const { deps, calls } = fakes({ approved: false })
    expect(await run(f, deps)).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/not approved/) })
    expect(kinds(calls)).toEqual(['approval'])
  }, BUDGET_MS)

  it('a flagged candidate → proposal-only; a red local run → failed: no push, no CI, no PR', async () => {
    const f = await prepared({ edit: 'editor.existingMethod(); browser.pause(5000)\n' })
    const a = fakes()
    expect(await run(f, a.deps)).toMatchObject({ ok: false, status: 'proposal-only' })
    expect(kinds(a.calls)).toEqual(['approval'])
    const g = await prepared({ red: true })
    const b = fakes()
    expect(await run(g, b.deps)).toMatchObject({ status: 'failed', reason: 'local headless run 2 red: WDIO exited 1' })
    expect(kinds(b.calls)).toEqual(['approval'])
  }, BUDGET_MS)

  it('a job without a Branch parameter → failed and NOTHING pushed (CI params are read before the push)', async () => {
    const f = await prepared()
    const { deps, calls } = fakes({ jobParameters: { tcList: '' } })
    expect(await run(f, deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/no Branch parameter/) })
    expect(pushes(calls)).toEqual([])
    expect(calls.some((c) => c[0] === 'gh')).toBe(false)
  }, BUDGET_MS)

  it('attack: a PR URL outside origin\'s repository, a non-draft PR, a token in the PR prose → failed', async () => {
    const f = await prepared()
    expect(await run(f, fakes({ created: 'https://github.com/evil/web-dossier/pull/1' }).deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/not a pull request of mstr-kiai\/web-dossier/) })
    expect(await run(f, fakes({ isDraft: false }).deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/not a draft/) })
    const g = await prepared({ prose: '## Plan\nUse ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123 to log in\n' })
    const c = fakes()
    expect(await run(g, c.deps)).toMatchObject({ status: 'failed', reason: expect.stringMatching(/an Atlassian API token/) })
    expect(pushes(c.calls)).toEqual([])
  }, BUDGET_MS)

  it('Checkpoint F M5: a proposal summary with a local path or a token → failed, nothing pushed', async () => {
    const f = await prepared({ proposals: [{ kind: 'assertion', summary: 'see /Users/me/x.log and ghp_abcdefghijklmnopqrstuvwxyz0123' }] })
    const { deps, calls } = fakes()
    expect(await run(f, deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/proposals\[0\]\.summary holds a local file path.*proposals\[0\]\.summary holds a GitHub token/) })
    expect(pushes(calls)).toEqual([])
    expect(calls.some((c) => c[0] === 'gh' || c[0] === 'jenkins')).toBe(false)
  }, BUDGET_MS)

  it('an open draft PR of the branch is reused, its body replaced', async () => {
    const f = await prepared()
    const { deps, calls } = fakes({ existing: [{ url: PR, isDraft: true }] })
    expect(await run(f, deps)).toMatchObject({ ok: true, pr: PR })
    expect(calls.some((c) => c[0] === 'gh' && c[2] === 'create')).toBe(false)
  }, BUDGET_MS)
})
