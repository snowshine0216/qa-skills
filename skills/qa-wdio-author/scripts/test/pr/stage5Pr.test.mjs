import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveState } from '../../lib/pipeline/runState.mjs'
import { drivePr } from '../../lib/pr/drivePr.mjs'
import { authorClosed, lifecycle, readJson } from '../local-run/fixtures/pipeline.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { readSpy, STUB_PR_URL, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const FEATURE = 'BCIN-9122'
const { sqlView } = localRunSuites()
const passingPolicy = async () => ({ ok: true, errors: [] })

function flagValue(argv, name) {
  const index = argv.indexOf(name)
  return index === -1 ? undefined : argv[index + 1]
}

describe('pr pipeline (contract identity, no ci_job)', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-s5-pr-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(runDir, { recursive: true })
    mkdirSync(worktreePath, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const envFor = (stubs) => ({
    ...process.env,
    VITEST: 'true',
    QA_WDIO_WORKTREE: worktreePath,
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
    QA_WDIO_GH_LIST: 'empty',
  })

  const save = async (task) => saveState(runDir, {
    task,
    run: { run_id: FEATURE, feature: FEATURE, finalized_at: null },
  })

  async function plantLocalRunCompleted() {
    const { task } = await authorClosed({
      runDir,
      feature: FEATURE,
      contract: sqlView.contract,
      envUrl: sqlView.baseUrl,
      env: 'pq2sm',
      automationUser: sqlView.username,
    })
    return {
      ...task,
      stages: { ...task.stages, local_run: { ...task.stages.local_run, status: 'completed' } },
    }
  }

  it('completes pr from a planted local_run and leaves ci_job pending', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: sqlView.head } })
    const result = await drivePr({
      runDir,
      runId: FEATURE,
      task: await plantLocalRunCompleted(),
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    expect(result.fail).toBeUndefined()
    expect(result.task.stages.pr.status).toBe('completed')
    expect(result.task.pr_url).toBe(STUB_PR_URL)
    expect(result.task.stages.ci_job.status).toBe('pending')
    expect(result.task.stages.ci_run.status).toBe('pending')
    expect(result.task.stages.finalize.status).toBe('pending')
    expect(readJson(join(runDir, 'run.json')).finalized_at).toBeNull()
    expect(existsSync(join(runDir, 'pr.json'))).toBe(true)

    const cost = lifecycle(runDir)
    expect(cost).toContain('pr:start:open')
    expect(cost).toContain('pr:end:close')
    expect(cost.some((entry) => entry.startsWith('ci_job:'))).toBe(false)
    expect(readSpy(stubs.ghSpy).some((entry) => entry.argv.includes('create'))).toBe(true)
  })

  it('records contract identity and never assigns or merges', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: sqlView.head } })
    await drivePr({
      runDir,
      runId: FEATURE,
      task: await plantLocalRunCompleted(),
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    const gh = readSpy(stubs.ghSpy)
    const allArgv = gh.flatMap((entry) => entry.argv)
    expect(allArgv).not.toContain('--assignee')
    expect(allArgv).not.toContain('merge')
    expect(allArgv.join(' ')).not.toContain('bohu_mstr')
    expect(allArgv.join(' ')).not.toMatch(/auto-merge/i)

    const create = gh.find((entry) => entry.argv.includes('create'))
    expect(flagValue(create.argv, '--title')).toBe(sqlView.contract.pr.title)
    expect(flagValue(create.argv, '--base')).toBe(sqlView.contract.pr.base)
    expect(flagValue(create.argv, '--head')).toBe(sqlView.head)
    expect(flagValue(create.argv, '--repo')).toBe(sqlView.contract.pr.repository)

    const receipt = readJson(join(runDir, 'pr.json'))
    expect(receipt).toMatchObject({
      title: sqlView.contract.pr.title,
      base: sqlView.contract.pr.base,
      branch: sqlView.head,
      head: sqlView.head,
      repository: sqlView.contract.pr.repository,
      assignee: null,
    })
    expect(JSON.stringify(receipt)).not.toMatch(/auto-merge/i)
    expect(JSON.stringify(receipt)).not.toContain('bohu_mstr')
  })
})
