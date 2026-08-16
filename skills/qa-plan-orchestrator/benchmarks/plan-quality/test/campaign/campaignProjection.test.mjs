import { describe, expect, it } from 'vitest'
import { campaignProjectionDrift, projectCampaignEvents } from '../../lib/campaign/campaignProjection.mjs'

const identity = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }

describe('projectCampaignEvents', () => {
  it('keeps QPO completion evaluable, preserves pauses, and freezes only whole-attempt terminals', () => {
    const started = { event_id: 'start', type: 'attempt_started', identity }
    const paused = { event_id: 'pause', type: 'qpo_paused', identity, reason: 'spawn_manifest' }
    expect(projectCampaignEvents([started, paused]).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_paused', terminal: false })
    const bound = { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64) }
    const qpo = { event_id: 'qpo', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64) }
    const evaluating = { event_id: 'evaluation', type: 'evaluation_started', identity }
    const terminal = { event_id: 'done', type: 'evaluation_terminal', identity, terminal: 'completed' }
    expect(projectCampaignEvents([started, bound, qpo, evaluating, terminal]).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'terminal', terminal: true })
    expect(() => projectCampaignEvents([started, bound, qpo, evaluating, terminal, { ...started, event_id: 'mutate' }])).toThrow(/immutable/i)
  })

  it('rejects evaluation before the same attempt has a durable QPO binding', () => {
    expect(() => projectCampaignEvents([{ event_id: 'evaluation', type: 'evaluation_started', identity }])).toThrow(/qpo.*completed|binding/i)
  })

  it('keeps exact-reader failures retryable, including the legacy terminal event spelling', () => {
    const prefix = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64) },
      { event_id: 'qpo', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64) },
      { event_id: 'evaluation', type: 'evaluation_started', identity },
    ]
    for (const failureEvent of [
      { event_id: 'legacy-failure', type: 'evaluation_terminal', identity, terminal: 'invalid', reason: 'EXACT_ATTEMPT: legacy projection mismatch' },
      { event_id: 'legacy-invalid', type: 'evaluation_terminal', identity, terminal: 'invalid' },
      { event_id: 'failure', type: 'evaluation_failed', identity, reason: 'EXACT_ATTEMPT: source mismatch' },
    ]) {
      expect(projectCampaignEvents([...prefix, failureEvent]).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64) })
    }
    const boundInvalid = { event_id: 'invalid', type: 'evaluation_terminal', identity, terminal: 'invalid', exact_digest: 'b'.repeat(64) }
    expect(projectCampaignEvents([...prefix, boundInvalid]).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'terminal', terminal: true, exact_digest: 'b'.repeat(64) })
  })

  it('rejects restarting an existing completed QPO attempt', () => {
    const started = { event_id: 'start', type: 'attempt_started', identity }
    const bound = { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64) }
    const completed = { event_id: 'qpo', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64) }
    expect(() => projectCampaignEvents([started, bound, completed, { ...started, event_id: 'restart' }])).toThrow(/already exists|new attempt/i)
  })

  it.each(['qpo_paused', 'qpo_halted', 'qpo_bound', 'qpo_completed'])('rejects fresh %s', type => {
    expect(() => projectCampaignEvents([{ event_id: type, type, identity, binding_digest: 'a'.repeat(64) }])).toThrow('requires a started same-attempt lifecycle')
  })

  it('requires a paused or halted QPO attempt before authorizing a resume and matching digests before completion', () => {
    const started = { event_id: 'start', type: 'attempt_started', identity }
    const paused = { event_id: 'pause', type: 'qpo_paused', identity }
    const authorized = { event_id: 'authorize', type: 'operator_resume_authorized', identity, receipt_digest: 'b'.repeat(64), halted_event_id: 'pause' }
    const bound = { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64), receipt_digest: 'b'.repeat(64) }
    expect(projectCampaignEvents([started, paused, authorized, bound, { event_id: 'complete', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64), receipt_digest: 'b'.repeat(64) }]).attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', binding_digest: 'a'.repeat(64) })
    expect(() => projectCampaignEvents([started, { event_id: 'complete', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64) }])).toThrow('requires a matching bound lifecycle')
  })

  it('learns the recovered QPO run coordinate from the ordinary resume authorization event', () => {
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'pause', type: 'qpo_paused', identity },
      { event_id: 'authorize', type: 'qpo_resume_authorized', identity, receipt_digest: 'b'.repeat(64), halted_event_id: 'pause', qpo_run_id: '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo' },
    ]
    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'qpo_authorized',
      qpo_run_id: '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo',
    })
  })

  it('keeps an authorized spawn-manifest pause resumable when a wrapper authorization check fails before QPO re-entry', () => {
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'halt', type: 'qpo_paused', identity, reason: 'HALT_DESIGN_LINK_UNCONFIRMED' },
      { event_id: 'authorize', type: 'qpo_resume_authorized', identity, receipt_digest: 'b'.repeat(64), halted_event_id: 'halt' },
      { event_id: 'spawn', type: 'qpo_paused', identity, reason: 'spawn_manifest' },
      { event_id: 'wrapper', type: 'qpo_paused', identity, reason: 'OPERATOR_DECISION: canonical receipt path, run, and halted event are required' },
      { event_id: 'materialize', type: 'qpo_paused', identity, reason: 'IMMUTABLE_PUBLICATION: permanent drift at approved-inputs/manifest.json' },
    ]

    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'qpo_paused',
      pause_reason: 'spawn_manifest',
      lastEventId: 'spawn',
      receipt_digest: 'b'.repeat(64),
      authorization_halted_event_id: 'halt',
    })
  })

  it('keeps an authorized spawn-manifest pause resumable after a frozen-evidence implementation gap', () => {
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'halt', type: 'qpo_paused', identity, reason: 'HALT_DESIGN_LINK_UNCONFIRMED' },
      { event_id: 'authorize', type: 'qpo_resume_authorized', identity, receipt_digest: 'b'.repeat(64), halted_event_id: 'halt' },
      { event_id: 'spawn', type: 'qpo_paused', identity, reason: 'spawn_manifest' },
      { event_id: 'frozen-gap', type: 'qpo_paused', identity, reason: 'CAMPAIGN_RUNTIME: QPO exited 1: FROZEN_EVIDENCE_GAP: xf_knowledge selection record has no articles' },
      { event_id: 'partial-review', type: 'qpo_paused', identity, reason: 'CAMPAIGN_RUNTIME: QPO exited 1: PARTIAL_REVIEW_ARTIFACTS: round-specific notes/delta are required together' },
    ]

    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'qpo_paused',
      pause_reason: 'spawn_manifest',
      lastEventId: 'spawn',
      receipt_digest: 'b'.repeat(64),
      authorization_halted_event_id: 'halt',
    })
  })

  it('binds directly after an authorized relay pause completes', () => {
    const receipt = 'b'.repeat(64)
    const binding = 'a'.repeat(64)
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'halt', type: 'qpo_paused', identity, reason: 'operator-input-required' },
      { event_id: 'authorize', type: 'qpo_resume_authorized', identity, receipt_digest: receipt, halted_event_id: 'halt' },
      { event_id: 'spawn', type: 'qpo_paused', identity, reason: 'spawn_manifest' },
      { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: binding, receipt_digest: receipt },
    ]

    expect(projectCampaignEvents(events).attempts['BCVE-6124/unified/1/1']).toMatchObject({
      stage: 'qpo_bound', binding_digest: binding, receipt_digest: receipt,
    })
  })

  it('rejects an evaluation pause that replaces the issued exact digest', () => {
    const binding = 'a'.repeat(64)
    const exact = 'b'.repeat(64)
    const events = [
      { event_id: 'start', type: 'attempt_started', identity },
      { event_id: 'bound', type: 'qpo_bound', identity, binding_digest: binding },
      { event_id: 'complete', type: 'qpo_completed', identity, binding_digest: binding },
      { event_id: 'evaluate', type: 'evaluation_started', identity },
      { event_id: 'issued', type: 'exact_issued', identity, exact_digest: exact },
    ]
    expect(() => projectCampaignEvents([...events, { event_id: 'paused', type: 'evaluation_paused', identity, exact_digest: 'c'.repeat(64) }])).toThrow('matching exact_digest')
  })

  it('replays events deterministically without mutating source events', () => {
    const events = [
      { event_id: 'a', type: 'attempt_started', identity, at: '2026-08-09T00:00:00.000Z' },
      { event_id: 'b', type: 'qpo_bound', identity, binding_digest: 'a'.repeat(64), at: '2026-08-09T00:01:00.000Z' },
      { event_id: 'c', type: 'qpo_completed', identity, binding_digest: 'a'.repeat(64), at: '2026-08-09T00:02:00.000Z' },
    ]
    const first = projectCampaignEvents(events)
    expect(projectCampaignEvents([...events])).toEqual(first)
    expect(first.attempts['BCVE-6124/unified/1/1']).toMatchObject({ stage: 'qpo_completed', terminal: false })
    expect(events).toHaveLength(3)
  })

  it('rejects an event that changes a terminal attempt', () => {
    const started = { event_id: 'start', type: 'attempt_started', identity }
    const terminal = { event_id: 'a', type: 'attempt_terminal', identity, terminal: 'failed', at: '2026-08-09T00:00:00.000Z' }
    expect(() => projectCampaignEvents([started, terminal, { ...terminal, event_id: 'b', terminal: 'completed' }])).toThrow(/terminal/i)
  })

  it('rejects incomplete identities and deeply freezes projection and drift values', () => {
    expect(() => projectCampaignEvents([{ event_id: 'a', type: 'attempt_started', identity: { case_id: 'BCVE-6124', lane: 'unified', trial: 1 } }])).toThrow(/identity/i)
    const projection = projectCampaignEvents([{ event_id: 'a', type: 'attempt_started', identity }])
    expect(Object.isFrozen(projection.attempts)).toBe(true)
    expect(Object.isFrozen(projection.attempts['BCVE-6124/unified/1/1'].identity)).toBe(true)
  })

  it('does not report drift when equivalent projection keys have a different insertion order', () => {
    const expected = { attempts: { first: { status: 'running' }, second: { status: 'completed' } } }
    const observed = { attempts: { second: { status: 'completed' }, first: { status: 'running' } } }
    expect(campaignProjectionDrift(expected, observed)).toMatchObject({ drift: false })
    expect(expected).toEqual({ attempts: { first: { status: 'running' }, second: { status: 'completed' } } })
  })
})
