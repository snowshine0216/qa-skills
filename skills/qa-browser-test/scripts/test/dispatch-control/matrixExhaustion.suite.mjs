import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceObjectDispatchLifecycle } from '../../lib/dispatch-control/objectDispatchLifecycle.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { parseMatrix, pageBuildUnits } from '../../lib/test-plan/subObjectV1.mjs'
import { pendingMatrixUnits } from '../../lib/object-provisioning/objectMatrixDispatch.mjs'
import { installTerminationEvidence, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'

const MATRIX = new URL('../fixtures/subObjectV1/matrix.json', import.meta.url).pathname
const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('matrix attempt-3 termination exhaustion', () => {
  it('writes a page-shaped terminal result and makes generation 4 ineligible', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'matrix-exhaustion-'))
    dirs.push(runDir)
    const manifest = JSON.parse(readFileSync(MATRIX, 'utf8'))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(manifest))
    const unit = pageBuildUnits(parseMatrix(manifest)).find((entry) => entry.pageId === '1.1')
    const outputPath = attemptResultPath(runDir, 'object', unit.pageId, 3)
    const record = await installTerminationEvidence(runDir, withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'object', unit_id: unit.pageId, generation: 3,
      output_path: outputPath, session: 'qa-R', parallel: false,
      manifest_path: join(runDir, 'spawn_manifest_objects.json'), request_index: 0,
    }))
    await recordStageDispatches(runDir, [record])
    const events = [1, 2, 3].flatMap((attempt) => [
      { kind: 'object_start', stage: 'object_creation', unit_kind: 'object', id: unit.pageId, object_name: unit.pageId, attempt, timestamp: `2026-08-25T09:0${attempt}:00.000Z` },
      ...(attempt < 3 ? [{ kind: 'object_attempt_stalled', stage: 'object_creation', unit_kind: 'object', id: unit.pageId, object_name: unit.pageId, attempt, timestamp: `2026-08-25T09:1${attempt}:00.000Z` }] : []),
    ])
    writeFileSync(join(runDir, 'events.jsonl'), events.map(JSON.stringify).join('\n') + '\n')
    const commit = vi.fn()

    const result = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T10:00:00.000Z',
      close: async () => ({ ok: true, gone: true }), commit,
    })

    const synthetic = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(result.exhausted).toEqual([unit.pageId])
    expect(synthetic).toMatchObject({ page_id: unit.pageId, status: 'failed' })
    expect(synthetic.objects.map((entry) => entry.id)).toEqual(unit.objects.map((entry) => entry.id))
    expect(synthetic.objects.every((entry) => entry.status === 'failed')).toBe(true)
    expect(pendingMatrixUnits([unit], () => 3)).toEqual([])
    expect(commit).toHaveBeenCalledOnce()
  })
})
