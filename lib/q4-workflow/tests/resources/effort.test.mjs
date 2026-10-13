import { expect, test } from 'vitest'
import { importResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known, unknown } from './fixtures.mjs'

test('parallel actors add person-minutes while overlapping elapsed intervals union and waiting remains separate', async () => {
  const data = resources()
  data.effort = ['operator', 'reviewer'].map((actor, i) => ({ sourceId: 'log-one', id: 'actor-' + i,
    actor, category: 'review', attemptId: 'attempt-one', minutes: known(10) }))
  data.intervals = ['operator', 'reviewer'].map(actor => ({ id: actor, sourceId: 'log-one', kind: 'elapsed',
    start: '2026-10-13T10:00:00+08:00', end: '2026-10-13T10:10:00+08:00', provenance: 'manual-log' }))
  data.intervals.push({ id: 'wait', sourceId: 'log-one', kind: 'waiting', start: '2026-10-13T10:10:00+08:00',
    end: '2026-10-13T10:15:00+08:00', provenance: 'manual-log' })
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.effort.personMinutes).toBe(20)
  expect(saved.resources.timing.elapsed).toMatchObject({ minutes: 10 })
  expect(saved.resources.timing.waiting).toMatchObject({ minutes: 5 })
  expect(saved.resources.effort.actors.map(row => row.actor)).toEqual(['operator', 'reviewer'])
})

test.each([
  ['actual-zero', known(0), 0, 'measured'],
  ['unknown', unknown('No historical minutes'), null, 'unknown'],
  ['not-applicable', { state: 'not-applicable', reason: 'No applicable activity', source: 'operator' }, null, 'not-applicable'],
  ['estimate', known(3, 'estimated'), 3, 'estimated'],
])('explicit %s minutes remain distinct at public readback', async (name, minutes, expected, measurement) => {
  const data = resources()
  data.effort = [{ ...data.effort[0], minutes }]
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.effort).toMatchObject({ personMinutes: expected, measurement })
  expect(saved.resources.effort.entries[0].minutes).toEqual(minutes)
})

test('closeout and weekly burdens above their targets are retained without waiving checks; estimates do not prove targets', async () => {
  const data = resources()
  data.effort = [
    { ...data.effort[1], id: 'closeout', burden: 'routine-closeout', minutes: known(3) },
    { ...data.effort[1], id: 'weekly', category: 'report-review', burden: 'weekly-review', minutes: known(12) },
    { ...data.effort[1], id: 'guess', burden: 'routine-closeout', minutes: known(1, 'estimated') },
  ]
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.effort.burdens).toEqual([
    { identity: 'log-one/closeout', kind: 'routine-closeout', minutes: 3, targetMinutes: 2, assessment: 'over-target', waiver: false },
    { identity: 'log-one/weekly', kind: 'weekly-review', minutes: 12, targetMinutes: 10, assessment: 'over-target', waiver: false },
    { identity: 'log-one/guess', kind: 'routine-closeout', minutes: 1, targetMinutes: 2, assessment: 'unverified', waiver: false },
  ])
})

test.each([['recalled', 'estimated'], ['unverified-source-label', 'unknown']])('known minutes with %s provenance cannot establish a measured usability target', async (provenance, measurement) => {
  const data = resources()
  data.effort = [{ ...data.effort[1], burden: 'routine-closeout', minutes: known(1, provenance) }]
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.effort.measurement).toBe(measurement)
  expect(saved.resources.effort.burdens[0].assessment).toBe('unverified')
  expect(saved.resources.effort.entries[0].minutes.provenance).toBe(provenance)
})
