import { describe, expect, it } from 'vitest'
import { buildCharterPrompt } from '../../lib/exploration/charterPrompt.mjs'
import { selectNextExperiment, validateCharter } from '../../lib/exploration/charters.mjs'
import { authority, charter, sha, trusted } from './fixtures/charterValidationFixtures.mjs'

describe('pure exploration charter core', () => {
  it('rejects weak oracle and selects a discriminating next charter from evidence', () => {
    const input = charter()
    expect(validateCharter(input, authority)).toEqual({ valid: true, errors: [],
      oracle_state: 'ready' })

    const next = selectNextExperiment({ charter: input,
      observation: { status: 'observed', metric: { kind: 'row_count', value: 4 },
        evidence_refs: ['evidence/four-row-result.json'] }, history: [],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted({ status: 'observed',
        metric: { kind: 'row_count', value: 4 },
        evidence_refs: ['evidence/four-row-result.json'] }) })

    expect(next).toMatchObject({ state: 'proposed', reason: 'weak_oracle_held',
      proposal: { action: { id: 'load-eleven-rows' }, next_depth: 1,
        next_followup_count: 1,
        competing_alternative_ids: ['save-not-persisted', 'reopen-cache'] } })
    const prompt = buildCharterPrompt(input)
    expect(prompt).toContain('Reopening loses a non-default saved selection')
    expect(prompt).toContain('spec/save-reopen.md#persistence')
    expect(prompt).toContain('Never treat a four-row result as proof of a ten-row limit')
  })

  it('rejects drifted authority and incomplete experiment contracts with typed reasons', () => {
    const invalid = charter({ charter_id: 'child-chosen', parent_requirement_ids: ['R3'],
      risk: { description: 'risk', source_ref: 'other', source_sha256: sha('9') },
      prerequisite_ids: ['other'], fixture_lease: { ...authority.fixture_lease, account: 'mstr2' },
      hypothesis: { statement: 'Maybe broken', falsifier: '' },
      oracle: { description: 'looks okay', source_ref: '', independent: false },
      alternatives: [{ id: 'only', explanation: 'one explanation' }], reset_recipe: { steps: [] },
      allowed_actions: [], budget: { max_seconds: 301, max_actions: 13 },
      stop_conditions: { max_no_information: 3, max_followups: 3, max_depth: 3 },
      expected_evidence: [] })

    const result = validateCharter(invalid, authority)

    expect(result.valid).toBe(false)
    expect(result.errors.map((error) => error.code)).toEqual(expect.arrayContaining([
      'CHARTER_IDENTITY_MISMATCH', 'PARENT_REQUIREMENTS_MISMATCH', 'RISK_EVIDENCE_MISMATCH',
      'PREREQUISITE_IDS_MISMATCH', 'FIXTURE_LEASE_MISMATCH', 'HYPOTHESIS_NOT_FALSIFIABLE',
      'ORACLE_NOT_INDEPENDENT', 'ORACLE_SOURCE_MISSING', 'ALTERNATIVES_INSUFFICIENT',
      'RESET_RECIPE_INVALID', 'ALLOWED_ACTIONS_INVALID', 'BUDGET_INVALID',
      'STOP_CONDITIONS_INVALID', 'EXPECTED_EVIDENCE_MISSING',
    ]))
  })

  it('holds unknown or repeated no-information observations without proposing work', () => {
    const input = charter()
    expect(selectNextExperiment({ charter: input,
      observation: { status: 'unknown' }, history: [], applicability: 'available',
      known_absence: false }))
      .toEqual({ state: 'inconclusive', reason: 'oracle_uncertain' })
    expect(selectNextExperiment({ charter: input,
      observation: { status: 'no_information', evidence_refs: ['evidence/same.json'] },
      history: [{ status: 'no_information', evidence_refs: ['evidence/same.json'] }],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(
        { status: 'no_information', evidence_refs: ['evidence/same.json'] },
        { status: 'no_information', evidence_refs: ['evidence/same.json'] }) }))
      .toEqual({ state: 'stopped', reason: 'no_information_limit' })
  })

  it('enforces followup and depth limits and marks unavailable applicability', () => {
    expect(selectNextExperiment({ charter: charter({ followup_count: 2 }),
      observation: { status: 'observed' }, history: [], applicability: 'available',
      known_absence: false }))
      .toEqual({ state: 'stopped', reason: 'followup_limit' })
    expect(selectNextExperiment({ charter: charter({ depth: 2 }),
      observation: { status: 'observed' }, history: [], applicability: 'available',
      known_absence: false }))
      .toEqual({ state: 'stopped', reason: 'depth_limit' })
    expect(selectNextExperiment({ charter: charter(), applicability: 'unavailable',
      observation: { status: 'observed' }, history: [] }))
      .toEqual({ state: 'not_explored', reason: 'applicability_unavailable' })
  })

  it('uses a surrounding experiment when the direct behavior is a known absence', () => {
    const input = charter({ oracle: { description: 'Surrounding save behavior remains healthy',
      source_ref: 'spec/save-reopen.md#positive-control', independent: true } })
    const next = selectNextExperiment({ charter: input, known_absence: true,
      observation: { status: 'observed', evidence_refs: ['evidence/absence.json'] }, history: [],
      applicability: 'available', positive_control: { passed: true,
        evidence_refs: ['evidence/positive-control.json'] },
      trusted_observation_digests: trusted(
        { status: 'observed', evidence_refs: ['evidence/absence.json'] },
        { passed: true, evidence_refs: ['evidence/positive-control.json'] }) })

    expect(next).toMatchObject({ state: 'proposed', reason: 'discriminating_action',
      proposal: { action: { id: 'load-eleven-rows', relation: 'surrounding' } } })
  })

  it('accepts a pre-identity proposal but never creates a charter identity', () => {
    const proposal = charter({ charter_id: undefined })
    const preIdentityAuthority = { ...authority, aux_id: undefined }

    expect(validateCharter(proposal, preIdentityAuthority).valid).toBe(true)
    expect(proposal.charter_id).toBeUndefined()
  })

  it('rejects child identity and drifted run, proposal, scope, reset, or loop counters', () => {
    const preFreeze = { ...authority, aux_id: undefined }
    const invalid = charter({ run_id: 'other-run', proposal_digest: sha('9'),
      scope: { ...authority.scope, account: 'mstr2' }, reset_epoch: 4,
      depth: -1, followup_count: 3 })

    const result = validateCharter(invalid, preFreeze)

    expect(result.errors.map((error) => error.code)).toEqual(expect.arrayContaining([
      'CHARTER_ID_PREMATURE', 'RUN_ID_MISMATCH', 'PROPOSAL_DIGEST_MISMATCH',
      'SCOPE_MISMATCH', 'RESET_EPOCH_MISMATCH', 'LOOP_COUNTER_INVALID',
    ]))
  })

  it('stops only repeated identical no-information observations', () => {
    const input = charter()
    const observation = { status: 'no_information', observation_key: 'second-shape',
      metric: { kind: 'row_count', value: 4 }, evidence_refs: ['evidence/second.json'] }
    const different = selectNextExperiment({ charter: input, observation,
      history: [{ status: 'no_information', observation_key: 'first-shape',
        evidence_refs: ['evidence/first.json'] }], applicability: 'available',
      known_absence: false, trusted_observation_digests: trusted(observation,
        { status: 'no_information', observation_key: 'first-shape',
          evidence_refs: ['evidence/first.json'] }) })
    const repeated = selectNextExperiment({ charter: input, observation,
      history: [{ ...observation }], applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(observation, observation) })

    expect(different).toMatchObject({ state: 'proposed', reason: 'weak_oracle_held' })
    expect(repeated).toEqual({ state: 'stopped', reason: 'no_information_limit' })
  })

  it('requires observation evidence and does not repeat a prior action', () => {
    const input = charter()
    const missing = selectNextExperiment({ charter: input,
      observation: { status: 'observed', metric: { kind: 'row_count', value: 4 } },
      history: [], applicability: 'available', known_absence: false })
    const next = selectNextExperiment({ charter: input,
      observation: { status: 'observed', metric: { kind: 'row_count', value: 4 },
        evidence_refs: ['evidence/current.json'] },
      history: [{ status: 'observed', action_id: 'load-eleven-rows',
        evidence_refs: ['evidence/prior.json'] }], applicability: 'available',
      known_absence: false, trusted_observation_digests: trusted(
        { status: 'observed', metric: { kind: 'row_count', value: 4 },
          evidence_refs: ['evidence/current.json'] },
        { status: 'observed', action_id: 'load-eleven-rows',
          evidence_refs: ['evidence/prior.json'] }) })
    const eliminated = selectNextExperiment({ charter: input, history: [],
      observation: { status: 'observed', metric: { kind: 'row_count', value: 4 },
        evidence_refs: ['evidence/current.json'],
        eliminated_alternative_ids: ['reopen-cache'] }, applicability: 'available',
      known_absence: false, trusted_observation_digests: trusted(
        { status: 'observed', metric: { kind: 'row_count', value: 4 },
          evidence_refs: ['evidence/current.json'],
          eliminated_alternative_ids: ['reopen-cache'] }) })

    expect(missing).toEqual({ state: 'inconclusive', reason: 'evidence_missing' })
    expect(next).toMatchObject({ state: 'proposed', proposal: { action: { id: 'full-rebuild' } } })
    expect(eliminated).toEqual({ state: 'stopped', reason: 'no_discriminating_action' })
  })

  it('does not default applicability or let known absence waive a positive control', () => {
    const observation = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    expect(selectNextExperiment({ charter: charter(), observation, history: [] }))
      .toEqual({ state: 'not_explored', reason: 'applicability_unavailable' })
    expect(selectNextExperiment({ charter: charter(), observation, history: [],
      applicability: 'available', known_absence: true,
      trusted_observation_digests: trusted(observation) }))
      .toEqual({ state: 'inconclusive', reason: 'positive_control_required' })
  })

})
