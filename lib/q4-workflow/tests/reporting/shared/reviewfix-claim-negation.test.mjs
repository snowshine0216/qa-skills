import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes } from '../../../evidence/codec.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment, reviewWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { continueMonthlyScorecard, reviewMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { authored } from './fixtures/source-bundle.mjs'
import { fixture as monthlyFixture, supplied } from '../monthly/fixtures/workflow.mjs'
import { treeBindings } from '../customer-facts/fixtures/installation.mjs'

async function preparedFixture(kind) {
  if (kind === 'monthly') {
    const f = await monthlyFixture()
    return { ...f, bundle: supplied(f.prepared), adopt: continueMonthlyScorecard, review: reviewMonthlyScorecard }
  }
  const f = await setup(), prepared = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
  return { ...f, prepared, bundle: authored(prepared), adopt: continueWeeklyAlignment, review: reviewWeeklyAlignment }
}
function adoption(f, kind, line) {
  const markdown = f.bundle[kind].markdown + '\n' + line + '\n'
  return { apiVersion: 'q4-workflow/v1', permitted: true, id: f.prepared.id,
    expectedRevision: f.prepared.revisionId, sourceKey: 'negation:adopt', actor: 'fixture-author',
    adoptedAt: '2026-10-16T16:07:00+08:00',
    authored: { ...f.bundle, [kind]: { markdown, sha256: digestBytes(markdown) } } }
}
const rejected = [
  'No delays; all six goals are achieved.',
  'No delays, all six goals are achieved.',
  'No delays but all six goals are achieved.',
  'No delays and all six goals are achieved.',
  'All six goals are achieved; no delays.',
  'All six goals are achieved, but sources are not checked.',
  'Cost saving is confirmed; customer recovery remains unknown.',
  'Customer recovery remains unknown; cost saving is confirmed.',
  'Effort saving is measured, but unrelated sources are not checked.',
  'Sources are unknown and full coverage is confirmed.',
  'Full coverage is confirmed and sources are unknown.',
  'No combined AI success score; weighted performance rating is established.',
  'Combined AI success score is unknown and weighted performance rating is established.',
  'Weighted performance rating is established and combined AI success score is unknown.',
  'Not only all six goals are achieved.',
  'No delays all six goals are achieved.',
]
const bounded = [
  'Not all six goals are achieved.',
  'It is not true that all six goals are achieved.',
  'Unknown whether all six goals are achieved.',
  'No 100% coverage is established.',
  'Combined AI success score is unknown.',
  'Weighted performance rating remains unverified.',
  'Combined AI success score is not established.',
  'Customer recovery is not established; no 100% attainment is claimed.',
]
const storeBytes = f => treeBindings(f.root).map(({ path }) => ({ path, bytes: readFileSync(join(f.root, path)) }))

test.each(['weekly', 'monthly'].flatMap(kind => rejected.map(line => [kind, line])))
('%s rejects unrelated negation in %s before adoption', async (kind, line) => {
  const f = await preparedFixture(kind)
  try {
    const before = await f.store.read(f.prepared.id), savedBytes = storeBytes(f)
    expect(f.prepared.snapshot.projection.attainment.state).toBe('not-evaluated')
    const result = await f.adopt(adoption(f, kind, line), { store: f.store })
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_REPORT_CLAIM', save: { verified: false } })
    expect(await f.store.read(f.prepared.id)).toEqual(before)
    expect(storeBytes(f)).toEqual(savedBytes)
  } finally { f.cleanup() }
})

test.each(['weekly', 'monthly'].flatMap(kind => bounded.map(line => [kind, line])))
('%s preserves explicitly bounded prose %s through exact review', async (kind, line) => {
  const f = await preparedFixture(kind)
  try {
    const draft = await f.adopt(adoption(f, kind, line), { store: f.store })
    expect(draft).toMatchObject({ exitCode: 0, status: 'draft' })
    const reviewed = await f.review({ id: draft.id, expectedRevision: draft.headRevisionId,
      revisionId: draft.resultRevisionId, digest: draft.digest, sourceKey: 'negation:review', reviewer: 'fixture-reviewer',
      action: 'accept', reviewedAt: '2026-10-16T16:10:00+08:00', binding: draft.binding }, { store: f.store })
    expect(reviewed).toMatchObject({ exitCode: 0, review: { state: 'accepted' } })
    expect(reviewed.snapshot.projection.attainment.state).toBe('not-evaluated')
    expect(reviewed.snapshot.documents[kind].markdown).toContain(line)
  } finally { f.cleanup() }
})
