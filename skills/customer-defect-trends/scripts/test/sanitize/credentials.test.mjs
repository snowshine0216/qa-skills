import { describe, expect, it } from 'vitest'
import { redactCredentials } from '../../lib/sanitize/credentials.mjs'

describe('redactCredentials', () => {
  it.each([
    ['password: x', 'password: [REDACTED]'],
    ['password: "two word secret"', 'password: [REDACTED]'],
    ['Authorization: Bearer abc.def', 'Authorization: [REDACTED]'],
    ['https://host/path?token=secret', 'https://host/path?token=[REDACTED]'],
    ['token: synthetic-token', 'token: [REDACTED]'],
    ['api_key: synthetic-key', 'api_key: [REDACTED]'],
    ['X-API-Key: synthetic-key', 'X-API-Key: [REDACTED]'],
    ['client_secret = synthetic-value', 'client_secret = [REDACTED]'],
    ['Cookie: session=synthetic-cookie', 'Cookie: [REDACTED]'],
    ['https://host/path?X-Amz-Signature=synthetic-signature', 'https://host/path?X-Amz-Signature=[REDACTED]'],
    ['postgres://synthetic-user:synthetic-pass@db.test/app', 'postgres://[REDACTED]@db.test/app'],
  ])('redacts %s', (input, expected) => {
    const result = redactCredentials(input)
    expect(result.text).toBe(expected)
    expect(result.findings.length).toBeGreaterThan(0)
    expect(JSON.stringify(result)).not.toContain('synthetic-value')
    expect(JSON.stringify(result)).not.toMatch(/password: x/i)
  })

  it('leaves credentials-free text unchanged', () => {
    const result = redactCredentials('export failed for a dashboard filter')
    expect(result.text).toBe('export failed for a dashboard filter')
    expect(result.findings).toEqual([])
  })
})
