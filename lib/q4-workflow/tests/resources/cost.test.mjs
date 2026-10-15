import { expect, test } from 'vitest'
import { importResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, unknown } from './fixtures.mjs'

const costCases = [
  ['exact', 'opus', 'known', 0.03, 'calculated'],
  ['estimated', 'opus', 'known', 0.03, 'estimated'],
  ['exact', 'unpriced-model', 'known', null, 'unknown'],
  ['exact', 'opus', 'unknown', null, 'unknown'],
]
test.each(costCases)('public import retains %s usage with %s model and %s provider without inventing a bill', async (tokenSource, model, provider, amount, status) => {
  const data = resources()
  data.meters[0].records[0].token_source = tokenSource
  data.meters[0].records[0].model.value = model
  if (provider === 'unknown') data.meters[0].provider = unknown('Provider not observed')
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.exitCode).toBe(0)
  const unit = saved.resources.usage.units[0]
  expect(unit.cost).toMatchObject({ value: amount, status, actualBill: false })
  expect(unit.pricing).toMatchObject({ currency: 'USD', asOf: '2026-08-26', source: 'lib/run-trace/metrics/rateAuthority.mjs' })
  expect(saved.resources.cost.status).toBe('partial')
  expect(saved.resources.cost.perAcceptedOutput).toBeNull()
})

test('estimated partial legacy floor remains raw and explicitly supplies no guaranteed floor or saving', async () => {
  const data = resources()
  data.meters[0].records[0].token_source = 'estimated'
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.cost.legacyMeters[0].llm_cost_reason.value).toContain('floor')
  expect(saved.resources.cost).toMatchObject({ guaranteedFloor: false, actualBill: false, savingClaimPermitted: false })
  expect(saved.resources.cost.limitations).toContain('An estimated subtotal is not a guaranteed mathematical lower bound')
})
