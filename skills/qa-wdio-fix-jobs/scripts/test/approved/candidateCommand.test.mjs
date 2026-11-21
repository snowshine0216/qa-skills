// ADR 0055: `run.sh candidate --mode approved-draft --case <caseId>`: validate (mode gate) → commit in the derived
// worktree → scan against origin/<profile branch> → work/safety_scan.json + work/candidate.json. A flagged scan or an
// assertion line is proposal-only; a failed validation commits nothing; a credential in the patch is failed.
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAreviewFixture, git, readJson, runApproved, writeAgentWork } from './areviewFixture.mjs'

const BUDGET_MS = 60000
const roots = []
const prepared = (work) => {
  const f = createAreviewFixture()
  roots.push(f.root)
  runApproved(f, 'worktree')
  const base = writeAgentWork(f, work)
  return { ...f, base }
}
const candidate = (f, env) => runApproved(f, 'candidate', [], env)
const head = (f) => git(f.worktree, ['rev-parse', 'HEAD'])
const body = (result) => JSON.parse(result.stdout)

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('run.sh candidate --mode approved-draft --case', () => {
  it('commits a clean locator change, saves the scan, reports candidate (exit 0)', () => {
    const f = prepared()
    const result = candidate(f)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(body(result)).toMatchObject({ ok: true, status: 'candidate', candidateRevision: head(f), proposals: [{ kind: 'assertion' }] })
    expect(head(f)).not.toBe(f.base)
    expect(readJson(join(f.fixDir, 'work', 'safety_scan.json'))).toMatchObject({ ok: true, base: f.base, safetyScan: { flags: 'none' } })
    expect(readJson(join(f.fixDir, 'work', 'candidate.json'))).toMatchObject({ status: 'candidate', candidateRevision: head(f) })
  }, BUDGET_MS)

  it('an added sleep is flagged → proposal-only (exit 3)', () => {
    const f = prepared({ edit: 'editor.existingMethod(); browser.pause(5000)\n' })
    expect(body(candidate(f))).toMatchObject({ ok: false, status: 'proposal-only', proposals: [{ kind: 'assertion' }, { kind: 'flagged', flag: 'wait_or_sleep_added' }] })
  }, BUDGET_MS)

  it('a changed assertion line → proposal-only (exit 3)', () => {
    const f = prepared({ edit: 'editor.existingMethod(); await expect(editor.title).toHaveText("B")\n' })
    expect(body(candidate(f))).toMatchObject({ status: 'proposal-only', reason: expect.stringMatching(/changes an assertion line/) })
  }, BUDGET_MS)

  it('an undeclared change fails validation and commits nothing', () => {
    const f = prepared()
    writeFileSync(join(f.worktree, 'tests/wdio/specs/feature/other.spec.js'), 'editor.other()\n')
    expect(body(candidate(f))).toMatchObject({ status: 'failed', reason: expect.stringMatching(/^validate: /) })
    expect(head(f)).toBe(f.base)
  }, BUDGET_MS)

  // Checkpoint F H2(a): the .git pointer and node_modules are checked before any git call or repository script.
  it('attack: a rewritten .git pointer or a changed node_modules → failed before anything runs, nothing committed', () => {
    const f = prepared()
    const realHead = head(f)
    writeFileSync(join(f.worktree, '.git'), `gitdir: ${join(f.root, 'evil')}\n`)
    expect(body(candidate(f))).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/\.git file or its gitdir changed/) })
    expect(git(f.repo, ['rev-parse', 'refs/heads/areview/afternoon/Menubar-TC_FIX_01'])).toBe(realHead)
    const g = prepared()
    writeFileSync(join(g.worktree, 'tests', 'wdio', 'node_modules', 'wdio', 'index.js'), 'process.exit(0)\n')
    expect(body(candidate(g))).toMatchObject({ status: 'failed', reason: expect.stringMatching(/node_modules differs/) })
    expect(head(g)).toBe(g.base)
  }, BUDGET_MS)

  // Checkpoint F H2(d): the repository's hook installer / checker run with the scrubbed environment and the pinned gitdir.
  it('the repository hook installer gets no credential, no HOME, the recorded GIT_DIR and fsmonitor off', () => {
    const f = prepared()
    const dump = join(f.root, 'repo-env.json')
    candidate(f, { FAKE_REPO_ENV: dump, GH_TOKEN: 'gh-secret-value-123', SSH_AUTH_SOCK: '/tmp/agent.sock', AWS_SECRET_ACCESS_KEY: 'aws-secret' })
    const names = readJson(dump)
    expect(names).toEqual(expect.arrayContaining(['PATH', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0']))
    for (const name of ['GH_TOKEN', 'SSH_AUTH_SOCK', 'AWS_SECRET_ACCESS_KEY', 'HOME', 'QA_SKILLS_MAIN_ROOT']) expect(names).not.toContain(name)
  }, BUDGET_MS)

  it('attack: a credential in the patch (a token variable\'s value or a token shape) → failed, named, never echoed', () => {
    const f = prepared({ edit: 'editor.existingMethod(); editor.type("ghp_abcdefghijklmnopqrstuvwxyz0123456789")\n' })
    const result = candidate(f)
    expect(body(result)).toMatchObject({ ok: false, status: 'failed', reason: expect.stringMatching(/a GitHub token/) })
    expect(result.stdout).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
    const g = prepared({ edit: 'editor.existingMethod(); editor.type("jira-token-value-1234")\n' })
    expect(body(candidate(g, { JIRA_API_TOKEN: 'jira-token-value-1234' }))).toMatchObject({ status: 'failed', reason: expect.stringMatching(/the value of JIRA_API_TOKEN/) })
  }, BUDGET_MS)
})
