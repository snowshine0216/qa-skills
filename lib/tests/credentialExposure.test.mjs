import { describe, expect, it } from 'vitest'
import { credentialFindingsInText, credentialKeyPaths, credentialValues, redactCredentialFields } from '../credentialExposure.mjs'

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

  it('finds credential keys on their physical JSONL line', () => {
    const findings = credentialFindingsInText('{"safe":true}\n{"nested":{"password":"hidden"}}\n', { format: 'jsonl' })
    expect(findings).toEqual(['line 2:nested.password'])
    expect(findings.join(' ')).not.toContain('hidden')
  })

  it('finds a known runtime secret in a generic text field without returning its value', () => {
    const findings = credentialFindingsInText('task output: accidental-sentinel', {
      format: 'text', secretValues: ['accidental-sentinel'],
    })
    expect(findings).toEqual(['runtime-secret-value'])
    expect(findings.join(' ')).not.toContain('accidental-sentinel')
  })

  it('finds previously unknown credential assignments in plain text', () => {
    expect(credentialFindingsInText('result\npassword: novel-value\n', { format: 'text' }))
      .toEqual(['text:password'])
  })

  it('matches escaped and short secrets against parsed JSON scalar values', () => {
    expect(credentialFindingsInText(JSON.stringify({ detail: 'quote"\nsecret' }), {
      format: 'json', secretValues: ['quote"\nsecret'],
    })).toContain('runtime-secret-value')
    expect(credentialFindingsInText('{"detail":"p1"}', { format: 'json', secretValues: ['p1'] }))
      .toContain('runtime-secret-value')
  })

  it('extracts only populated credential values for fingerprinting at the I/O boundary', () => {
    expect(credentialValues({ user: 'safe', password: 'p1', nested: { token: 't1', pass_env: 'QA_PASS' } }))
      .toEqual(['p1', 't1'])
  })
})
