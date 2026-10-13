import { expect, test } from 'vitest'
import { recordObservation, recordObservationEvent } from '../../../readiness/workflow/api.mjs'
import { setup } from '../workflow/fixtures/register.mjs'
import { observation, observationRequest, startEvent, eventRequest } from '../workflow/fixtures/observation.mjs'

test('reviewed frozen inventory and explicit reviewed start anchor are offline declarations only', async () => {
  const deps = setup()
  try {
    const frozen = await recordObservation(observationRequest(await observation(deps)), deps)
    expect(frozen).toMatchObject({ exitCode: 0, observation: { state: 'declared' } })
    const started = await recordObservationEvent(eventRequest(frozen, startEvent(frozen)), deps)
    expect(started).toMatchObject({ exitCode: 0, observation: { state: 'hypothetical-started' }, actualActivation: { state: 'unverified' }, operationalProof: false })
  } finally { deps.cleanup() }
})
test.each(['role-only', 'unreviewed', 'wrong-inventory', 'wrong-scope', 'wrong-digest'])('start rejects %s authority', async variant => {
  const deps = setup()
  try {
    const frozen = await recordObservation(observationRequest(await observation(deps)), deps)
    const event = startEvent(frozen)
    if (variant === 'role-only') { delete event.separatelyAuthorized; event.role = 'release-owner' }
    if (variant === 'unreviewed') event.review.state = 'pending'
    if (variant === 'wrong-inventory') event.inventoryDigest = '0'.repeat(64)
    if (variant === 'wrong-scope') event.scope = 'production'
    if (variant === 'wrong-digest') event.review.digest = '0'.repeat(64)
    expect(await recordObservationEvent(eventRequest(frozen, event), deps)).toMatchObject({ exitCode: 1, save: { verified: false } })
  } finally { deps.cleanup() }
})

test('unknown inventory eligibility stays a visible gap and cannot establish a start', async () => {
  const deps = setup()
  try {
    const payload = await observation(deps, { state: 'unknown', reason: 'Missing source membership', provenance: 'fixture' })
    const frozen = await recordObservation(observationRequest(payload), deps)
    expect(frozen.observation.gaps).toContain('inventory-eligibility-or-identity-unknown:unit-1')
    expect(await recordObservationEvent(eventRequest(frozen, startEvent(frozen)), deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})
