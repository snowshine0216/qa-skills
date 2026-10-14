import { describe, expect, it } from 'vitest'
import {
  explorationObservationDigest, selectNextExperiment, validateCharter,
} from '../../lib/exploration/charters.mjs'
import { authority, charter, trusted } from './fixtures/charterValidationFixtures.mjs'

describe('charter parent authority review repairs', () => {
  it('requires trusted parent authority for every pre-freeze identity field', () => {
    const result = validateCharter(charter(), {})
    expect(result.valid).toBe(false)
    expect(result.errors.map((error) => error.code)).toEqual(expect.arrayContaining([
      'RUN_ID_MISMATCH', 'PROPOSAL_DIGEST_MISMATCH', 'BASE_PLAN_DIGEST_MISMATCH',
      'BASE_MANIFEST_DIGEST_MISMATCH', 'SCOPE_MISMATCH', 'RESET_EPOCH_MISMATCH',
      'FIXTURE_LEASE_MISMATCH', 'RISK_EVIDENCE_MISMATCH',
    ]))
  })

  it('binds depth and followup counters to the parent lineage', () => {
    const advanced = charter({ depth: 1, followup_count: 1,
      lineage: { ...authority.lineage, depth: 1, followup_count: 1 } })
    expect(validateCharter(advanced, authority).errors)
      .toContainEqual({ code: 'LINEAGE_MISMATCH', field: 'lineage' })
  })

  it('derives repeated no-information identity instead of trusting observation_key', () => {
    const current = { status: 'no_information', observation_key: 'child-b',
      metric: { kind: 'row_count', value: 4 }, evidence_refs: ['evidence/same.json'] }
    const prior = { ...current, observation_key: 'child-a' }
    expect(selectNextExperiment({ charter: charter(), observation: current, history: [prior],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(current, prior) }))
      .toEqual({ state: 'stopped', reason: 'no_information_limit' })
  })

  it('ignores unreceipted history when eliminating alternatives', () => {
    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    const untrusted = { status: 'observed', eliminated_alternative_ids: ['reopen-cache'],
      evidence_refs: ['evidence/untrusted.json'] }
    const next = selectNextExperiment({ charter: charter(), observation: current,
      history: [untrusted], applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(current) })
    expect(next).toMatchObject({ state: 'proposed', proposal: {
      action: { id: 'load-eleven-rows' },
      competing_alternative_ids: ['save-not-persisted', 'reopen-cache'],
    } })
  })

  it('does not re-propose the action that produced the current observation', () => {
    const current = { status: 'observed', action_id: 'load-eleven-rows',
      metric: { kind: 'row_count', value: 4 }, evidence_refs: ['evidence/current.json'] }
    const next = selectNextExperiment({ charter: charter(), observation: current, history: [],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(current) })
    expect(next).toMatchObject({ state: 'proposed', proposal: { action: { id: 'full-rebuild' } } })
  })

  it('validates no-information evidence before applying the repeat stop', () => {
    const current = { status: 'no_information' }, prior = { status: 'no_information' }
    expect(selectNextExperiment({ charter: charter(), observation: current, history: [prior],
      applicability: 'available', known_absence: false, trusted_observation_digests: [] }))
      .toEqual({ state: 'inconclusive', reason: 'evidence_missing' })
  })

  it('requires an explicit known-absence disposition before direct action selection', () => {
    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    expect(selectNextExperiment({ charter: charter(), observation: current,
      history: [], applicability: 'available', trusted_observation_digests: trusted(current) }))
      .toEqual({ state: 'not_explored', reason: 'known_absence_unknown' })
  })

  it('requires two distinct alternatives for a discriminating action', () => {
    const duplicate = { id: 'duplicate-only', description: 'Claims one alternative twice',
      cost_seconds: 1, distinguishes: ['save-not-persisted', 'save-not-persisted'] }
    const input = charter({ allowed_actions: [duplicate,
      charter().allowed_actions.find((action) => action.id === 'full-rebuild')] })
    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }

    expect(validateCharter(input, authority).errors)
      .toContainEqual({ code: 'ALLOWED_ACTIONS_INVALID', field: 'allowed_actions' })
    expect(selectNextExperiment({ charter: input, observation: current, history: [],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(current) }))
      .toMatchObject({ state: 'proposed', proposal: { action: { id: 'full-rebuild' } } })
  })

  it('rejects an observation receipt admitted for a foreign execution identity', () => {
    const input = charter()
    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    const foreign = { ...input, run_id: 'run-elsewhere', charter_id: `aux-${'f'.repeat(64)}`,
      generation: 2, source_fingerprint: 'e'.repeat(64) }
    const foreignDigest = explorationObservationDigest(current, foreign)

    expect(selectNextExperiment({ charter: input, observation: current, history: [],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: [foreignDigest] }))
      .toEqual({ state: 'inconclusive', reason: 'evidence_unreceipted' })
  })

  it('rejects nonpositive or missing execution coordinates before trusting evidence', () => {
    const invalidAuthority = { ...authority, generation: -1 }
    const invalidCharter = charter({ generation: -1 })
    expect(validateCharter(invalidCharter, invalidAuthority).errors)
      .toContainEqual({ code: 'EXECUTION_IDENTITY_MISMATCH', field: 'generation' })

    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    const missingIdentity = charter({ run_id: null, charter_id: null, generation: 0,
      source_fingerprint: null })
    const selfDigest = explorationObservationDigest(current, missingIdentity)
    expect(selectNextExperiment({ charter: missingIdentity, observation: current, history: [],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: [selfDigest] }))
      .toEqual({ state: 'inconclusive', reason: 'evidence_unreceipted' })
  })

  it('ignores admitted history that has no evidence', () => {
    const current = { status: 'observed', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/current.json'] }
    const empty = { status: 'observed', eliminated_alternative_ids: ['reopen-cache'],
      evidence_refs: [] }
    expect(selectNextExperiment({ charter: charter(), observation: current, history: [empty],
      applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(current, empty) }))
      .toMatchObject({ state: 'proposed', proposal: { action: { id: 'load-eleven-rows' } } })

    const noInfo = { status: 'no_information', metric: { kind: 'row_count', value: 4 },
      evidence_refs: ['evidence/no-info.json'] }
    const emptyNoInfo = { ...noInfo, evidence_refs: [] }
    expect(selectNextExperiment({ charter: charter(), observation: noInfo,
      history: [emptyNoInfo], applicability: 'available', known_absence: false,
      trusted_observation_digests: trusted(noInfo, emptyNoInfo) }))
      .toMatchObject({ state: 'proposed', reason: 'weak_oracle_held' })
  })
})
