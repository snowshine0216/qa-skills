import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { canonicalJson, digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { recordConcern, readRiskEvidence } from '../../../../../lib/q4-workflow/risk/workflow.mjs'
import * as operations from '../../../../../lib/q4-workflow/communication/workflow.mjs'

const at = '2026-10-12T10:00:00+08:00'
function source(facts, authority) {
  const binding = { sourceId: 'synthetic-selftest', resource: 'SELF-11', authority, asOf: at, facts }
  const content = canonicalJson(binding)
  return { ...binding, permitted: true, status: 'complete', evidence: [{ content, sanitized: true, sha256: digestBytes(content) }] }
}
const reference = result => ({ id: result.id, revisionId: result.resultRevisionId, digest: result.digest, expectedRevision: result.headRevisionId })
const input = extra => ({ apiVersion: 'q4-workflow/v1', schema: 'q4-workflow-evidence/v1', permitted: true,
  id: 'self-draft', actor: 'synthetic-user', recordedAt: at, sourceKey: 'self:draft', expectedRevision: null, ...extra })
async function seed(store) {
  const facts = { jiraKeys: ['SELF-11'], workIds: [], unresolved: true, consumption: true, scheduled: false,
    blockerId: null, creation: { actualAt: at, authority: 'jira-history' },
    coverage: { status: 'complete', completeHistory: true, from: at, through: at,
      omissions: [], jiraKeys: ['SELF-11'], progressIds: [] }, gaps: ['Required FC unknown', 'Customer recovery unknown'] }
  const saved = await recordConcern({ id: 'self-concern', expectedRevision: null, sourceKey: 'self:concern',
    actor: 'synthetic-user', recordedAt: at, facts, source: source(facts, 'jira-history') }, { store })
  if (saved.exitCode) throw new Error(saved.error)
  return readRiskEvidence('self-concern', { store })
}
async function exercise(store) {
  const dependencies = { store }, concern = await seed(store)
  const unknown = { state: 'unknown', reason: 'Synthetic unselected field' }
  const draft = await operations.draftRiskCommunication(input({ concern: reference(concern),
    recipients: unknown, owner: unknown, deadline: unknown, action: 'Obtain FC evidence' }), dependencies)
  const facts = { eventId: 'self-ack', type: 'acknowledgment', actor: 'synthetic-recipient', actualAt: at,
    concern: reference(concern), draftRevision: { id: draft.id, revisionId: draft.resultRevisionId, digest: draft.digest } }
  const ack = await operations.importCommunicationEvent(input({ expectedRevision: draft.headRevisionId, sourceKey: 'self:ack',
    event: { ...facts, source: source(facts, 'human-communication') } }), dependencies)
  const decision = { decisionId: 'self-containment', type: 'containment', actor: 'synthetic-owner', actualAt: at,
    description: 'Synthetic exact artifact containment', concern: reference(concern) }
  const pending = await operations.recordConcernDecision(input({ id: concern.id, expectedRevision: concern.headRevisionId,
    sourceKey: 'self:decision', concern: reference(concern), decision: { ...decision, source: source(decision, 'containment-evidence') } }), dependencies)
  const authority = { type: 'user-review', concernId: concern.id, revisionId: pending.resultRevisionId,
    digest: pending.digest, reviewer: 'synthetic-user', actualAt: at }
  const closed = await operations.reviewConcernDecision(input({ id: concern.id, expectedRevision: pending.headRevisionId,
    revisionId: pending.resultRevisionId, digest: pending.digest, sourceKey: 'self:review', action: 'accept',
    reviewer: 'synthetic-user', reviewedAt: at, authority: source(authority, 'user-review') }), dependencies)
  const contradiction = { decisionId: 'self-contradiction', type: 'reopening', actor: 'synthetic-owner', actualAt: at,
    description: 'Synthetic contradictory artifact', concern: reference(closed), contradicts: pending.resultRevisionId }
  const reopened = await operations.reopenConcern(input({ id: concern.id, expectedRevision: closed.headRevisionId,
    concern: reference(closed), sourceKey: 'self:reopen', decision: { ...contradiction, source: source(contradiction, 'contradictory-evidence') } }), dependencies)
  return { draftPending: draft.review?.state === 'pending', acknowledgmentNotDelivery: ack.communication?.delivery.state === 'unknown' &&
    ack.communication?.acknowledgment.state === 'known', exactContainment: closed.concernState === 'contained',
    contradictionReopens: reopened.concernState === 'active' && reopened.reopened === true }
}
export async function runSelfTest() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'risk communication selftest '))
  try {
    const checks = await exercise(createEvidenceStore({ fixtureRoot: root }))
    return { apiVersion: 'q4-workflow/v1', exitCode: Object.values(checks).every(Boolean) ? 0 : 3,
      syntheticOnly: true, checks, gaps: ['Actual human communication and principal access unverified'] }
  } catch (error) { return { apiVersion: 'q4-workflow/v1', exitCode: 3, syntheticOnly: true, error: error.message } }
  finally { rmSync(root, { recursive: true, force: true }) }
}
