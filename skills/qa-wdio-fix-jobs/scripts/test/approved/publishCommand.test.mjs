// ADR 0055: `run.sh publish --mode approved-draft`: the approval check (automation-review fix.state approved),
// the full gate again from the files and the worktree, then push to areview/<profile>/<tc> only, the CI rerun
// of the failed job on that branch, and a DRAFT PR. Fakes for automation-review, git push, Jenkins and gh;
// the candidate, its scan and the gate are real.
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { candidate } from '../../lib/approved/candidateCommand.mjs'
import { publish } from '../../lib/approved/publishCommand.mjs'
import { SPEC, approvedDraftFixture, runFix, write } from '../validation/fixture.mjs'

const PR = 'https://github.com/mstr-kiai/web-dossier/pull/567'
const BRANCH = 'areview/afternoon/TC_FIX_01'
const fixtures = []

const prepared = async ({ edit, red = false } = {}) => {
  const input = approvedDraftFixture()
  fixtures.push(input)
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: input.worktree, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
  if (edit) write(input.worktree, SPEC, edit)
  await candidate({ runDir: input.runDir, worktree: input.worktree, base })
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: input.worktree, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
  const run = (n) => ({ n, exitCode: red && n === 2 ? 1 : 0, green: !(red && n === 2), reason: red && n === 2 ? 'WDIO exited 1' : 'local-green', log: `work/local-run-${n}.log` })
  writeFileSync(join(input.runDir, 'work', 'local_runs.json'), JSON.stringify({ candidateRevision: head, runs: red ? [run(1), run(2)] : [run(1), run(2), run(3)], green: !red }))
  writeFileSync(join(input.runDir, 'work', 'PR.md'), '## Fix plan\n\nThe page object finds the menu by its test id.\n')
  return { ...input, base, head }
}

const fakes = ({ approved = true, jobParameters = { Branch: 'm2021', tcList: '', ExtraArgs: '' }, isDraft = true, existing = [] } = {}) => {
  const calls = []
  const record = (kind, args) => calls.push([kind, ...args])
  return {
    calls,
    deps: {
      checkApproval: async ({ run, caseId }) => (record('approval', [run, caseId]), approved ? { ok: true } : { ok: false, reason: 'fix.state is draft-pr' }),
      git: async (cwd, args) => {
        record('git', args)
        if (args[0] === 'remote') return { ok: true, stdout: 'git@github.com:mstr-kiai/web-dossier.git\n' }
        return { ok: true, stdout: '' }
      },
      jenkins: async (ci, args) => {
        record('jenkins', ci === 'web_dossier_ci' ? args : ['wrong ci', ci])
        if (args[0] === 'job') return { ok: true, json: { name: 'Menubar', parameters: jobParameters } }
        if (args[0] === 'build') return { ok: true, json: { ok: true, queueUrl: 'https://ci.example/queue/item/9/' } }
        return { ok: true, json: { ok: true, executable: { number: 812, url: 'https://ci.example/job/Menubar/812/' } } }
      },
      gh: async (args) => {
        record('gh', args)
        if (args[1] === 'list') return { ok: true, stdout: JSON.stringify(existing) }
        if (args[1] === 'create') return { ok: true, stdout: `${PR}\n` }
        if (args[1] === 'view') return { ok: true, stdout: JSON.stringify({ isDraft, url: PR, headRefName: BRANCH }) }
        return { ok: true, stdout: '' }
      },
    },
  }
}

const options = (input) => ({ runDir: input.runDir, worktree: input.worktree, base: input.base, branch: BRANCH, ci: 'web_dossier_ci', job: 'Menubar' })
const kinds = (calls) => calls.map((c) => c[0])
const pushes = (calls) => calls.filter((c) => c[0] === 'git' && c[1] === 'push')

afterEach(() => {
  for (const item of fixtures.splice(0)) {
    rmSync(item.worktree, { recursive: true, force: true })
    rmSync(item.runDir, { recursive: true, force: true })
  }
})

