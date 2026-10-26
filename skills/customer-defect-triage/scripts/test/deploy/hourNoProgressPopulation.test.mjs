import { expect, it } from 'vitest'
import { fixture, bundle, change, snapshot, http, comment, fields, DUE, ENTRY } from './hourLifecycle.fixtures.mjs'
import { OWNER } from '../snapshot/fixtures.mjs'

it('publishes assigned and unassigned customer candidates outside the scheduling queue to snapshot and HTTP', async () => {
  const assigned = bundle('BCVE-701', { [fields.release.fieldId]: { name: '2026' },
    assignee: { accountId: OWNER, displayName: 'yaoli' } })
  const unassigned = bundle('BI-702', { [fields.release.fieldId]: { name: '2026' }, assignee: null })
  const recent = bundle('BCVE-703', { [fields.release.fieldId]: { name: '2026' } }, [comment('Reproduced and isolated the cause.')])
  const closed = bundle('BCVE-704', { status: { name: 'Closed', statusCategory: { key: 'done' } } })
  const outside = bundle('BI-705', { components: [{ name: 'OUTSIDE' }] })
  change(assigned, ENTRY, [{ field: 'summary', fromString: 'Old', toString: 'Cosmetic title' }], { summary: 'Cosmetic title' })
  const h = await fixture([assigned, unassigned, recent, closed, outside], { candidateOnlyKeys: ['BCVE-701'] })
  const result = await h.refresh(DUE)
  const stored = await snapshot(h, result)
  expect(stored.noProgress.rows.map(row => row.issueKey)).toEqual(['BCVE-701', 'BI-702'])
  expect(stored.noProgress.rows[0].responsibleQe.accountId).toBe(OWNER)
  expect(stored.noProgress.rows[1].responsibleQe).toBeNull()
  const base = await http(h, result.projection)
  const body = await fetch(`${base}/api/triage?view=no-progress`).then(r => r.json())
  expect(body.totalCount).toBe(2)
  expect(result.projection.rows.find(row => row.issueKey === 'BI-705').noProgress14Days).toBe(false)
  expect(body.groups.map(group => group.count)).toEqual([1, 1])
  expect(result.projection.rows.find(row => row.issueKey === 'BCVE-701'))
    .toMatchObject({ inTriage: false, operationalMember: false, liveViewMember: false,
      sourceMembership: { legacyFetched: false, legacyStale: false, noProgressCandidate: true } })
})

it('keeps old QE-processed issues in no-progress while recent QE work resets inactivity', async () => {
  const oldWork = '2026-10-26T01:00:00.000Z'
  const qeComment = (at) => comment('Reproduced and isolated the cause.', { created: at,
    author: { accountId: OWNER, displayName: 'Yaoli Li', accountType: 'atlassian' } })
  const source = bundle('BCVE-711', { assignee: { accountId: OWNER, displayName: 'Yaoli Li' } }, [qeComment(oldWork)])
  const recent = bundle('BCVE-712', {}, [qeComment(ENTRY)])
  const h = await fixture([source, recent])
  const result = await h.refresh(DUE)
  const processed = result.projection.rows.find(row => row.issueKey === 'BCVE-711')
  expect(processed).toMatchObject({ inTriage: false, alreadyProcessed: true, eligible: false })
  expect(processed.processedBy.map(row => row.accountId)).toEqual([OWNER])
  expect(processed.sourceHistory).toEqual(expect.arrayContaining([
    expect.objectContaining({ at: oldWork, inTriage: false })]))
  expect(processed.noProgressSourceHistory).toEqual(expect.arrayContaining([
    expect.objectContaining({ at: oldWork, inTriage: true })]))
  expect((await snapshot(h, result)).noProgress.rows.map(row => [row.issueKey, row.inactivityDays]))
    .toEqual([['BCVE-711', 14]])
  const rebuilt = await (await fixture([source, recent])).refresh(DUE)
  expect(rebuilt.projection.rows.map(row => row.noProgressSourceHistory))
    .toEqual(result.projection.rows.map(row => row.noProgressSourceHistory))
})
