import { appendRecord } from '../../../../../../lib/q4-workflow/evidence/records.mjs'
import { SCHEMA, digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { initialState, closeoutCard } from './state.mjs'
import { validateInput } from './contract.mjs'
import { readSuppliedSource } from './sources.mjs'
import { executeChecks } from './execution.mjs'
import { failedResponse } from './failure.mjs'

export async function runFixConfirmation(input, dependencies = {}) {
  try { validateInput(input) } catch (error) { return failedResponse(error, { exitCode: 1 }) }
  const supplied = structuredClone(input)
  const { store, executor, clock = () => new Date().toISOString(), source } = dependencies
  if (!store?.append || !store?.read || typeof executor !== 'function') return failedResponse(new Error('Missing dependency'), { exitCode: 2 })
  let state = null, saved = null, pending = null
  try {
    const workId = supplied.workId ?? 'work-' + digestValue(supplied.sourceKey)
    saved = await store.read(workId)
    if (saved) {
      if (saved.snapshot.inputDigest !== digestValue(supplied)) return failedResponse(new Error('SOURCE_CONFLICT'), { exitCode: 1 })
      return closeoutCard({ ...saved, receipt: { ...saved.receipt, replay: true } }, saved.snapshot.lifecycle === 'completed' ? 0 : 3)
    }
    const sourceResult = await readSuppliedSource(supplied, source, clock())
    state = initialState(supplied, structuredClone(sourceResult), clock())
    const save = async (payload, expectedRevision, step) => {
      assertSafeContent(payload)
      const request = { id: state.workId, kind: 'fc-work', expectedRevision,
        sourceKey: supplied.sourceKey + ':' + step, payload, actor: supplied.actor, recordedAt: clock() }
      const revision = appendRecord({ schema: SCHEMA, id: state.workId, kind: 'fc-work', history: saved?.history ?? [] }, request).record
      pending = { ...request, revision }
      saved = await store.append(request)
      pending = null
      return saved
    }
    return await executeChecks(state, { executor, clock }, save)
  } catch (error) { return failedResponse(error, { state, saved, pending }) }
}
