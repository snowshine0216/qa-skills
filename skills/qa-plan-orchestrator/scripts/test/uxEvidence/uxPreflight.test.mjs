import { describe, it, expect } from 'vitest'
import {
  evaluateAuthMarkers,
  decidePreflight,
  isCarriedForwardUxEvidence,
  stampProvisional,
} from '../../lib/uxEvidence/uxPreflight.mjs'

describe('evaluateAuthMarkers', () => {
  it('flags the /email_only wall (verified Figma deep-link redirect)', () => {
    const r = evaluateAuthMarkers({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
    expect(r).toEqual({ authenticated: false, loginWall: true })
  })
  it('passes an authenticated /design/ page', () => {
    const r = evaluateAuthMarkers({ pathname: '/design/6LP/Spec', hasEmailInput: false, bodyText: 'Report Enhancements' })
    expect(r).toEqual({ authenticated: true, loginWall: false })
  })
})

describe('decidePreflight', () => {
  it('skips entirely when no figma url', () => {
    expect(decidePreflight({ figmaUrl: '', probe: null, allowProvisional: false })).toEqual({ action: 'skip', marker: null })
  })
  it('passes an authenticated probe', () => {
    const probe = { pathname: '/design/x/Y', hasEmailInput: false, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: false })).toEqual({ action: 'pass', marker: null })
  })
  it('halts an unauthenticated probe without the override', () => {
    const probe = { pathname: '/email_only', hasEmailInput: true, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: false })).toEqual({ action: 'halt', marker: 'HALT_UX_PREFLIGHT' })
  })
  it('goes provisional when the override is set', () => {
    const probe = { pathname: '/email_only', hasEmailInput: true, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: true })).toEqual({ action: 'provisional', marker: null })
  })
})

// A --reuse-evidence-from run carries the figma family forward wholesale, so the
// UX evidence it will draft against was captured during an EARLIER authenticated
// session. Probing live Figma access then gates the run on a session it does not
// need, and both escapes damage the plan: clearing seed_figma_url drops the
// "UX / Figma" provenance row from finalPlanHeader, and --allow-provisional-ux
// stamps figma-pending on a plan whose figma evidence is complete.
//
// BOTH signals are required, and that is the whole point. The reuse manifest
// proves the bytes came from a prior authenticated capture; the file proves they
// are actually here. Either alone is a silent-degrade backdoor — a stray or
// zero-byte figma_metadata file must never buy a pass past the auth gate.
describe('isCarriedForwardUxEvidence', () => {
  const reused = ['jira', 'confluence', 'figma']

  it('is true when the reuse manifest claims figma AND the metadata has real bytes', () => {
    expect(isCarriedForwardUxEvidence({ familiesReused: reused, metadataBytes: 25509 })).toBe(true)
  })
  it('is false when figma was re-fetched rather than carried forward', () => {
    expect(isCarriedForwardUxEvidence({ familiesReused: ['jira', 'confluence'], metadataBytes: 25509 })).toBe(false)
  })
  it('is false when the manifest claims figma but no metadata landed', () => {
    expect(isCarriedForwardUxEvidence({ familiesReused: reused, metadataBytes: 0 })).toBe(false)
  })
  it('is false for a run that reused nothing at all', () => {
    expect(isCarriedForwardUxEvidence({ familiesReused: [], metadataBytes: 0 })).toBe(false)
    expect(isCarriedForwardUxEvidence(null)).toBe(false)
    expect(isCarriedForwardUxEvidence(undefined)).toBe(false)
  })
})

describe('decidePreflight with carried-forward evidence', () => {
  const uxEvidence = { familiesReused: ['figma'], metadataBytes: 25509 }

  it('passes on carried-forward evidence without consulting a probe', () => {
    expect(decidePreflight({ figmaUrl: 'u', probe: null, allowProvisional: false, uxEvidence }))
      .toEqual({ action: 'evidence_pass', marker: null })
  })
  it('still halts an unauthenticated probe when the evidence was NOT carried forward', () => {
    const probe = { pathname: '/email_only', hasEmailInput: true, bodyText: '' }
    const notReused = { familiesReused: [], metadataBytes: 0 }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: false, uxEvidence: notReused }))
      .toEqual({ action: 'halt', marker: 'HALT_UX_PREFLIGHT' })
  })
  it('never resurrects a run with no figma url at all', () => {
    expect(decidePreflight({ figmaUrl: '', probe: null, allowProvisional: false, uxEvidence }))
      .toEqual({ action: 'skip', marker: null })
  })
})

describe('stampProvisional', () => {
  it('adds a figma-pending marker immutably and idempotently', () => {
    const t0 = { feature_id: 'X' }
    const t1 = stampProvisional(t0, '2026-07-11T00:00:00Z')
    expect(t1.provisional).toEqual([{ kind: 'figma-pending', created_at: '2026-07-11T00:00:00Z' }])
    expect(t0.provisional).toBeUndefined() // no mutation
    const t2 = stampProvisional(t1, '2026-07-11T01:00:00Z')
    expect(t2.provisional).toHaveLength(1) // idempotent
  })
})
