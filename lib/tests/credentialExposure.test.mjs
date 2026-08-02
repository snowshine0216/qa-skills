import { describe, expect, it } from 'vitest'
import { credentialKeyPaths, redactCredentialFields } from '../credentialExposure.mjs'

describe('credential exposure helpers', () => {
  it('removes credential values while preserving safe references and its input', () => {
    const input = { password: 'secret', pass_env: 'QA_PASS', nested: { QA_LANE_1_PASS: 'secret', username: 'u' } }
    expect(redactCredentialFields(input)).toEqual({ pass_env: 'QA_PASS', nested: { username: 'u' } })
    expect(input.password).toBe('secret')
  })

  it('reports key paths without returning credential values', () => {
    expect(credentialKeyPaths({ profiles: { p1: { password: 'secret' } } }))
      .toEqual(['profiles.p1.password'])
  })
})
