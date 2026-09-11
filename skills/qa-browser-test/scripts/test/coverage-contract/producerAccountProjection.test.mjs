import { describe, expect, it } from 'vitest'
import { projectProducerAccounts } from '../../lib/coverage-contract/producerAccountProjection.mjs'

const PRODUCER = 's11-authoring'
const CONSUMER = 's11-consumption'

const manifest = {
  execution_units: [
    { id: PRODUCER, mode: 'authoring', instance_requirement: 'saved_object' },
    { id: CONSUMER, mode: 'consumption', instance_requirement: 'retained_live_instance' },
  ],
  dependencies: [{ from: PRODUCER, to: CONSUMER, type: 'requires_artifact' }],
  checks: [],
}

describe('projectProducerAccounts', () => {
  it('copies producer_account_username from artifact_ready onto a retained-live consumer', () => {
    const selected = [{ id: CONSUMER, title: 'Keep the live filter' }]
    const events = [{
      kind: 'artifact_ready',
      unit_id: PRODUCER,
      producer_identity: { accountUsername: 'ai-admin-5', requirement: 'retained_live_instance' },
    }]
    const [projected] = projectProducerAccounts(selected, manifest, events)
    expect(projected.instance_requirement).toBe('retained_live_instance')
    expect(projected.producer_account_username).toBe('ai-admin-5')
  })

  it('does not pin a saved_object consumer', () => {
    const selected = [{ id: 's01-consumption', title: 'Open the saved object' }]
    const events = [{
      kind: 'artifact_ready',
      unit_id: PRODUCER,
      producer_identity: { accountUsername: 'ai-admin-5', requirement: 'saved_object' },
    }]
    const [projected] = projectProducerAccounts(selected, {
      execution_units: [{ id: 's01-consumption', mode: 'consumption' }],
      dependencies: [{ from: PRODUCER, to: 's01-consumption', type: 'requires_artifact' }],
      checks: [],
    }, events)
    expect(projected.instance_requirement).toBe('saved_object')
    expect(projected.producer_account_username).toBeUndefined()
  })

  it('does not mutate selected units', () => {
    const selected = [{ id: CONSUMER }]
    const copy = JSON.parse(JSON.stringify(selected))
    projectProducerAccounts(selected, manifest, [{
      kind: 'artifact_ready',
      unit_id: PRODUCER,
      producer_identity: { accountUsername: 'ai-admin-5', requirement: 'retained_live_instance' },
    }])
    expect(selected).toEqual(copy)
  })
})
