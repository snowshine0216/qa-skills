import { validateFrozenCutoff } from '../observation/immutability.mjs'
import { readReviewedEvidence } from '../../review/workflow.mjs'
import { reconcileSources } from '../../goals/reconciliation.mjs'
import { assertJsonValue } from '../../evidence/values.mjs'
import { safeId } from '../../evidence/safety.mjs'
import { validatePrerequisites, requireReadiness } from '../prerequisites/contract.mjs'
import { projectPrerequisites } from '../prerequisites/gates.mjs'
import { validateObservation } from '../observation/contract.mjs'
import { projectObservation } from '../observation/cutoff.mjs'
import { guarded } from './persistence.mjs'
const limits = () => ({ mode: 'offline', hypothetical: true, operationalProof: false, actualActivation: { state: 'unverified' },
  claims: { benefit: 'not-established', evaluation: 'not-executed', monitoring: false, releaseAuthority: false } })
export function readReadiness(request, dependencies = {}) {
  return guarded(async () => {
    assertJsonValue(request); safeId(request.id)
    requireReadiness(request.apiVersion === undefined || request.apiVersion === 'q4-workflow/v1')
    if (!dependencies.store?.read) throw new Error('MISSING_DEPENDENCY')
    const raw = await dependencies.store.read(request.id)
    requireReadiness(!raw || ['readiness-register', 'observation-register'].includes(raw.kind))
    const result = await readReviewedEvidence(request.id, { ...dependencies, revision: request.revision, cutoff: request.cutoff })
    if (result.exitCode !== 0) return result
    const sourceReconciliation = reconcileSources(result.snapshot, request.currentSources)
    const gaps = [...sourceReconciliation.gaps, ...(result.integrity.valid ? [] : ['evidence-integrity-gap'])]
    const current = sourceReconciliation.state === 'required' && !result.historical && result.review.state === 'accepted' ?
      { ...result, review: { ...result.review, state: 'stale' } } : result
    if (result.snapshot.domainVersion === 'q4-readiness/v1') {
      validatePrerequisites(result.snapshot)
      return { ...current, sourceReconciliation, ...projectPrerequisites(result.snapshot, gaps), ...limits() }
    }
    validateObservation(result.snapshot)
    validateFrozenCutoff(result.snapshot)
    const observation = projectObservation(result.snapshot)
    return { ...current, sourceReconciliation, observation: { ...observation, gaps: [...observation.gaps, ...gaps] }, ...limits() }
  })
}
export const readObservation = readReadiness
