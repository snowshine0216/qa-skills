import { dispatch } from './processes.mjs'
import { sha } from './installation.mjs'

const now = '2026-10-16T12:00:00+08:00'
export async function source(f, facts, authority = 'jira-history') {
  const { canonicalJson } = await f.module('lib/q4-workflow/evidence/codec.mjs')
  const content = canonicalJson({ sourceId: 'installed-source', resource: 'BCIN-1', authority, asOf: now, facts })
  return { sourceId: 'installed-source', resource: 'BCIN-1', authority, asOf: now, facts, permitted: true,
    status: 'complete', evidence: [{ sanitized: true, content, sha256: sha(content) }] }
}
export async function reviewedProgress(f, workId) {
  const facts = { concernId: 'concern-installed', jiraKeys: ['BCIN-1'], workIds: [workId],
    actualAt: '2026-10-15T12:00:00+08:00', classification: 'finding', reproducible: true,
    description: 'Supplied reproducible finding in the exact installed prompt scope' }
  dispatch(f, 'risk-progress', ['progress'], { id: 'progress-installed', expectedRevision: null,
    sourceKey: 'installed:progress', actor: 'fixture-steward', recordedAt: now, facts, source: await source(f, facts) })
  const result = dispatch(f, 'risk-progress', ['read', '--id', 'progress-installed'])
  return dispatch(f, 'risk-progress', ['review'], { id: result.id, expectedRevision: result.headRevisionId,
    revisionId: result.resultRevisionId, digest: result.digest, sourceKey: 'installed:progress:review',
    reviewer: 'synthetic-reviewer', reviewedAt: now, action: 'accept' })
}
const exact = read => ({ id: read.id, revisionId: read.resultRevisionId, digest: read.digest, expectedRevision: read.headRevisionId })
export async function riskChain(f, fc) {
  const progress = await reviewedProgress(f, fc.first.workId)
  const facts = { jiraKeys: ['BCIN-1'], workIds: [fc.first.workId], unresolved: true, consumption: true, scheduled: false,
    blockerId: null, creation: { actualAt: '2026-10-01T12:00:00+08:00', authority: 'jira-history' },
    coverage: { status: 'complete', completeHistory: true, from: '2026-10-01T12:00:00+08:00', through: now,
      jiraKeys: ['BCIN-1'], progressIds: ['progress-installed'], omissions: [] },
    impact: { credible: true, kind: 'release-impact', description: 'Required verification and customer recovery remain uncertain', actualAt: now },
    gaps: ['Customer recovery unknown', 'Operational source completeness unverified'] }
  dispatch(f, 'risk-progress', ['concern'], { id: 'concern-installed', expectedRevision: null, sourceKey: 'installed:concern',
    actor: 'fixture-steward', recordedAt: now, facts, source: await source(f, facts) })
  const concern = dispatch(f, 'risk-progress', ['read', '--id', 'concern-installed'])
  dispatch(f, 'risk-progress', ['review'], { id: concern.id, expectedRevision: concern.headRevisionId,
    revisionId: concern.resultRevisionId, digest: concern.digest, sourceKey: 'installed:concern:review',
    reviewer: 'synthetic-reviewer', reviewedAt: now, action: 'accept' })
  const reviewed = dispatch(f, 'risk-progress', ['read', '--id', concern.id])
  const reference = { ...exact(reviewed), headRevisionId: reviewed.headRevisionId }
  const input = { apiVersion: 'q4-workflow/v1', permitted: true, sourceKey: 'installed:checkin', actor: 'fixture-operator',
    expectedRevision: null, concernRef: reference, triggers: ['daily', 'event'], interrupted: true,
    calendar: { status: 'unknown', reason: 'Synthetic manual calendar only' },
    driverReceipt: { status: 'unavailable', sourceId: 'dot', reason: 'Explicit manual fixture driver' },
    answers: [{ key: 'impact', state: 'unknown', reason: 'No actual customer source' }] }
  const checkin = dispatch(f, 'risk-progress', ['checkin', 'start', '--now', now], input)
  const continued = dispatch(f, 'risk-progress', ['checkin', 'continue', '--now', now], { ...input,
    sourceKey: 'installed:checkin:continue', expectedRevision: checkin.revisionId, interrupted: false,
    resume: { revisionId: checkin.revisionId, digest: checkin.snapshotDigest },
    answers: [{ key: 'decision', state: 'not-applicable', reason: 'No decision in supplied scope' }] })
  const draft = dispatch(f, 'risk-communication', ['draft'], { apiVersion: 'q4-workflow/v1', schema: 'q4-workflow-evidence/v1', permitted: true,
    id: 'draft-installed', expectedRevision: null, sourceKey: 'installed:draft', actor: 'fixture-steward', recordedAt: now,
    concern: exact(reviewed), recipients: { state: 'unknown', reason: 'Not selected' },
    owner: { state: 'proposed', value: 'Engineering' }, deadline: { state: 'unknown', reason: 'No commitment supplied' },
    action: 'Retain exact target evidence and request owner decision' })
  const reviewedDraft = dispatch(f, 'risk-communication', ['review'], { apiVersion: 'q4-workflow/v1', schema: 'q4-workflow-evidence/v1', permitted: true, actor: 'fixture-steward', recordedAt: now, id: draft.id, expectedRevision: draft.headRevisionId,
    revisionId: draft.resultRevisionId, digest: draft.digest, sourceKey: 'installed:draft:review',
    reviewer: 'synthetic-reviewer', reviewedAt: now, action: 'accept' })
  const aging = dispatch(f, 'risk-progress', ['project', '--id', concern.id, '--now', now])
  return { facts, progress, concern: reviewed, checkin, continued, draft, reviewedDraft, aging }
}
