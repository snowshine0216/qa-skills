import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const NOW = '2026-10-15T15:00:00+08:00'
const synthesis = {
  symptom: 'Export fails', impact: 'One tenant', scope: 'export path',
  cause: 'null deref in exporter', workaroundOrFix: 'PR #9 guards null',
  verificationState: 'exact-target confirmed', residualRisk: 'none known',
  nextAction: 'Monitor', lesson: 'Null-guard exports', sourceLinks: ['work-pf-1'] }

function space() {
  const base = workspace(); const ownerHome = join(base.root, 'rca-home'); mkdirSync(ownerHome); spaces.push(base)
  const write = value => { const path = join(base.root, `i-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const draft = request => runQaProgressCli(['draft-rca', '--input', write(request), '--fixture-root', base.store, '--rca-owner-root', ownerHome])
  const review = request => runQaProgressCli(['review-batch', '--input', write(request), '--fixture-root', base.store])
  return { ...base, ownerHome, draft, review }
}

const product = (extras = {}) => ({
  now: NOW, actor: 'rca-bot', issueKey: 'BCIN-201', issueId: '201', episodeId: 'BCIN-201:episode-1',
  path: 'product-fix', synthesis, ...extras })

test('AC31 Built/merged/Done without exact-target verification drafts no RCA', async () => {
  const s = space()
  const result = await s.draft(product({ jira: { status: 'Done', built: true }, delivery: { merged: true, pr: 9 },
    verification: null }))
  expect(result).toMatchObject({ exitCode: 0, disposition: 'awaiting-verification-evidence', draft: null,
    claims: { jiraProxySupported: true, productFixed: false, customerRecovery: false } })
})

test('AC32 verified product fix drafts unreviewed RCA while FC review still pending', async () => {
  const s = space()
  const result = await s.draft(product({
    verification: { workId: 'work-pf-1', revisionId: 'rev-pf', digest: 'c'.repeat(64), saveStatus: 'saved',
      readback: true, verdict: 'confirmed', fcReview: 'pending' },
    candidate: { revision: 'abc', pr: 9 } }))
  expect(result).toMatchObject({ exitCode: 0, disposition: 'drafted', draft: { review: 'unreviewed', path: 'product-fix' },
    gates: { fcHumanAcceptance: 'not-required' }, claims: { customerRecovery: false } })
})

test('AC33 combined batch keeps independent decisions; accepted failed FC stays failed', async () => {
  const s = space()
  const drafted = await s.draft(product({
    verification: { workId: 'work-pf-1', revisionId: 'rev-pf', digest: 'c'.repeat(64), saveStatus: 'saved',
      readback: true, verdict: 'failed', fcReview: 'pending' }, candidate: { revision: 'abc', pr: 9 } }))
  // Product fix path with failed verdict should not draft - adjust: AC33 is about batch review of already-present items
  const batch = await s.review({ now: NOW, actor: 'reviewer', items: [
    { kind: 'verification', entityId: 'work-pf-1', revisionId: 'rev-pf', digest: 'c'.repeat(64), verdict: 'failed' },
    { kind: 'rca', entityId: 'BCIN-201:episode-1', revisionId: 'rca-1', digest: 'd'.repeat(64) },
    { kind: 'lesson', entityId: 'lesson-1', revisionId: 'l1', digest: 'e'.repeat(64) },
    { kind: 'plan', entityId: 'plan-1', revisionId: 'p1', digest: 'f'.repeat(64) }] })
  expect(batch.exitCode).toBe(0)
  expect(batch.batch.items).toHaveLength(4)
  const decided = await s.review({ now: '2026-10-15T15:10:00+08:00', actor: 'reviewer', batchId: batch.batch.batchId, decisions: [
    { entityId: 'work-pf-1', action: 'accept' },
    { entityId: 'BCIN-201:episode-1', action: 'reject', reason: 'cause too thin' },
    { entityId: 'lesson-1', action: 'accept' },
    { entityId: 'plan-1', action: 'defer' }] })
  expect(decided.items.find(item => item.entityId === 'work-pf-1')).toMatchObject({ decision: 'accept', verdict: 'failed' })
  expect(decided.items.find(item => item.entityId === 'BCIN-201:episode-1')).toMatchObject({ decision: 'reject' })
  expect(decided.items.find(item => item.entityId === 'lesson-1')).toMatchObject({ decision: 'accept' })
})

test('AC34 same-episode path change appends RCA lineage; distinct episode is related; reread does not rewrite', async () => {
  const s = space()
  const first = await s.draft(product({
    path: 'workaround',
    workaround: { description: 'temp filter', effective: true, verified: true, target: { artifact: 'a', environment: 'e', configuration: 'c' },
      configuration: 'c', scope: 'one case', limitations: 'temp', residualRisk: { state: 'known', value: 'needs product fix' } },
    verification: { workId: 'work-wa', revisionId: 'rev-wa', digest: 'a'.repeat(64), saveStatus: 'saved', readback: true },
    synthesis: { ...synthesis, workaroundOrFix: 'temp filter', verificationState: 'workaround verified', cause: 'unknown' } }))
  expect(first.disposition).toBe('drafted')
  const promoted = await s.draft(product({
    path: 'product-fix',
    verification: { workId: 'work-pf-1', revisionId: 'rev-pf', digest: 'c'.repeat(64), saveStatus: 'saved',
      readback: true, verdict: 'confirmed', fcReview: 'pending' },
    candidate: { revision: 'abc', pr: 9 }, priorDispatchKey: first.draft.canonical.dispatchKey ?? null }))
  expect(promoted).toMatchObject({ disposition: 'drafted', draft: { lineage: 'append', path: 'product-fix' } })
  expect(promoted.draft.canonical.lineageId).toBe(first.draft.canonical.lineageId)
  const other = await s.draft(product({ episodeId: 'BCIN-201:episode-2',
    verification: { workId: 'work-pf-2', revisionId: 'rev-2', digest: '9'.repeat(64), saveStatus: 'saved',
      readback: true, verdict: 'confirmed', fcReview: 'pending' }, candidate: { revision: 'def', pr: 10 } }))
  expect(other.draft.canonical.lineageId).not.toBe(first.draft.canonical.lineageId)
  expect(other.draft.relatedEpisode).toEqual({ episodeId: 'BCIN-201:episode-1', relation: 'distinct-resolution-episode' })
  const reread = await s.draft(product({
    verification: { workId: 'work-pf-1', revisionId: 'rev-pf', digest: 'c'.repeat(64), saveStatus: 'saved',
      readback: true, verdict: 'confirmed', fcReview: 'pending' }, candidate: { revision: 'abc', pr: 9 } }))
  expect(reread.draft.replay).toBe(true)
})
