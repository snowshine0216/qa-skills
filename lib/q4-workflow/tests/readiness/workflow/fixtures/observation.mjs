import { recordObservation, recordObservationEvent } from '../../../../readiness/workflow/api.mjs'
import { importGoalEvidence, readGoalEvidence, reviewGoalEvidence } from '../../../../goals/api.mjs'
import { snapshot, request as goalRequest, known, unknown } from '../../../goals/fixtures/inventory.mjs'
import { digestValue } from '../../../../evidence/codec.mjs'
import { instant, request } from './register.mjs'

export async function observation(deps, firstMembership = known(true)) {
  const payload = snapshot()
  const dispositions = ['blocked', 'failed', 'interrupted', 'no-output', 'uncaptured', 'pending']
  payload.goals[0].units = dispositions.map((disposition, index) => ({ id: 'unit-' + (index + 1), underlyingWorkId: 'W' + (index + 1),
    membership: index === 0 ? firstMembership : known(true), applicability: known(true), artifact: unknown('No saved FC outcome'), disposition,
    surface: 'Library', sourceIds: ['register'], resourceRefs: [] }))
  await importGoalEvidence(goalRequest(payload), deps)
  const inventory = await readGoalEvidence({ id: payload.inventoryId }, deps)
  const reviewed = await reviewGoalEvidence({ id: inventory.id, expectedRevision: inventory.headRevisionId,
    revisionId: inventory.resultRevisionId, digest: inventory.digest, action: 'accept', reviewer: 'fixture-owner',
    sourceKey: 'fixture:inventory-review', reviewedAt: instant }, deps)
  return { domainVersion: 'q4-observation/v1', id: 'observation-fixture', mode: 'offline', hypothetical: true,
    scope: 'personal-Library', asOf: instant, sources: payload.sources, review: { state: 'pending' },
    inventoryRef: { id: reviewed.id, revisionId: reviewed.headRevisionId, digest: reviewed.digest },
    declaration: { eligibilityRule: 'Independently assigned eligible FC works', ruleVersion: 'v1', identityRule: 'underlyingWorkId',
      orderRule: 'Frozen source order', orderedUnitIds: payload.goals[0].units.map(unit => unit.id), declaredAt: instant,
      stopRule: { maxWorks: 5, elapsedCalendarWeeks: 2 } }, events: [] }
}
export function observationRequest(payload) { return request(payload, 'observation-register', 'fixture:observation:v1') }
export function eventRequest(detail, event, index = 1) {
  return { apiVersion: 'q4-workflow/v1', permitted: true, id: detail.id, expectedRevision: detail.headRevisionId,
    sourceKey: 'fixture:event:' + index, actor: 'fixture-steward', recordedAt: event.actualAt, event }
}
export function startEvent(detail) {
  const proof = { separatelyAuthorized: true, action: 'observation-start', scope: detail.snapshot.scope,
    inventoryDigest: detail.snapshot.inventoryRef.digest, declarationDigest: digestValue(detail.snapshot.declaration),
    actualAt: '2026-10-16T11:00:00+08:00', sourceId: 'register', mode: 'offline', hypothetical: true }
  return { type: 'start', ...proof, evidence: detail.snapshot.sources[0].evidence,
    review: { state: 'accepted', reviewer: 'fixture-source-owner', reviewedAt: '2026-10-16T10:30:00+08:00', digest: digestValue(proof) } }
}
export async function started(deps) {
  const frozen = await recordObservation(observationRequest(await observation(deps)), deps)
  return recordObservationEvent(eventRequest(frozen, startEvent(frozen)), deps)
}
export const admission = (unitId, index) => ({ type: 'admission', unitId, sourceId: 'register',
  actualAt: `2026-10-16T${String(11 + index).padStart(2, '0')}:00:00+08:00`, reason: 'Frozen independent eligibility',
  attempts: index === 1 ? [{ attemptId: 'a1', state: 'failed', usage: { envelope: null } }, { attemptId: 'a2', state: 'interrupted' }] : [],
  rootPRs: index === 1 ? ['repo#1', 'repo#2'] : [], resources: [], omissions: ['Unmeasured usage'], outstanding: ['No saved FC outcome'] })

