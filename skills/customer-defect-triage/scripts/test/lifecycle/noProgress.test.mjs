import { expect, it } from 'vitest'
import { noProgressRows } from '../../lib/lifecycle/noProgress.mjs'
import { createNoProgressSnapshot } from '../../lib/snapshot/schema.mjs'
import { projection, row, NOW, OLD, OWNER } from '../snapshot/fixtures.mjs'

const retained = (key, overrides = {}) => row(key, { affectedCustomers: 'Acme', issueType: 'Defect',
  createdAt: '2026-09-01T00:00:00.000Z', inTriage: false, enteredAt: null,
  lastMeaningfulProgressAt: null, sourceHistory: [
    { issueKey: key, createdAt: '2026-09-01T00:00:00.000Z', at: '2026-09-01T00:00:00.000Z', inTriage: true },
    { at: OLD, inTriage: false }, { at: OLD, kind: 'assignee_change', field: 'assignee' },
  ], ...overrides })

it('rebuilds retained projections independently of triage exits, with meaningful progress after processing', () => {
  const live = projection([
    retained('BCVE-1', { processedBy: [{ accountId: OWNER }], observations: [{ at: NOW, kind: 'cosmetic' }] }),
    retained('BCVE-2', { observations: [{ at: NOW, kind: 'qe_progress_comment', authorKind: 'qe' }] }),
    retained('BCVE-3', { currentAssignee: null }),
    retained('BCVE-4', { status: { statusCategory: { key: 'done' } } }),
    retained('BI-5', { scopeAssessment: { verdict: 'out-of-scope' } }),
    retained('BCVE-6', { affectedCustomers: '' }),
  ])
  expect(noProgressRows(live).map(item => item.issueKey)).toEqual(['BCVE-1', 'BCVE-3'])
  expect(createNoProgressSnapshot({ projection: live }).rows.map(item => [item.issueKey, item.inactivityDays]))
    .toEqual([['BCVE-1', 14], ['BCVE-3', 14]])
})

it('uses exact elapsed fourteen days for the independent history without altering triage generations', () => {
  const history = (at) => [{ issueKey: 'BCVE-1', enteredAt: at, at, inTriage: true }]
  const rows = [retained('BCVE-1', { noProgressSourceHistory: history(OLD) }),
    retained('BCVE-2', { noProgressSourceHistory: history('2026-10-07T01:00:00.001Z') })]
  expect(noProgressRows(projection(rows)).map(item => item.issueKey)).toEqual(['BCVE-1'])
})

it('does not reuse a triage-entry clock caused by cosmetic scheduling or label changes in retained rows', () => {
  const source = retained('BCVE-7', { enteredAt: NOW, lastMeaningfulProgressAt: NOW,
    sourceHistory: [{ issueKey: 'BCVE-7', createdAt: '2026-09-01T00:00:00.000Z',
      at: '2026-09-01T00:00:00.000Z', inTriage: false },
    { at: OLD, kind: 'status_transition', field: 'status' }, { at: NOW, inTriage: true },
    { at: NOW, kind: 'changelog', field: 'labels' }] })
  expect(noProgressRows(projection([source])).map(row => row.inactivityDays)).toEqual([14])
})

it('preserves scalar meaningful-progress evidence on retained rows that predate full history', () => {
  const rows = [retained('BCVE-8', { sourceHistory: [], lastMeaningfulProgressAt: OLD }),
    retained('BCVE-9', { sourceHistory: [], lastMeaningfulProgressAt: NOW })]
  expect(noProgressRows(projection(rows)).map(row => row.issueKey)).toEqual(['BCVE-8'])
})
