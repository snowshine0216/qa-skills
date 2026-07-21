import { describe, it, expect } from 'vitest'
import { collectRequiredEnv, assertRequiredEnv } from '../../lib/browser-session/manifestPreflight.mjs'

const req = (requiresEnv) => ({
  openclaw: {
    agentName: 'qa-scenario-executor',
    args: { label: 'execute-scenario-01', task: 'do it' },
    env: { QA_BROWSER_UNIT_ID: 'scenario-01' },
    ...(requiresEnv ? { requires_env: requiresEnv } : {}),
  },
})

describe('collectRequiredEnv', () => {
  it('unions requires_env across every request, deduped and sorted', () => {
    const manifest = { requests: [req(['B_VAR', 'A_VAR']), req(['A_VAR', 'C_VAR'])] }
    expect(collectRequiredEnv(manifest)).toEqual(['A_VAR', 'B_VAR', 'C_VAR'])
  })

  it('returns [] for a manifest whose units declare nothing', () => {
    expect(collectRequiredEnv({ requests: [req(null)] })).toEqual([])
  })

  it('returns [] for an empty or malformed manifest', () => {
    expect(collectRequiredEnv({ requests: [] })).toEqual([])
    expect(collectRequiredEnv({})).toEqual([])
    expect(collectRequiredEnv(null)).toEqual([])
  })
})

describe('assertRequiredEnv', () => {
  it('passes when every declared var is set', () => {
    const manifest = { requests: [req(['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'])] }
    expect(() => assertRequiredEnv(manifest, {
      QA_LIBRARY_DEFAULT_USER: 'mstr1',
      QA_LIBRARY_DEFAULT_PASS: 'pw',
    })).not.toThrow()
  })

  it('names every missing var at once, not just the first', () => {
    const manifest = { requests: [req(['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'])] }
    expect(() => assertRequiredEnv(manifest, {})).toThrow(/QA_LIBRARY_DEFAULT_USER/)
    expect(() => assertRequiredEnv(manifest, {})).toThrow(/QA_LIBRARY_DEFAULT_PASS/)
  })

  it('treats a set-but-empty var as missing', () => {
    const manifest = { requests: [req(['QA_LIBRARY_DEFAULT_PASS'])] }
    expect(() => assertRequiredEnv(manifest, { QA_LIBRARY_DEFAULT_PASS: '' })).toThrow(/QA_LIBRARY_DEFAULT_PASS/)
    expect(() => assertRequiredEnv(manifest, { QA_LIBRARY_DEFAULT_PASS: '   ' })).toThrow(/QA_LIBRARY_DEFAULT_PASS/)
  })

  it('never echoes a credential value into the error message', () => {
    const manifest = { requests: [req(['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'])] }
    let msg = ''
    try {
      assertRequiredEnv(manifest, { QA_LIBRARY_DEFAULT_USER: 'mstr1' })
    } catch (e) { msg = e.message }
    expect(msg).toMatch(/QA_LIBRARY_DEFAULT_PASS/)
    expect(msg).not.toMatch(/mstr1/)
  })

  it('is a no-op when nothing is declared', () => {
    expect(() => assertRequiredEnv({ requests: [req(null)] }, {})).not.toThrow()
  })
})
