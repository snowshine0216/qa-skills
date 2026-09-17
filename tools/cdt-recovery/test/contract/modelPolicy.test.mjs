import { describe, expect, test } from 'vitest'

const loadPolicy = () => import('../../scripts/lib/contract/modelPolicy.mjs')
const identity = overrides => ({ role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high', ...overrides })
const input = overrides => ({
  requested: identity(), configured: identity(), loaded: identity(), resolved: identity(),
  fallback: 'forbidden-without-user-change', retry: null, ...overrides,
})
const codes = result => result.issues.map(({ code }) => code)

describe('validateModelPolicy', () => {
  test('verifies matching requested, configured, loaded, and resolved Sol/high', async () => {
    const { validateModelPolicy } = await loadPolicy()
    expect(validateModelPolicy(input())).toEqual({ valid: true, status: 'runtime resolution verified', issues: [] })
  })

  test.each([
    ['requested mismatch', { requested: identity({ model: 'gpt-5.6-terra' }) }, 'REQUESTED_MODEL_MISMATCH'],
    ['configured mismatch', { configured: identity({ model: 'gpt-5.6-terra' }) }, 'CONFIGURED_MODEL_MISMATCH'],
    ['loaded same-name role pinned to Terra', { loaded: identity({ model: 'gpt-5.6-terra' }) }, 'LOADED_MODEL_MISMATCH'],
    ['resolved mismatch', { resolved: identity({ reasoningEffort: 'medium' }) }, 'RESOLVED_MODEL_MISMATCH'],
    ['missing configured effort', { configured: identity({ reasoningEffort: undefined }) }, 'CONFIGURED_MODEL_MISMATCH'],
    ['missing loaded effort', { loaded: identity({ reasoningEffort: undefined }) }, 'LOADED_MODEL_MISMATCH'],
    ['capacity fallback retry', { retry: { reason: 'capacity', from: identity(), to: identity({ model: 'gpt-5.6-terra' }) } }, 'MODEL_FALLBACK_FORBIDDEN'],
  ])('rejects %s', async (_label, overrides, code) => {
    const { validateModelPolicy } = await loadPolicy()
    expect(codes(validateModelPolicy(input(overrides)))).toContain(code)
  })

  test('reports runtime resolution unobservable only after configuration and loaded identity verify', async () => {
    const { validateModelPolicy } = await loadPolicy()
    expect(validateModelPolicy(input({ resolved: null }))).toEqual({
      valid: true,
      status: 'configuration verified; runtime resolution unobservable',
      issues: [],
    })
  })

  test('does not use unobservable runtime metadata to hide a loaded mismatch', async () => {
    const { validateModelPolicy } = await loadPolicy()
    const result = validateModelPolicy(input({ loaded: identity({ reasoningEffort: 'medium' }), resolved: null }))
    expect(result.valid).toBe(false)
    expect(result.status).toBe('model policy rejected')
  })
})
