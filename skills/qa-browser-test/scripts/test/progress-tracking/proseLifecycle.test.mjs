import { expect, it } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from './proseLifecycle.fixtures.mjs'
import { initializeProgressStore, mutateProgressUnit, checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress, materializeProgressSnapshot } from '../../lib/progress-tracking/progressRepository.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { validateProjection } from '../../lib/coverage-contract/coverageValidator.mjs'
it('publishes opt-in prose atomically and preserves identity through mutation and immutable snapshots', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'prose-lifecycle-'))
  try {
    const ctx = proseFixture()
    const progress = await initializeProgressStore(dir, ctx)
    expect(progress.assembledText).not.toContain(ctx.coverageManifest.checks[0].check_id)
    expect(progress.checkpointPresentation).toEqual(ctx.checkpointPresentation)
    const snapshot = await materializeProgressSnapshot(dir, ctx)
    expect(snapshot.checkpoint_presentation.sha256).toMatch(/^[a-f0-9]{64}$/)
    const check = ctx.coverageManifest.checks[1]
    for (const status of ['pass', 'fail', 'blocked', 'pending']) {
      await mutateProgressUnit(dir, check.unit_id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, status, { ...ctx, unitId: check.unit_id }), ctx)
      const next = await readProgress(dir, ctx)
      expect(next.parsed.scenarios[1].checks[0].status).toBe(status)
      expect(next.checkpointPresentationSha256).toBe(progress.checkpointPresentationSha256)
    }
    const forged = structuredClone(progress.parsed)
    forged.scenarios[0].checks[0].description = 'Forged description'
    expect(validateProjection(ctx.coverageManifest, forged, ctx.parsedPlan, ctx).ok).toBe(false)
    const checkout = await checkoutProgressShard(dir, progress.shards[0].id, { actor: 'planner' }, ctx)
    await writeFile(checkout.stagingPath, (await readFile(checkout.stagingPath, 'utf8')).replace('Sort panel', 'Wrong panel'))
    await expect(promoteProgressShard(dir, checkout, ctx)).rejects.toThrow(/PROGRESS_EDIT_REJECTED|CHECKPOINT_ROW_UNKNOWN/)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('rejects manifest contents changed underneath an unchanged claimed content hash', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'prose-manifest-integrity-'))
  try {
    const ctx = proseFixture()
    await initializeProgressStore(dir, ctx)
    await expect(readProgress(dir, { ...ctx, coverageManifest: { ...ctx.coverageManifest, env_build_identity: { build: 'tampered' } } })).rejects.toThrow('CHECKPOINT_PRESENTATION_MANIFEST_MISMATCH')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('rejects byte-tampered staged prose before publishing and checks checkout source context', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'prose-stage-integrity-'))
  try {
    const ctx = proseFixture(), progress = await initializeProgressStore(dir, ctx)
    await expect(checkoutProgressShard(dir, progress.shards[0].id, { actor: 'runtime' }, { ...ctx, sourcePlanBytes: 'changed' })).rejects.toThrow('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')
    const checkout = await checkoutProgressShard(dir, progress.shards[0].id, { actor: 'runtime' }, ctx)
    const original = await readFile(checkout.stagingPath, 'utf8')
    await writeFile(checkout.stagingPath, original.replace('Sort panel appears.', 'Sort panel appears. '))
    await expect(promoteProgressShard(dir, checkout, ctx)).rejects.toThrow('CHECKPOINT_ROW_UNKNOWN')
    expect(await readFile(join(dir, 'test_progress/shards', progress.shards[0].file), 'utf8')).toBe(original)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('retains manifest-default conditional unit credit without inventing activation', async () => {
  const { freezeManifest } = await import('../../lib/coverage-contract/manifestFreeze.mjs')
  const { createCheckpointPresentation } = await import('../../lib/test-plan/checkpointPresentation.mjs')
  const dir = await mkdtemp(join(tmpdir(), 'prose-dormant-unit-'))
  try {
    const original = proseFixture(), unitId = original.coverageManifest.execution_units[1].id
    const coverageManifest = freezeManifest({ ...original.coverageManifest, execution_units: original.coverageManifest.execution_units.map((u) => u.id === unitId ? { ...u, coverage_depth: 'secondary' } : u), checks: original.coverageManifest.checks.map((c) => c.unit_id === unitId ? { ...c, status_kind: 'conditional' } : c) })
    const checkpointPresentation = createCheckpointPresentation({ manifest: coverageManifest, parsedPlan: original.parsedPlan, sourcePlanSha256: original.sourcePlanSha256, entries: original.checkpointPresentation.entries })
    const progress = await initializeProgressStore(dir, { ...original, coverageManifest, checkpointPresentation })
    expect(progress.parsed.scenarios[1].credit_status).toBe('conditional')
    expect(progress.parsed.scenarios[1].checks[0].credit_status).toBe('conditional')
  } finally { await rm(dir, { recursive: true, force: true }) }
})
