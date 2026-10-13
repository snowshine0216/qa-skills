import { expect, test } from 'vitest'
import { importGoalEvidence } from '../../goals/api.mjs'
import { request, setup } from './fixtures/inventory.mjs'

test.each([
  ['captured population', p => { p.goals[0].population.basis = 'fc-captures' }],
  ['missing goal', p => { p.goals.pop() }],
  ['duplicate goal', p => { p.goals[1] = p.goals[0] }],
  ['inherited goal key', p => { p.goals[0].id = 'constructor' }],
  ['wrong canonical name', p => { p.goals[0].name = 'Success' }],
  ['unknown source', p => { p.goals[0].population.sourceIds = ['missing'] }],
  ['captured source as denominator', p => { p.sources[0].kind = 'fc-capture' }],
  ['coerced membership', p => { p.goals[0].units[0].membership.value = 'true' }],
  ['missing unknown reason', p => { delete p.goals[0].units[0].artifact.reason }],
  ['duplicate unit', p => { p.goals[0].units.push(p.goals[0].units[0]) }],
  ['forged imported review', p => { p.review.state = 'accepted' }],
  ['foreign domain version', p => { p.domainVersion = 'q4-goals/v2' }],
  ['missing authorities', p => { p.authorities.pop() }],
  ['invalid as-of', p => { p.asOf = 'unknown' }],
])('%s rejects without saving or coercing supplied metadata', async (_, change) => {
  const { store, cleanup } = setup()
  try {
    const input = request(); change(input.append.payload)
    const result = await importGoalEvidence(input, { store })
    expect(result).toMatchObject({ exitCode: 1, status: 'rejected', save: { verified: false } })
    expect(await store.read(input.append.id)).toBeNull()
  } finally { cleanup() }
})
