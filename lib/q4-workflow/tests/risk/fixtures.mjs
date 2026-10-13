import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { canonicalJson, digestBytes } from '../../evidence/codec.mjs'
import { reviewExactRevision } from '../../review/workflow.mjs'
export const eventAt = '2026-10-01T10:00:00+08:00'
export const recordedAt = '2026-10-15T10:00:00+08:00'
export function source(facts, asOf = recordedAt, authority = 'jira-history') {
  const binding = { sourceId: 'fixture-source', resource: 'TEST-9', authority, asOf, facts }
  const content = canonicalJson(binding)
  return { ...binding, permitted: true, status: 'complete', principal: { state: 'unknown', reason: 'Offline fixture' },
    evidence: [{ content, sha256: digestBytes(content), sanitized: true }] }
}
export const progress = (changes = {}) => ({ concernId: 'concern-9', jiraKeys: ['TEST-9'],
  actualAt: eventAt, classification: 'finding', description: 'Minimal reproduction identifies the failing prompt',
  reproducible: true, ...changes })
export const concern = (now = recordedAt, changes = {}) => ({ jiraKeys: ['TEST-9'], workIds: ['work-9'],
  unresolved: true, consumption: true, scheduled: false, blockerId: null,
  coverage: { status: 'complete', completeHistory: true, from: '2026-09-30T10:00:00+08:00', through: now,
    jiraKeys: ['TEST-9'], progressIds: ['progress-9'], omissions: [] },
  creation: { actualAt: '2026-09-30T10:00:00+08:00', authority: 'jira-history' }, impact: null, ...changes })
export function setup() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-risk-'))
  return { root, store: createEvidenceStore({ fixtureRoot: root }) }
}
export const request = (id, facts, extra = {}) => ({ id, expectedRevision: null, sourceKey: 'fixture:'+id,
  actor: 'fixture-steward', recordedAt, facts, source: source(facts), ...extra })
export async function accept(record, store, extra = {}) {
  return reviewExactRevision({ id: record.id, expectedRevision: record.revisionId, revisionId: record.revisionId,
    digest: record.digest, sourceKey: 'review:'+record.revisionId, reviewer: 'fixture-reviewer',
    reviewedAt: recordedAt, action: 'accept', ...extra }, { store })
}
export async function reviewedScenario(operations, { now = recordedAt, events = [progress()], facts, review = true } = {}) {
  const { root, store } = setup()
  const progressIds = []
  for (const [index, event] of events.entries()) {
    const id = index ? 'progress-'+index : 'progress-9'
    progressIds.push(id)
    const saved = await operations.recordProgress(request(id, event, { recordedAt: now, source: source(event, now) }), { store })
    if (saved.exitCode !== 0) throw new Error(JSON.stringify(saved))
    if (review) await accept(saved, store, { reviewedAt: now })
  }
  const c = facts ?? concern(now, { coverage: { ...concern(now).coverage, progressIds } })
  const saved = await operations.recordConcern(request('concern-9', c, { recordedAt: now, source: source(c, now) }), { store })
  if (saved.exitCode !== 0) throw new Error(JSON.stringify(saved))
  if (review) await accept(saved, store, { reviewedAt: now })
  return { root, store, saved }
}
