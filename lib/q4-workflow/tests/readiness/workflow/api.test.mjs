import { expect, test } from 'vitest'
import { recordReadiness, readReadiness } from '../../../readiness/workflow/api.mjs'
import { request, setup } from './fixtures/register.mjs'

test('unknown prerequisites persist without calendar readiness or actual activation', async () => {
  const dependencies = setup()
  try {
    const saved = await recordReadiness(request(), dependencies)
    expect(saved).toMatchObject({ exitCode: 0, save: { verified: true }, actualActivation: { state: 'unverified' } })
    const detail = await readReadiness({ id: 'readiness-fixture' }, dependencies)
    expect(detail).toMatchObject({ readiness: { prospectiveFC: { state: 'unknown' }, comparison: { state: 'unknown' } } })
    expect(detail.snapshot.gates).toHaveLength(10)
    expect(detail.snapshot.checkpoints[0].revisedForecast.state).toBe('unknown')
  } finally { dependencies.cleanup() }
})
