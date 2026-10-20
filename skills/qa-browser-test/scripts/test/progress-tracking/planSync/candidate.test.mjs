import { describe, expect, it } from 'vitest'
import { enrichParityError } from '../../../lib/progress-tracking/planSync/candidate.mjs'
import { renderUnitScaffold } from '../../../lib/test-plan/progressScaffold.mjs'

it('enriches a frozen parity error without changing its identity/context/cause', () => {
  const unit = { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', kind: 'browser', surface: 'Library-Report', mode: 'authoring' }
  const manifest = { execution_units: [unit], checks: [], dependencies: [] }
  const originalCause = Error('synthetic cause')
  const original = Object.freeze(Object.assign(new Error('synthetic parity', { cause: originalCause }), {
    code: 'PROGRESS_UNIT_PARITY_VIOLATION', unitId: unit.id, violations: [{ kind: 'oracle' }], context: { synthetic: true },
  }))
  const shards = [{ file: 'library-01.md', unit_ids: [unit.id], bytes: Buffer.from(renderUnitScaffold(unit, manifest)) }]
  let caught
  try { enrichParityError(original, shards, manifest) } catch (error) { caught = error }
  expect(caught).not.toBe(original)
  expect(caught).toMatchObject({ code: original.code, unitId: unit.id, context: { synthetic: true },
    shardFile: 'library-01.md', lineNumber: expect.any(Number), sha256: expect.any(String), violationKind: 'oracle' })
  expect(caught.message).toBe(original.message)
  expect(caught.cause).toBe(original)
  expect(original.cause).toBe(originalCause)
  expect(original).not.toHaveProperty('shardFile')
})

it('synchronizes a declared prose sidecar coherently and rejects source drift without replacing it', async () => {
  const { fixture, tree } = await import('../planSync.fixtures.mjs')
  const { proseFixture } = await import('../proseLifecycle.fixtures.mjs')
  const { readFile, rm, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { syncPlan } = await import('../../../lib/progress-tracking/planSync.mjs')
  const { parseQaPlan } = await import('../../../lib/test-plan/parseQaPlan.mjs')
  const { createCheckpointPresentation } = await import('../../../lib/test-plan/checkpointPresentation.mjs')
  const { sha256Bytes } = await import('../../../../../../lib/canonical-json.mjs')
  const { initializeProgressStore } = await import('../../../lib/progress-tracking/progressStore.mjs')
  const { readProgress } = await import('../../../lib/progress-tracking/progressRepository.mjs')
  const f = await fixture({ source: proseFixture().sourcePlanBytes, objects: { strategy_objects: [], standalone_files: [] } })
  try {
    const entries = f.manifest.checks.map((c) => ({ unit_id: c.unit_id, check_id: c.check_id, text: 'Open Sort; the Sort panel appears.', source_refs: [{ scenario_id: c.source_scenario_id, step_index: 0 }] }))
    const presentation = createCheckpointPresentation({ manifest: f.manifest, parsedPlan: parseQaPlan(f.source), sourcePlanSha256: sha256Bytes(f.source), entries })
    await rm(join(f.runDir, 'test_progress'), { recursive: true })
    await initializeProgressStore(f.runDir, { checkpointPresentation: presentation })
    const path = join(f.runDir, 'test_progress/checkpoints.json'), original = await readFile(path)
    const manifest = await readFile(join(f.runDir, 'coverage_execution_manifest.json'))
    const before = await tree(f.runDir)
    expect(await syncPlan(f.runDir, { dryRun: true })).toMatchObject({ status: 'valid' })
    expect(await tree(f.runDir)).toEqual(before)
    await syncPlan(f.runDir)
    expect(await readFile(path)).toEqual(original)
    expect(await readFile(join(f.runDir, 'coverage_execution_manifest.json'))).toEqual(manifest)
    expect((await readProgress(f.runDir)).checkpointPresentation).toEqual(presentation)
    await writeFile(join(f.runDir, 'context/qa_plan_input.md'), f.source.replace('Open Sort', 'Open Filter'))
    const changed = await tree(f.runDir)
    await expect(syncPlan(f.runDir)).rejects.toMatchObject({ code: expect.stringMatching(/SYNC_|CHECKPOINT_PRESENTATION_/) })
    expect(await tree(f.runDir)).toEqual(changed)
    expect(await readFile(path)).toEqual(original)
  } finally { await rm(f.runDir, { recursive: true, force: true }) }
})
