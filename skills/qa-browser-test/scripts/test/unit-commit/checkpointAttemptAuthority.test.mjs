import { expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { freezeCheckpointAttemptAuthority, readCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
it('freezes admission authority once; terminal reads cannot lazily acquire or relabel it', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'prose-authority-'))
  try {
    const ctx = proseFixture()
    await initializeProgressStore(runDir, ctx)
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ stages: { review: { status: 'completed' } }, user_plan_approved_checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation) }))
    const args = { runDir, unitId: ctx.coverageManifest.execution_units[0].id, attempt: 1, generation: 1, validationContext: ctx }
    await expect(readCheckpointAttemptAuthority(args)).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_REQUIRED')
    await expect(freezeCheckpointAttemptAuthority(args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
    await approveProseFixture(runDir, ctx)
    const authority = await freezeCheckpointAttemptAuthority(args)
    expect(await freezeCheckpointAttemptAuthority(args)).toEqual(authority)
    expect(await readCheckpointAttemptAuthority(args)).toEqual(authority)
    await expect(freezeCheckpointAttemptAuthority({ ...args, attempt: 2 })).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_INVALID')
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('rejects admission when current Setup differs from the approved immutable snapshot', async () => {
  const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { checkoutProgressShard, promoteProgressShard } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { readFile } = await import('node:fs/promises')
  const runDir = await mkdtemp(join(tmpdir(), 'prose-static-authority-'))
  try {
    const ctx = proseFixture(), progress = await initializeProgressStore(runDir, ctx)
    await approveProseFixture(runDir, ctx)
    const checkout = await checkoutProgressShard(runDir, progress.shards[0].id, { actor: 'planner' }, ctx)
    await writeFile(checkout.stagingPath, (await readFile(checkout.stagingPath, 'utf8')).replace('natural language instruction', 'Changed preparation'))
    await promoteProgressShard(runDir, checkout, ctx)
    await expect(freezeCheckpointAttemptAuthority({ runDir, unitId: ctx.coverageManifest.execution_units[0].id, attempt: 1, generation: 1, validationContext: ctx })).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('rejects a prepared request bound to a superseded approval snapshot', async () => {
  const { approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'prose-request-snapshot-'))
  try {
    const ctx = proseFixture()
    await initializeProgressStore(runDir, ctx)
    await approveProseFixture(runDir, ctx)
    await expect(freezeCheckpointAttemptAuthority({ runDir, unitId: ctx.coverageManifest.execution_units[0].id, attempt: 1, generation: 1, validationContext: ctx, requireProposed: true, proposedPresentationSha256: checkpointPresentationSha256(ctx.checkpointPresentation), proposedSnapshotSha256: 'e'.repeat(64) })).rejects.toThrow('CHECKPOINT_ATTEMPT_AUTHORITY_MISMATCH')
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
