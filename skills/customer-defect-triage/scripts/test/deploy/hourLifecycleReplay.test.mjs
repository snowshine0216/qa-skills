import { expect, it } from 'vitest'
import { fixture, bundle, fields, change, releaseChange, snapshot, ENTRY, DUE } from './hourLifecycle.fixtures.mjs'

it.each(['BCVE', 'BCFR', 'BI'])('reconstructs %s exit/re-entry on first hydration and after restart/rebuild', async project => {
  const source = bundle(`${project}-1054`)
  change(source, '2026-11-07T01:00:00.000Z', [releaseChange('Unscheduled', '2026')], {
    [fields.release.fieldId]: { name: '2026' },
  })
  const h = await fixture([source])
  expect((await h.refresh('2026-11-08T00:00:00.000Z')).projection.rows[0].inTriage).toBe(false)
  change(source, ENTRY, [releaseChange('2026', 'Unscheduled')], { [fields.release.fieldId]: { name: 'Unscheduled' } })
  const result = await h.refresh()
  const row = result.projection.rows[0]
  expect(row).toMatchObject({ enteredAt: ENTRY, lifecycleGeneration: 2, lastMeaningfulProgressAt: ENTRY })
  expect(row.generations[0].exitedAt).toBe('2026-11-07T01:00:00.000Z')
  expect((await snapshot(h, result)).noProgress.rows.map(row => [row.issueKey, row.inactivityDays]))
    .toEqual([[`${project}-1054`, 39]])
  const restarted = await h.refresh('2026-11-09T02:00:00.000Z')
  const rebuilt = await (await fixture([source])).refresh()
  for (const current of [restarted, rebuilt]) {
    expect(current.projection.rows[0].generations).toEqual(row.generations)
    expect(current.projection.rows[0].lastMeaningfulProgressAt).toBe(ENTRY)
  }
})

it.each(['BCVE', 'BI'])('recovers %s after closure/reopen using retained Jira resolution and status history', async project => {
  const source = bundle(`${project}-1054`)
  change(source, '2026-11-07T01:00:00.000Z', [
    { field: 'status', fromString: 'Open', toString: 'Closed' },
    { field: 'resolution', fromString: null, toString: 'Fixed' },
  ], { status: { name: 'Closed', statusCategory: { key: 'done' } }, resolution: { name: 'Fixed' } })
  // Closed BI issues are absent from intake; legacy retained candidates still cannot be stale.
  const h = await fixture([source])
  const closed = await h.refresh('2026-11-08T00:00:00.000Z')
  const { noProgressRows } = await import('../../lib/lifecycle/noProgress.mjs')
  expect(noProgressRows(closed.projection)).toEqual([])
  change(source, ENTRY, [
    { field: 'status', fromString: 'Closed', toString: 'Open' },
    { field: 'resolution', fromString: 'Fixed', toString: null },
  ], { status: { name: 'Open', statusCategory: { key: 'new' } }, resolution: null })
  const reopened = await h.refresh()
  expect(reopened.projection.rows[0]).toMatchObject({ inTriage: true, enteredAt: ENTRY, lifecycleGeneration: 2 })
  expect((await snapshot(h, reopened)).noProgress.rows).toEqual([])
  const rebuilt = await (await fixture([source])).refresh()
  expect(rebuilt.projection.rows[0].generations).toEqual(reopened.projection.rows[0].generations)
})

it('uses exact fourteen times twenty-four hours after customer scope entry, including weekends', async () => {
  const sources = ['2026-10-26T01:00:00.000Z', '2026-10-26T01:00:00.001Z'].map((at, i) => {
    const source = bundle(`BCVE-${i + 1}`)
    change(source, at, [{ field: 'Affected Customers', fieldId: fields.affectedCustomers.fieldId,
      fromString: '', toString: 'Acme' }], {})
    return source
  })
  const h = await fixture(sources)
  const result = await h.refresh(DUE)
  expect((await snapshot(h, result)).noProgress.rows.map(row => [row.issueKey, row.inactivityDays])).toEqual([['BCVE-1', 14]])
  expect(result.projection.rows.map(row => row.noProgress14Days)).toEqual([true, false])
})

it('backfills from creation/earliest retained qualifying Jira event, never a later fetch or cosmetic update', async () => {
  const initial = bundle('BCVE-1')
  const retained = bundle('BI-1')
  change(retained, '2026-10-10T00:00:00.000Z', [{ field: 'assignee', fromString: 'Support', toString: 'Support' }], {})
  change(retained, ENTRY, [{ field: 'summary', fromString: 'Old title', toString: 'New title' }], { summary: 'New title' })
  const h = await fixture([initial, retained])
  const result = await h.refresh()
  const rows = result.projection.rows
  expect(rows.map(row => row.enteredAt)).toEqual(['2026-10-01T00:00:00.000Z', '2026-10-10T00:00:00.000Z'])
  expect((await snapshot(h, result)).noProgress.rows.map(row => row.issueKey)).toEqual(['BCVE-1', 'BI-1'])
  expect((await h.refresh('2026-11-10T01:00:00.000Z')).projection.rows.map(row => row.enteredAt))
    .toEqual(rows.map(row => row.enteredAt))
})

it('does not change the active membership or clock of an open issue with a retained resolution', async () => {
  const h = await fixture([bundle('BCVE-1', { resolution: { name: 'Fixed' } })])
  const result = await h.refresh()
  expect(result.projection.rows[0].inTriage).toBe(true)
  expect((await snapshot(h, result)).noProgress.rows.map(row => row.issueKey)).toEqual(['BCVE-1'])
})
