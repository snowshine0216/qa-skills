import { describe, expect, it } from 'vitest'
import { projectCampaignEvents } from '../../lib/campaign/campaignProjection.mjs'

const identity = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const trialIdentity = { case_id: 'BCVE-6124', lane: 'unified', trial: 1 }
const digest = 'a'.repeat(64)

describe('projectCampaignEvents replay lifecycle', () => {
  it('accepts generator_bound as a legal first event without a trials key', () => {
    const bound = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest }
    const projection = projectCampaignEvents([bound])
    expect(projection.attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'generator_bound',
      binding_digest: digest,
    })
    expect(projection).not.toHaveProperty('trials')
  })

  it('projects generator_bound then matching generator_completed as an evaluable attempt', () => {
    const bound = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest }
    const completed = { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest }
    expect(projectCampaignEvents([bound, completed]).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'generator_completed',
      binding_digest: digest,
    })
  })

  it('starts evaluation after generator_completed and preserves the binding_digest', () => {
    const events = [
      { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest },
      { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest },
      { event_id: 'evaluate', type: 'evaluation_started', identity },
    ]
    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'evaluating',
      binding_digest: digest,
    })
  })

  it('rejects generator_completed with no prior generator_bound', () => {
    const completed = { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest }
    expect(() => projectCampaignEvents([completed])).toThrow(/bound|generator_bound/i)
  })

  it('rejects generator_completed with a mismatched binding_digest', () => {
    const bound = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest }
    const completed = { event_id: 'done', type: 'generator_completed', identity, binding_digest: 'b'.repeat(64) }
    expect(() => projectCampaignEvents([bound, completed])).toThrow(/binding_digest|matching/i)
  })

  it('rejects generator_bound without a 64-hex binding_digest', () => {
    const bound = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: 'not-a-digest' }
    expect(() => projectCampaignEvents([bound])).toThrow(/binding|digest/i)
  })

  it('rejects a second generator_bound on the same five-tuple', () => {
    const first = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest }
    const second = { event_id: 'rebind', type: 'generator_bound', identity, binding_digest: digest }
    expect(() => projectCampaignEvents([first, second])).toThrow(/already exists|already bound/i)
  })

  it('stores operator_closed on the Trial key without requiring a prior attempt', () => {
    const closed = { event_id: 'close', type: 'operator_closed', identity: trialIdentity }
    const projection = projectCampaignEvents([closed])
    expect(projection.trials['BCVE-6124/unified/1']).toMatchObject({ stage: 'operator_closed' })
    expect(projection.attempts).toEqual({})
  })

  it('refuses generator_bound for any attempt after operator_closed on that Trial', () => {
    const closed = { event_id: 'close', type: 'operator_closed', identity: trialIdentity }
    const first = { event_id: 'bound-1', type: 'generator_bound', identity, binding_digest: digest }
    const second = { event_id: 'bound-2', type: 'generator_bound', identity: { ...identity, attempt: 2 }, binding_digest: digest }
    expect(() => projectCampaignEvents([closed, first])).toThrow(/closed|operator/i)
    expect(() => projectCampaignEvents([closed, second])).toThrow(/closed|operator/i)
  })

  it('does not let operator_closed on trial 1 block generator_bound on trial 2', () => {
    const closed = { event_id: 'close', type: 'operator_closed', identity: trialIdentity }
    const other = { event_id: 'bound', type: 'generator_bound', identity: { ...identity, trial: 2 }, binding_digest: digest }
    const projection = projectCampaignEvents([closed, other])
    expect(projection.attempts['BCVE-6124/unified/2/1']).toMatchObject({ stage: 'generator_bound', binding_digest: digest })
    expect(projection.trials['BCVE-6124/unified/1']).toMatchObject({ stage: 'operator_closed' })
    expect(projection.trials).not.toHaveProperty('BCVE-6124/unified/2')
  })

  it('rejects operator_closed that still carries an attempt', () => {
    const closed = { event_id: 'close', type: 'operator_closed', identity }
    expect(() => projectCampaignEvents([closed])).toThrow(/identity/i)
  })

  it('rejects an unknown type and a first-event qpo_bound the same way as today', () => {
    expect(() => projectCampaignEvents([{ event_id: 'unknown', type: 'not_a_lifecycle', identity }])).toThrow(/unsupported lifecycle event/i)
    expect(() => projectCampaignEvents([{ event_id: 'bound', type: 'qpo_bound', identity, binding_digest: digest }])).toThrow('requires a started same-attempt lifecycle')
  })

  it('keeps a qpo-only sequence byte-stable without a trials key', () => {
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: digest },
      { event_id: 'qpo', type: 'qpo_completed', identity, binding_digest: digest },
    ]
    const projection = projectCampaignEvents(events)
    expect(projection.attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', terminal: false, binding_digest: digest })
    expect(projection).not.toHaveProperty('trials')
  })

  it('restores generator_completed after evaluation_failed so retry evaluate is legal', () => {
    const events = [
      { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest },
      { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest },
      { event_id: 'evaluate', type: 'evaluation_started', identity },
      { event_id: 'failed', type: 'evaluation_failed', identity, reason: 'EXACT_ATTEMPT: missing receipt' },
    ]
    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'generator_completed',
      binding_digest: digest,
      generator: true,
    })
    expect(projectCampaignEvents([
      ...events,
      { event_id: 'reevaluate', type: 'evaluation_started', identity },
    ]).attempts['BCVE-6124/unified/1/1'].stage).toBe('evaluating')
  })

  it('restores generator_completed after exact_completed so full evaluate can resume', () => {
    const exact = 'c'.repeat(64)
    const events = [
      { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest },
      { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest },
      { event_id: 'evaluate', type: 'evaluation_started', identity },
      { event_id: 'exact', type: 'exact_completed', identity, exact_digest: exact },
    ]
    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'generator_completed',
      binding_digest: digest,
      exact_digest: exact,
      generator: true,
    })
  })

  it('restores generator_completed after evaluation_paused so resume evaluate is legal', () => {
    const exact = 'c'.repeat(64)
    const events = [
      { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest },
      { event_id: 'done', type: 'generator_completed', identity, binding_digest: digest },
      { event_id: 'evaluate', type: 'evaluation_started', identity },
      { event_id: 'issued', type: 'exact_issued', identity, exact_digest: exact },
      { event_id: 'paused', type: 'evaluation_paused', identity },
    ]
    const paused = projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']
    expect(paused).toMatchObject({
      stage: 'generator_completed',
      binding_digest: digest,
      exact_digest: exact,
    })
    expect(paused.stage).not.toBe('qpo_completed')
    expect(projectCampaignEvents([
      ...events,
      { event_id: 'reevaluate', type: 'evaluation_started', identity },
    ]).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'evaluating',
      binding_digest: digest,
      exact_digest: exact,
    })
  })

  it('does not treat generator_bound as qpo_bound', () => {
    const bound = { event_id: 'bound', type: 'generator_bound', identity, binding_digest: digest }
    const qpo = { event_id: 'qpo', type: 'qpo_completed', identity, binding_digest: digest }
    expect(() => projectCampaignEvents([bound, qpo])).toThrow(/bound|lifecycle/i)
  })

  it('rejects a duplicate operator_closed on the same Trial', () => {
    const closed = { event_id: 'close', type: 'operator_closed', identity: trialIdentity }
    const again = { event_id: 'close-again', type: 'operator_closed', identity: trialIdentity }
    expect(() => projectCampaignEvents([closed, again])).toThrow(/already closed|immutable/i)
  })
})
