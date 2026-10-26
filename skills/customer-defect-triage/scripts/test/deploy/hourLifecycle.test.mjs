import { expect, it } from 'vitest'
import { fixture, bundle, fields, change, releaseChange, snapshot, http, ENTRY, comment } from './hourLifecycle.fixtures.mjs'

it('preserves triage entry while cosmetic scheduling changes leave customer inactivity unchanged', async () => {
  const source = bundle('BCVE-1054', { [fields.release.fieldId]: { name: '2026' } })
  const h = await fixture([source])
  const before = await h.refresh('2026-11-08T00:00:00.000Z')
  expect(before.projection.rows[0].inTriage).toBe(false)
  change(source, ENTRY, [releaseChange('2026', 'Unscheduled')], { [fields.release.fieldId]: { name: 'Unscheduled' } })
  const result = await h.refresh()
  expect(result.projection.rows[0].inTriage).toBe(true)
  expect((await snapshot(h, result)).noProgress.rows.map(row => [row.issueKey, row.inactivityDays]))
    .toEqual([['BCVE-1054', 39]])
  expect(JSON.stringify(h.posted.at(-1))).toContain('Open all 1 no-progress issues')
  const base = await http(h, result.projection)
  const body = await fetch(`${base}/api/triage?view=no-progress`).then(r => r.json())
  expect(body.totalCount).toBe(1)
  expect(result.projection.rows[0]).toMatchObject({ enteredAt: ENTRY, lastMeaningfulProgressAt: ENTRY })
})

it('keeps the literal acknowledgement stale through the actual refresh and captured reminder', async () => {
  const h = await fixture([bundle('BCVE-1054', { updated: ENTRY }, [
    comment('Acknowledged; still waiting, no progress.'),
  ])])
  const result = await h.refresh()
  expect(result.projection.rows[0]).toMatchObject({ inTriage: true, processedBy: [],
    lastMeaningfulProgressAt: '2026-10-01T00:00:00.000Z' })
  expect((await snapshot(h, result)).noProgress.rows.map(row => row.issueKey)).toEqual(['BCVE-1054'])
  expect(JSON.stringify(h.posted.at(-1))).toContain('Open all 1 no-progress issues')
})
