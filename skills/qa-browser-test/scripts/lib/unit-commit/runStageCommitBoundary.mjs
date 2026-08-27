import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { assertCommitAttemptMayProceed } from '../dispatch-control/commitAttemptFence.mjs'
import { resolveUnitSessionOwnerDir } from '../dispatch-control/stageDispatchLedger.mjs'
import { commitUnit } from './atomicUnitCommit.mjs'
import { readEvents, resolveActiveUnitStart } from './eventsLogger.mjs'

const normalizedKind = (kind) => kind === 'object' ? 'object' : 'scenario'

async function exactDispatchRecord({ runDir, kind, unitId, generation, outputPath }) {
  const ledger = await readJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [])
  const prepared = kind === 'scenario'
    ? await readJson(join(runDir, 'batches', 'prepared_batch.json'), null) : null
  const candidates = [
    ...ledger,
    ...(prepared?.requests ?? []).map((request) => ({
      ...request, stage: 'execution', unit_kind: 'scenario',
    })),
  ].filter((record) => (
    normalizedKind(record.unit_kind) === kind && record.unit_id === unitId
      && record.generation === generation
  ))
  const exactOutput = candidates.filter((record) => record.output_path === outputPath)
  if (exactOutput.length === 1) return exactOutput[0]
  if (candidates.length <= 1) return candidates[0] ?? null
  const error = new Error(`DISPATCH_RECORD_AMBIGUOUS: ${kind} ${unitId} generation ${generation}`)
  error.code = 'DISPATCH_RECORD_AMBIGUOUS'
  throw error
}

export function commitRunStageUnit(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim, async () => {
    const activeStart = resolveActiveUnitStart(await readEvents(input.runDir), input)
    const record = await exactDispatchRecord({
      ...input, generation: input.attempt, outputPath: activeStart?.output_path,
    })
    await assertCommitAttemptMayProceed({ runDir: input.runDir, record })
    const sessionOwnerDir = await resolveUnitSessionOwnerDir({
      runDir: input.runDir, kind: input.kind, unitId: input.unitId,
      generation: input.attempt, suppliedSessionOwnerDir: input.sessionOwnerDir,
    })
    return (input.commit ?? commitUnit)({
      ...input, generation: input.attempt, parallel: input.parallel ?? false,
      outputPath: activeStart?.output_path, sessionOwnerDir,
    })
  })
}
