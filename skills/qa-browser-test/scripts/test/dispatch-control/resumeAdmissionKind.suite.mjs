import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { admitCurrentGenerationOutputs } from '../../lib/dispatch-control/resumeOutputAdmission.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { installRuntimeBinding, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'
import { ensureTerminationRequest } from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('resume admission lifecycle coordinates', () => {
  it('standalone end cannot retire a current same-name object output', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'resume-kind-'))
    dirs.push(runDir)
    const unitId = 'shared.csv'
    const outputPath = attemptResultPath(runDir, 'object', unitId, 1)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: unitId, status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'object_start', stage: 'object_creation', unit_kind: 'object', id: unitId,
        object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:00:00Z' },
      { kind: 'object_start', stage: 'object_creation', unit_kind: 'standalone_file', id: unitId,
        object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:01:00Z' },
      { kind: 'object_end', stage: 'object_creation', unit_kind: 'standalone_file', id: unitId,
        object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:02:00Z' },
    ].map(JSON.stringify).join('\n') + '\n')
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: unitId, generation: 1,
      output_path: outputPath, parallel: false,
    }])

    const admitted = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T09:06:00Z',
    })

    expect(admitted).toEqual([{ kind: 'object', unitId, attempt: 1 }])
  })

  it('does not admit late valid output after the exact termination request exists', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'resume-fence-'))
    dirs.push(runDir)
    const unitId = 'Obj-late'
    const outputPath = attemptResultPath(runDir, 'object', unitId, 1)
    const record = withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'object', unit_id: unitId, generation: 1,
      output_path: outputPath, parallel: false,
    })
    const binding = await installRuntimeBinding(runDir, record)
    await ensureTerminationRequest({
      runDir, identity: record.dispatch_identity, binding,
      requestedAt: '2026-08-25T09:45:00.000Z',
    })
    await recordStageDispatches(runDir, [record])
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'object_start', stage: 'object_creation', unit_kind: 'object', id: unitId,
      object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:00:00Z',
    })}\n`)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: unitId, status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T09:50:00Z'), new Date('2026-08-25T09:50:00Z'))

    expect(await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T09:51:00Z',
    })).toEqual([])
  })
})