describe('publish --mode approved-draft', () => {
  it('ready: pushes only the fix ref, reruns the failed job on it, opens a draft PR and checks it is a draft', async () => {
    const input = await prepared()
    const { deps, calls } = fakes()
    const body = await publish(options(input), deps)
    expect(body).toMatchObject({
      ok: true, status: 'draft-pr', pr: PR, branch: BRANCH, repo: 'web-dossier', specs: [SPEC], draft: true,
      ciBuild: 'https://ci.example/job/Menubar/812/', proposals: [{ kind: 'assertion' }], candidateRevision: input.head,
    })
    expect(pushes(calls)).toEqual([['git', 'push', '--force', 'origin', `HEAD:refs/heads/${BRANCH}`]])
    const build = calls.find((c) => c[0] === 'jenkins' && c[1] === 'build')
    expect(build).toEqual(['jenkins', 'build', '--job', 'Menubar', '--params', JSON.stringify({ Branch: BRANCH, tcList: 'TC_FIX_01', ExtraArgs: '' })])
    const create = calls.find((c) => c[0] === 'gh' && c[2] === 'create')
    expect(create).toEqual(expect.arrayContaining(['--draft', '--repo', 'mstr-kiai/web-dossier', '--head', BRANCH, '--base', input.base]))
    expect(calls.some((c) => c.includes('merge') || c.includes('ready'))).toBe(false)
    const sent = readFileSync(join(input.runDir, 'work', 'PR.body.md'), 'utf8')
    expect(sent).toMatch(/^## Fix plan/)
    expect(sent).toContain('- assertion: expect the new title text')
    expect(sent).toContain('- CI rerun: https://ci.example/job/Menubar/812/')
    expect(JSON.parse(readFileSync(join(input.runDir, 'work', 'draft_gate.json'), 'utf8'))).toMatchObject({ status: 'ready' })
  })

  it('refuses when automation-review does not report the case approved: nothing pushed', async () => {
    const input = await prepared()
    const { deps, calls } = fakes({ approved: false })
    expect(await publish(options(input), deps)).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/not approved for an unattended fix.*draft-pr/) })
    expect(kinds(calls)).toEqual(['approval'])
  })

  it('refuses a branch or plan that is not the approved case\'s: nothing asked, nothing pushed', async () => {
    const input = await prepared()
    const { deps, calls } = fakes()
    expect(await publish({ ...options(input), branch: 'areview/afternoon/TC_OTHER' }, deps)).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/branch must be areview\/afternoon\/TC_FIX_01/) })
    const plan = JSON.parse(readFileSync(input.planPath, 'utf8'))
    writeFileSync(input.planPath, JSON.stringify({ ...plan, approval: { ...plan.approval, case_id: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC_OTHER' } }))
    expect(await publish({ ...options(input), branch: 'areview/afternoon/TC_OTHER' }, deps)).toMatchObject({ ok: false, status: 'refused', reason: expect.stringMatching(/selected_cases do not include TC_OTHER/) })
    expect(calls).toEqual([])
  })

  it('a flagged candidate → proposal-only: no push, no CI, no PR', async () => {
    const input = await prepared({ edit: 'editor.existingMethod(); browser.pause(5000)\n' })
    const { deps, calls } = fakes()
    expect(await publish(options(input), deps)).toMatchObject({ ok: false, status: 'proposal-only', proposals: expect.arrayContaining([expect.objectContaining({ flag: 'wait_or_sleep_added' })]) })
    expect(kinds(calls)).toEqual(['approval'])
  })

  it('a red local run → failed with the logs as evidence: no push, no PR', async () => {
    const input = await prepared({ red: true })
    const { deps, calls } = fakes()
    expect(await publish(options(input), deps)).toMatchObject({ ok: false, status: 'failed', reason: 'local headless run 2 red: WDIO exited 1', evidence: ['work/local-run-1.log', 'work/local-run-2.log'] })
    expect(kinds(calls)).toEqual(['approval'])
  })

  it('a job without a Branch parameter → failed before any PR (the CI rerun is required)', async () => {
    const input = await prepared()
    const { deps, calls } = fakes({ jobParameters: { tcList: '' } })
    expect(await publish(options(input), deps)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/CI rerun not triggered: the job has no Branch parameter/) })
    expect(calls.some((c) => c[0] === 'gh')).toBe(false)
  })

  it('a PR that is not a draft after creation is reported failed', async () => {
    const input = await prepared()
    const { deps } = fakes({ isDraft: false })
    expect(await publish(options(input), deps)).toMatchObject({ ok: false, status: 'failed', pr: PR, reason: expect.stringMatching(/not a draft/) })
  })

  it('an open draft PR of the branch (an earlier attempt) is reused, its body replaced', async () => {
    const input = await prepared()
    const { deps, calls } = fakes({ existing: [{ url: PR, isDraft: true }] })
    expect(await publish(options(input), deps)).toMatchObject({ ok: true, pr: PR })
    expect(calls.some((c) => c[0] === 'gh' && c[2] === 'create')).toBe(false)
    expect(calls.find((c) => c[0] === 'gh' && c[2] === 'edit')).toEqual(expect.arrayContaining(['pr', 'edit', PR, '--body-file']))
  })

  it('refuses without --mode approved-draft (usage, exit 1)', () => {
    const result = runFix({}, ['publish', '--run-dir', '/x', '--worktree', '/y', '--base', 'origin/m2021', '--branch', BRANCH, '--ci', 'web_dossier_ci', '--job', 'Menubar'])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--mode approved-draft is required/)
  })
})
