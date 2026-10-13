import { reviewFailure } from '../review/failure.mjs'
import { projectRisk } from '../risk/workflow.mjs'
import { normalizeIdentity } from './identity.mjs'
import { validateInvocationTimes } from './validation.mjs'
import { validateCheckin } from './contract.mjs'
import { replayFor, assertContinuation } from './continuation.mjs'
import { nextState } from './state.mjs'
import { readSupplemental } from './sources.mjs'
import { saveCheckin } from './transaction.mjs'
import { readCheckin } from './read.mjs'
export { readCheckin } from './read.mjs'

export async function runCheckin(input, { store, clock = () => new Date().toISOString(), evidenceReader, source } = {}) {
  try {
    const request = structuredClone(normalizeIdentity(input))
    validateCheckin(request)
    if (!store?.read || !store?.append) throw new Error('MISSING_DEPENDENCY')
    const previous = await store.read(request.id), replay = replayFor(previous, request)
    if (replay) {
      const result = await readCheckin(request.id, { store, revision: replay.revisionId })
      return { ...result, newStandalone: false, save: { ...result.save, replay: true } }
    }
    assertContinuation(previous, request)
    const now = request.now ?? clock()
    validateInvocationTimes(request, now)
    const risk = await projectRisk(request.concernRef.id, { store, evidenceReader, now })
    if (risk.exitCode !== 0) return risk
    if (risk.concern.headRevisionId !== request.concernRef.headRevisionId || risk.concern.resultRevisionId !== request.concernRef.revisionId ||
      risk.concern.digest !== request.concernRef.digest) throw new Error('STALE_REVISION')
    const supplemental = await readSupplemental(request, source)
    const payload = nextState(request, risk, previous?.snapshot, now, supplemental)
    return await saveCheckin(request, payload, { store })
  } catch (error) { return reviewFailure(error) }
}
export async function continueCheckin(request, dependencies) {
  if (!request?.resume) return reviewFailure(new Error('INVALID_CHECKIN'))
  return await runCheckin(request, dependencies)
}
