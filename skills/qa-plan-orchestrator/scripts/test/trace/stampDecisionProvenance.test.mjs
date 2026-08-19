import { describe, expect, it } from 'vitest'
import { stampDecisionProvenance } from '../../lib/trace/stampDecisionProvenance.mjs'

const decision = (over = {}) => ({
  feature_type: 'parity-port',
  legacy_reference: 'MicroStrategy Web History List subscription',
  capability_applicability: 'required',
  source: 'parity-map',
  ...over,
})

describe('stampDecisionProvenance', () => {
  it('copies the decision onto run.json, where the report builder can see it', () => {
    const run = {}
    stampDecisionProvenance(run, decision())
    expect(run).toEqual({
      feature_type: 'parity-port',
      legacy_reference: 'MicroStrategy Web History List subscription',
      capability_applicability: 'required',
      routing_source: 'parity-map',
      decision_chain: [{
        event: 'answered',
        feature_type: 'parity-port',
        capability_applicability: 'required',
        legacy_reference: 'MicroStrategy Web History List subscription',
        source: 'parity-map',
      }],
    })
  })

  it('records a declaration source distinctly from a persisted-shard source', () => {
    const run = {}
    stampDecisionProvenance(run, decision({ source: 'declaration' }))
    expect(run.routing_source).toBe('declaration')
  })

  it('normalizes an absent legacy_reference to null rather than dropping the field', () => {
    const run = {}
    stampDecisionProvenance(run, decision({ feature_type: 'net-new', legacy_reference: undefined }))
    expect(run.legacy_reference).toBeNull()
  })

  // Provenance is metadata ABOUT a run; it must never be the thing that fails one.
  it('is inert on a null decision instead of throwing', () => {
    const run = { existing: true }
    expect(() => stampDecisionProvenance(run, null)).not.toThrow()
    expect(run).toEqual({ existing: true })
  })

  it('returns the same run object so callers can chain onto their save', () => {
    const run = {}
    expect(stampDecisionProvenance(run, decision())).toBe(run)
  })

  it('overwrites a stale stamp when a --feature-type correction re-resolves the decision', () => {
    const run = { feature_type: 'net-new', legacy_reference: null, routing_source: 'declaration' }
    stampDecisionProvenance(run, decision())
    expect(run.feature_type).toBe('parity-port')
    expect(run.routing_source).toBe('parity-map')
  })

  it('appends answered events without rewriting earlier chain entries', () => {
    const run = {}
    stampDecisionProvenance(run, decision())
    stampDecisionProvenance(run, decision({
      feature_type: 'net-new',
      legacy_reference: undefined,
      source: 'declaration',
    }))
    expect(run.feature_type).toBe('net-new')
    expect(run.routing_source).toBe('declaration')
    expect(run.capability_applicability).toBe('required')
    expect(run.decision_chain).toEqual([
      {
        event: 'answered',
        feature_type: 'parity-port',
        capability_applicability: 'required',
        legacy_reference: 'MicroStrategy Web History List subscription',
        source: 'parity-map',
      },
      {
        event: 'answered',
        feature_type: 'net-new',
        capability_applicability: 'required',
        legacy_reference: null,
        source: 'declaration',
      },
    ])
  })
})
