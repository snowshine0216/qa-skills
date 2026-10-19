import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { syncPlan } from '../../../lib/progress-tracking/planSync.mjs'
import { readProgress } from '../../../lib/progress-tracking/progressRepository.mjs'
import { buildHeaderReviewRequest, buildLocalReviewRequest } from '../../../lib/review/reviewPromptBuilder.mjs'
import { headerApplicableRubrics, localApplicableRubrics } from '../../../lib/review/reviewRubrics.mjs'
import { parseQaPlan } from '../../../lib/test-plan/parseQaPlan.mjs'
import { dispatchBatch, performDispatchEffect } from '../../../lib/batch/dispatchBatch.mjs'
import { ensureLanesAuthed } from '../../../lib/browser-session/ensureLanesAuthed.mjs'
import { fixture, tree, json } from '../planSync.fixtures.mjs'

const dirs = []
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function setup() { const f = await fixture(); dirs.push(f.runDir); return f }

describe('hash-checked journaled synchronization publication', () => {
  it('blocks direct launch/auth API effects while a recovery journal exists', async () => {
    const f = await setup()
    await writeFile(join(f.runDir, 'sync_plan_recovery.json'), json({ status: 'publishing' }))
    const ensureAuth = vi.fn()
    const runCli = vi.fn()
    const clearStagedScreenshots = vi.fn()
    const before = await tree(f.runDir)
    await expect(dispatchBatch({ runDir: f.runDir, ensureAuth })).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    await expect(performDispatchEffect({ ensureAuth, clearStagedScreenshots }, { runDir: f.runDir, record: { lane_mode: 'parallel' },
      laneCount: 5, pendingLaneSessions: [] })).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    await expect(ensureLanesAuthed({ runDir: f.runDir, envInfo: {}, lanes: 5, repoRoot: f.runDir, runCli }))
      .rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(runCli).not.toHaveBeenCalled()
    expect(clearStagedScreenshots).not.toHaveBeenCalled()
    expect(await tree(f.runDir)).toEqual(before)
  })

  it('rechecks every input under the lock and refuses stale publication', async () => {
    const f = await setup()
    await writeFile(f.path, (await readFile(f.path, 'utf8')).replace(/^<!-- unit: .* -->\n/gm, ''))
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { _publicationHooks: { beforeCommit: () => writeFile(f.path, 'new-authored-canary\n') } }))
      .rejects.toMatchObject({ code: 'SYNC_INPUT_STALE' })
    const after = await tree(f.runDir)
    delete before['test_progress/shards/library-01.md']; delete after['test_progress/shards/library-01.md']
    expect(after).toEqual(before)
  })

  it('retains a recovery journal after interrupted publication and blocks stage entry before dispatch', { timeout: 85000 }, async () => {
    const f = await setup()
    await writeFile(join(f.runDir, 'user_approval_result.json'), json({ approved: true }))
    const taskPath = join(f.runDir, 'task.json')
    const task = JSON.parse(await readFile(taskPath))
    await writeFile(taskPath, json({ ...task, user_plan_approved_snapshot_sha256: 'old-hash' }))
    await expect(syncPlan(f.runDir, { _publicationHooks: { afterReplacement: () => { throw Error('injected-canary') } } }))
      .rejects.toMatchObject({ code: 'SYNC_VALIDATION_FAILED' })
    await expect(readProgress(f.runDir)).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    const before = await tree(f.runDir)
    for (const stage of ['object_creation', 'execution', 'review', 'write-meta']) {
      const result = spawnSync(process.execPath, ['skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs', stage, f.runDir], {
        encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).not.toBe(0)
      expect(result.stdout + result.stderr).toContain('SYNC_RECOVERY_REQUIRED')
      expect(result.stdout + result.stderr).not.toMatch(/SPAWN_MANIFEST|injected-canary/)
    }
    expect(await tree(f.runDir)).toEqual(before)
  })

  it('invalidates only stale target reviews/approval, retaining matching target bytes and unrelated stages', async () => {
    const f = await setup()
    const progress = await readProgress(f.runDir)
    const common = { manifest: f.manifest, objects: f.objects, strategyTestRunDir: '/tmp/synthetic', headerText: progress.headerText }
    const header = buildHeaderReviewRequest({ ...common, envInfo: { project: 'SYNTHETIC', env: 'test' }, rubrics: headerApplicableRubrics() })
    const shard = progress.shards[0]
    const local = buildLocalReviewRequest({ ...common, shard: { id: shard.id, unitIds: shard.unit_ids, text: shard.text },
      parsedPlan: parseQaPlan(f.source), rubrics: localApplicableRubrics() })
    const dir = join(f.runDir, 'reviews/test-plan'); await mkdir(dir, { recursive: true })
    const headerBytes = json({ verdict: 'PASS', target: { kind: 'header' }, input_hashes: header.inputHashes })
    await writeFile(join(dir, 'header.json'), headerBytes)
    await writeFile(join(dir, `${shard.id}.json`), json({ verdict: 'PASS', input_hashes: local.inputHashes }))
    await writeFile(join(f.runDir, 'user_approval_result.json'), json({ approved: true }))
    await writeFile(f.path, (await readFile(f.path, 'utf8')).replace(/^<!-- unit: .* -->\n/gm, ''))
    // Candidate reconstitutes original bytes, so its target reviews still match.
    const result = await syncPlan(f.runDir)
    expect(await readFile(join(dir, 'header.json'), 'utf8')).toBe(headerBytes)
    expect(await readFile(join(dir, `${shard.id}.json`), 'utf8')).toContain(local.inputHashes.target_sha256)
    expect(result.counts.stale_reviews).toBe(0)
    expect(result.counts.stale_approvals).toBe(1)
    const task = JSON.parse(await readFile(join(f.runDir, 'task.json')))
    expect(task.stages.test_plan.status).toBe('completed')
    expect(task.stages.user_plan_approval.status).toBe('pending')
    expect(task.stages.object_creation.status).toBe('pending')
  })

  it('archives stale shard/staged/control artifacts while retaining a matching header request', async () => {
    const f = await setup()
    const progress = await readProgress(f.runDir)
    const header = buildHeaderReviewRequest({ manifest: f.manifest, objects: f.objects, strategyTestRunDir: '/tmp/synthetic',
      headerText: progress.headerText, envInfo: { project: 'SYNTHETIC', env: 'test' }, rubrics: headerApplicableRubrics() })
    const canonical = join(f.runDir, 'reviews/test-plan')
    const staged = join(f.runDir, '.staging/reviews/test-plan')
    await mkdir(canonical, { recursive: true }); await mkdir(staged, { recursive: true })
    await writeFile(join(canonical, 'header.json'), json({ verdict: 'PASS', input_hashes: header.inputHashes }))
    await writeFile(join(canonical, 'library-01.json'), json({ verdict: 'PASS', input_hashes: {} }))
    await writeFile(join(staged, 'library-01.json'), json({ verdict: 'FAIL', input_hashes: {} }))
    await writeFile(join(f.runDir, 'spawn_manifest_review.json'), json({ requests: [
      { target_id: 'header', dispatch: { args: { task: header.prompt } } },
      { target_id: 'library-01', dispatch: { args: { task: 'stale-private-canary' } } },
    ] }))
    const result = await syncPlan(f.runDir)
    expect(result.counts.stale_reviews).toBe(2)
    expect(JSON.parse(await readFile(join(f.runDir, 'spawn_manifest_review.json'))).requests.map((row) => row.target_id)).toEqual(['header'])
    expect(await readFile(join(result.archive_path, 'reviews/test-plan/library-01.json'), 'utf8')).toContain('PASS')
    expect(await readFile(join(result.archive_path, '.staging/reviews/test-plan/library-01.json'), 'utf8')).toContain('FAIL')
    expect(JSON.stringify(result)).not.toContain('stale-private-canary')
    expect(JSON.parse(await readFile(join(f.runDir, 'task.json'))).stages.review.status).toBe('pending')
  })
})
