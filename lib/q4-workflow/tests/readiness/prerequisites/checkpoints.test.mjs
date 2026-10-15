import { expect, test } from 'vitest'
import { recordReadiness } from '../../../readiness/workflow/api.mjs'
import { request, setup, register } from '../workflow/fixtures/register.mjs'

test('October conditional checkpoint separates declared completion from receipt-supported gates', async () => {
  const deps = setup()
  try {
    const payload = register(); payload.checkpoints[0].completedGates = ['access']
    payload.checkpoints[0].displacedWork = ['Release obligation precedes pilot']
    const detail = await recordReadiness(request(payload), deps)
    expect(detail.checkpoints[0]).toMatchObject({ completedGates: [], declaredCompletedGates: ['access'],
      conditional: true, promisedDate: null, displacedWork: ['Release obligation precedes pilot'], revisedForecast: { state: 'unknown' } })
    expect(detail.checkpoints[0].blockers).toContain('access:unknown')
  } finally { deps.cleanup() }
})
