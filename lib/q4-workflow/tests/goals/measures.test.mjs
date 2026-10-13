import { expect, test } from 'vitest'
import { importGoalEvidence, readGoalEvidence } from '../../goals/api.mjs'
import { request, setup, known, unknown } from './fixtures/inventory.mjs'
import { domainSnapshot } from './fixtures/measures.mjs'

test.each([
  ['empty', known(0), 'no-qualifying-events'],
  ['unknown', unknown('Unknown eligible universe'), 'withheld'],
  ['not applicable', { state: 'not-applicable', reason: 'Evidenced inapplicability', provenance: 'fixture-source' }, 'not-applicable'],
  ['pending known', known(10), 'withheld'],
])('%s denominator preserves raw declaration but supplies no unsupported ratio', async (_, denominator, state) => {
  const { store, cleanup } = setup()
  try {
    const payload = domainSnapshot(); payload.goals[1].metrics[0].denominator = denominator
    expect(await importGoalEvidence(request(payload), { store })).toMatchObject({ exitCode: 0 })
    const detail = await readGoalEvidence({ id: payload.inventoryId }, { store })
    expect(detail.goals[1].metrics[0]).toMatchObject({ ratio: { state, value: null }, supportStatus: 'source-declared' })
    expect(detail.snapshot.goals[1].metrics[0].denominator).toEqual(denominator)
    expect(detail.snapshot.goals.map(goal => goal.records)).toEqual(payload.goals.map(goal => goal.records))
    expect(detail.protocolCoverage.aiScenarios.map(item => item.name))
      .toEqual(['test-generation', 'failure-triage', 'risk-based-prioritization'])
    expect(detail.protocolCoverage.knowledgeTypes.map(item => item.name)).toEqual(['RCA findings', 'feature summaries', 'QA plans'])
    expect(detail.goals[1].metrics[0].claims[0].supportedStatus).toBe('withheld')
  } finally { cleanup() }
})

test.each([
  ['string numerator', p => { p.goals[1].metrics[0].numerator.value = '8' }],
  ['negative sample', p => { p.goals[1].metrics[0].sample.value = -1 }],
  ['missing formula', p => { delete p.goals[1].metrics[0].definition }],
  ['unknown record type', p => { p.goals[1].records[0].type = 'toString' }],
  ['wrong population', p => { p.goals[1].metrics[0].populationId = 'population-ai' }],
  ['boolean protocol shortcut', p => { p.goals[2].protocols[0].metadata = true }],
  ['missing obligation definition', p => { delete p.goals[2].protocols[0].obligations[0].definition }],
])('%s is rejected before durability', async (_, change) => {
  const { store, cleanup } = setup()
  try {
    const payload = domainSnapshot(); change(payload)
    expect(await importGoalEvidence(request(payload), { store })).toMatchObject({ exitCode: 1 })
    expect(await store.read(payload.inventoryId)).toBeNull()
  } finally { cleanup() }
})
