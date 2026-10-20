import { expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration, recoverCheckpointGeneration } from '../../lib/progress-tracking/presentationPublication.mjs'
it.each(['intent', 'archived', 'swapped', 'snapshots', 'pointers', 'pointer:task.json'])('recovers a whole verified generation after interruption at %s', async (faultPoint) => {
  const root = await mkdtemp(join(tmpdir(), 'prose-publication-'))
  const runDir = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const A = proseFixture()
    const B = { ...A, checkpointPresentation: { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) } }
    await initializeProgressStore(runDir, A)
    await initializeProgressStore(candidate, B)
    await writeFile(join(runDir, 'task.json'), '{"approved":"A"}\n')
    const history = join(runDir, 'scenarios', A.coverageManifest.execution_units[0].id)
    await mkdir(history, { recursive: true })
    const retained = { 'check_journal.json': '[]\n', 'result.json': '{"status":"pass"}\n', 'evidence.txt': 'Historical observation retained verbatim\n' }
    for (const [file, bytes] of Object.entries(retained)) await writeFile(join(history, file), bytes)
    const expectedCurrentGeneration = await checkpointGenerationFingerprint(join(runDir, 'test_progress'))
    await expect(publishCheckpointGeneration(runDir, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration,
      validationContext: B, replacements: { 'task.json': '{"approved":null}\n' }, archiveDirectory: join(runDir, 'archive', 'presentation-B') }, { faultPoint })).rejects.toThrow('CHECKPOINT_FAULT')
    await expect(readProgress(runDir, A)).rejects.toThrow('CHECKPOINT_RECOVERY_REQUIRED')
    await recoverCheckpointGeneration(runDir, { validationContext: B })
    await recoverCheckpointGeneration(runDir, { validationContext: B })
    for (const [file, bytes] of Object.entries(retained)) expect(await readFile(join(history, file), 'utf8')).toBe(bytes)
    const raw = await readFile(join(runDir, 'test_progress', 'checkpoints.json'), 'utf8')
    expect(raw.includes('Confirm once.')).toBe(['swapped', 'snapshots', 'pointers', 'pointer:task.json'].includes(faultPoint))
    expect(await readFile(join(runDir, 'task.json'), 'utf8')).toBe(['swapped', 'snapshots', 'pointers', 'pointer:task.json'].includes(faultPoint) ? '{"approved":null}\n' : '{"approved":"A"}\n')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('refuses whole-generation publication while a declared dispatch remains unresolved', async () => {
  const { mkdir } = await import('node:fs/promises')
  const root = await mkdtemp(join(tmpdir(), 'prose-publication-busy-'))
  const live = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const ctx = proseFixture()
    await initializeProgressStore(live, ctx)
    await initializeProgressStore(candidate, ctx)
    await mkdir(join(live, 'dispatch'), { recursive: true })
    await writeFile(join(live, 'dispatch/stage_pool_requests.json'), JSON.stringify([{ stage: 'execution', unit_kind: 'scenario', unit_id: ctx.coverageManifest.execution_units[0].id, generation: 1 }]))
    await expect(publishCheckpointGeneration(live, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(live, 'test_progress')), validationContext: ctx, archiveDirectory: join(live, 'archive/B') })).rejects.toThrow('CHECKPOINT_MIGRATION_BUSY')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('invalidates task review and approval pointers when publishing changed presentation metadata', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prose-publication-pointers-'))
  const live = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const A = proseFixture(), B = { ...A, checkpointPresentation: { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) } }
    await initializeProgressStore(live, A)
    await initializeProgressStore(candidate, B)
    await writeFile(join(live, 'task.json'), JSON.stringify({ stages: { review: { status: 'completed' }, user_plan_approval: { status: 'completed' } }, user_plan_approved_snapshot_sha256: 'a'.repeat(64), user_plan_approved_checkpoint_presentation_sha256: 'b'.repeat(64) }))
    await publishCheckpointGeneration(live, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(live, 'test_progress')), validationContext: B, archiveDirectory: join(live, 'archive/B') })
    const task = JSON.parse(await readFile(join(live, 'task.json'), 'utf8'))
    expect(task.stages.review.status).toBe('pending')
    expect(task.stages.user_plan_approval.status).toBe('pending')
    expect(task.user_plan_approved_checkpoint_presentation_sha256).toBeUndefined()
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('rejects an archive ancestor symlink before moving canonical bytes', async () => {
  const { mkdir, symlink } = await import('node:fs/promises')
  const root = await mkdtemp(join(tmpdir(), 'prose-publication-symlink-'))
  const live = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const ctx = proseFixture()
    await initializeProgressStore(live, ctx)
    await initializeProgressStore(candidate, ctx)
    await mkdir(join(root, 'outside'))
    await symlink(join(root, 'outside'), join(live, 'archive'))
    const fingerprint = await checkpointGenerationFingerprint(join(live, 'test_progress'))
    await expect(publishCheckpointGeneration(live, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: fingerprint, validationContext: ctx, archiveDirectory: join(live, 'archive/B') })).rejects.toThrow('CHECKPOINT_GENERATION_STALE')
    expect(await checkpointGenerationFingerprint(join(live, 'test_progress'))).toBe(fingerprint)
  } finally { await rm(root, { recursive: true, force: true }) }
})
