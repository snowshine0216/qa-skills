import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { PR_BASE, PR_TITLE } from '../../lib/pr/prConstants.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { readSpy, STUB_PR_URL, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'
import { haltThenApprove, lifecycle, materializeResume, readJson } from '../local-run/fixtures/pipeline.mjs'

describe('Stage 5 pr pipeline (A2, A5)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s5-pr-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('A2: green local_run closes, pr completes, then packed-halts ci_job without --ci-job', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 0 } })
    const { first, second, env } = await haltThenApprove({ mainRoot, origin, stubs })
    expect(second.stdout).toContain('SPAWN_MANIFEST:')

    const closed = await materializeResume({ runId: first.runId, env })
    expect(closed.exitCode).toBe(5)
    expect(closed.stderr).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(closed.stderr).toContain('PHASE: ci_job')

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.local_run.status).toBe('completed')
    expect(task.stages.pr.status).toBe('completed')
    expect(task.pr_url).toBe(STUB_PR_URL)
    expect(task.stages.ci_job.status).toBe('halted')
    expect(task.stages.ci_run.status).toBe('pending')
    expect(task.stages.finalize.status).toBe('pending')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeNull()

    const cost = lifecycle(first.runDir)
    expect(cost).toContain('local_run:start:open')
    expect(cost).toContain('local_run:end:close')
    expect(cost).toContain('pr:start:open')
    expect(cost).toContain('pr:end:close')
    expect(cost).toContain('ci_job:start:open')
    expect(cost.some((entry) => entry.startsWith('ci_run:'))).toBe(false)

    expect(existsSync(join(first.runDir, 'pr.json'))).toBe(true)
    expect(readSpy(stubs.ghSpy).some((entry) => entry.argv.includes('create'))).toBe(true)
  })

  it('A5: PR title, base, branch, and no bohu_mstr assignee', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 0 } })
    const { first, env } = await haltThenApprove({ mainRoot, origin, stubs })
    const closed = await materializeResume({ runId: first.runId, env })
    expect(closed.exitCode).toBe(5)
    expect(closed.stderr).toContain('HALT_REASON: ci-job-unconfirmed')

    const create = readSpy(stubs.ghSpy).find((entry) => entry.argv.includes('create'))
    expect(create).toBeTruthy()
    const argv = create.argv
    expect(argv[argv.indexOf('--title') + 1]).toBe(PR_TITLE)
    expect(argv[argv.indexOf('--base') + 1]).toBe(PR_BASE)
    expect(argv[argv.indexOf('--head') + 1]).toBe(WDIO_BRANCH)
    expect(argv).not.toContain('--assignee')
    expect(argv.join(' ')).not.toContain('bohu_mstr')
    expect(argv.join(' ')).not.toMatch(/auto-merge/i)

    const receipt = readJson(join(first.runDir, 'pr.json'))
    expect(receipt.title).toBe(PR_TITLE)
    expect(receipt.base).toBe(PR_BASE)
    expect(receipt.branch).toBe(WDIO_BRANCH)
    expect(receipt.head).toBe(WDIO_BRANCH)
    expect(receipt.assignee).toBeNull()
    expect(JSON.stringify(receipt)).not.toMatch(/auto-merge/i)
    expect(JSON.stringify(receipt)).not.toContain('bohu_mstr')
  })
})
