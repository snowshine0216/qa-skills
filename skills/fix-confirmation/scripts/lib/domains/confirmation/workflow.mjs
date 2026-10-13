import { appendRecord } from '../../../../../../lib/q4-workflow/evidence/records.mjs'
import { SCHEMA } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { prepareRecoverableWork } from '../recovery/preparation.mjs'
import { checkpointAttempt } from './attempts.mjs'
import { validateInput } from './contract.mjs'
import { executeChecks } from './execution.mjs'
import { invocationFailure } from './reconciliation.mjs'
import { failedResponse } from './failure.mjs'

export async function runFixConfirmation(input, dependencies = {}) {
  try { validateInput(input) } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  const supplied = structuredClone(input)
  const { store, executor, clock = () => new Date().toISOString(), source, evidenceReader } = dependencies
  if (!store?.append || !store?.read || typeof executor !== 'function') return failedResponse(new Error('Missing dependency'), { exitCode: 2 })
  let state = null, saved = null, pending = null
  try {
    const prepared = await prepareRecoverableWork(supplied, { store, source, clock, evidenceReader })
    if (prepared.result) return prepared.result
    state = prepared.state
    saved = prepared.saved
    const save = async (payload, expectedRevision, step) => {
      payload = checkpointAttempt(payload)
      assertSafeContent(payload)
      const request = { id: state.workId, kind: 'fc-work', expectedRevision,
        sourceKey: supplied.sourceKey + ':' + step, payload, actor: supplied.actor, recordedAt: clock() }
      const revision = appendRecord({ schema: SCHEMA, id: state.workId, kind: 'fc-work', history: saved?.history ?? [] }, request).record
      pending = { ...request, revision }
      saved = await store.append(request)
      pending = null
      return saved
    }
    return await executeChecks(state, { executor, clock, expectedRevision: saved?.revisionId ?? null }, save)
  } catch (error) { return invocationFailure(error, { input: supplied, store, state, saved, pending }) }
}
