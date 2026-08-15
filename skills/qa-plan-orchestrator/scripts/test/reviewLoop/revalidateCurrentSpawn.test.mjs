import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const postValidate = vi.fn(async () => {})
vi.mock('../../lib/postValidate/runPostValidation.mjs', () => ({ runPostValidation: postValidate }))

describe('runSpawnPhase revalidate_current bypass', () => {
  let runDir
  afterEach(async () => { vi.clearAllMocks(); if (runDir) await rm(runDir, { recursive: true, force: true }) })

  it('runs cached Phase5a boundary validation without dispatch or attempt increment', async () => {
    const { runSpawnPhase } = await import('../../lib/spawn/runSpawnPhase.mjs')
    runDir = await mkdtemp(join(tmpdir(), 'revalidate-spawn-'))
    await mkdir(join(runDir, 'context')); await mkdir(join(runDir, 'drafts'))
    const task = { feature_id: 'TEST-R', phase5a_round: 5, phase5a_disk_round: 5, phase5a_attempts: 5, review_transition: { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a' } }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task)); await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_key: 'r' }))
    await runSpawnPhase('TEST-R', runDir, 'phase5a')
    expect(postValidate).toHaveBeenCalledWith('TEST-R', runDir, 'phase5a', 0)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).phase5a_attempts).toBe(5)
  })

  it('routes a legacy boundary with pending refactor repair through the repair dispatcher', async () => {
    const { runRevalidateCurrentBoundary } = await import('../../lib/reviewLoop/revalidateCurrentBoundary.mjs')
    runDir = await mkdtemp(join(tmpdir(), 'revalidate-repair-'))
    await mkdir(join(runDir, 'eval'), { recursive: true })
    const task = { feature_id: 'TEST-R', phase5a_round: 5, review_transition: { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a' } }
    await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_key: 'r' }))
    await writeFile(join(runDir, 'eval', 'phase5a_refactor_repairs_r5.json'), JSON.stringify({ status: 'pending' }))

    await expect(runRevalidateCurrentBoundary({
      featureId: 'TEST-R', runDir, phaseId: 'phase5a', postValidate,
    })).resolves.toBe(false)
    expect(postValidate).not.toHaveBeenCalled()
  })
})
