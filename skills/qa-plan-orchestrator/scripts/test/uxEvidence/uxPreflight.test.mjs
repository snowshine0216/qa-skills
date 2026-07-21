import { describe, it, expect } from 'vitest'
import { evaluateAuthMarkers, decidePreflight, stampProvisional } from '../../lib/uxEvidence/uxPreflight.mjs'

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
