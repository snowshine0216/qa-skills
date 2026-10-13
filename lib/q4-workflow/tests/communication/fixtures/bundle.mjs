import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { canonicalJson, digestBytes } from '../../../evidence/codec.mjs'
import { recordConcern, readRiskEvidence } from '../../../risk/workflow.mjs'

export const at = '2026-10-12T10:00:00+08:00'
export const later = '2026-10-12T11:00:00+08:00'
export const unknown = reason => ({ state: 'unknown', reason })
export function sourced(facts, authority = 'human-communication', asOf = later) {
  const binding = { sourceId: 'supplied-fixture', resource: 'TEST-11', authority, asOf, facts }
  const content = canonicalJson(binding)
  return { ...binding, permitted: true, status: 'complete',
    evidence: [{ content, sha256: digestBytes(content), sanitized: true }] }
}
export const reference = result => ({ id: result.id, revisionId: result.resultRevisionId,
  digest: result.digest, expectedRevision: result.headRevisionId })
export function input(extra = {}) {
  return { apiVersion: 'q4-workflow/v1', schema: 'q4-workflow-evidence/v1', permitted: true,
    id: 'draft-11', expectedRevision: null, sourceKey: 'draft:11', actor: 'steward', recordedAt: at, ...extra }
}
export async function scenario() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4 communication '))
  const store = createEvidenceStore({ fixtureRoot: root })
  const facts = { jiraKeys: ['TEST-11'], workIds: ['work-11'], unresolved: true, consumption: true,
    scheduled: false, blockerId: null, creation: { actualAt: at, authority: 'jira-history' },
    coverage: { status: 'complete', completeHistory: true, from: at, through: at,
      omissions: [], jiraKeys: ['TEST-11'], progressIds: [], noAdvanceEstablished: true },
    impact: { credible: true, kind: 'release-impact', description: 'Required verification is blocked', actualAt: at },
    gaps: ['Required FC regression not executed', 'Customer recovery unknown'] }
  const saved = await recordConcern({ id: 'concern-11', expectedRevision: null, sourceKey: 'concern:11',
    actor: 'steward', recordedAt: at, facts, source: sourced(facts, 'jira-history', at) }, { store })
  if (saved.exitCode) throw new Error(JSON.stringify(saved))
  const concern = await readRiskEvidence('concern-11', { store })
  return { root, store, concern, dependencies: { store }, dispose: () => rmSync(root, { recursive: true, force: true }) }
}
export const draftInput = concern => input({ concern: reference(concern),
  recipients: unknown('Not selected'), owner: { state: 'proposed', value: 'Engineering' },
  deadline: unknown('No commitment supplied'), action: 'Obtain required check evidence' })
export const review = (result, extra = {}) => input({ id: result.id, expectedRevision: result.headRevisionId,
  revisionId: result.resultRevisionId, digest: result.digest, sourceKey: 'review:'+result.resultRevisionId,
  reviewer: 'steward', reviewedAt: later, action: 'accept', ...extra })
export function eventInput(current, original, type, extra = {}) {
  const facts = { eventId: 'event-'+type, type, actor: 'human-'+type,
    actualAt: later, concern: original.snapshot.draft.concern,
    draftRevision: { id: original.id, revisionId: original.resultRevisionId, digest: original.digest }, ...extra }
  return input({ id: current.id, expectedRevision: current.headRevisionId, recordedAt: later,
    sourceKey: 'event:'+facts.eventId, event: { ...facts, source: sourced(facts) } })
}
