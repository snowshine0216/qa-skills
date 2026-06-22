import { describe, test, expect } from 'vitest'
import { loadConfig, redactConfig } from '../src/config.mjs'

const raw = {
  baseUrl: 'https://host/MicroStrategyLibrary/',
  template: { interactions: [], errors: [], networkErrors: [], metadata: {} },
  stages: [{ name: 'smoke', concurrency: 5, durationSec: 30, gate: true }],
  breaker: { windowSec: 10, minSamples: 50, maxErrorRate: 0.1, maxP99Ms: 10000 },
}
const env = { LT_USER: 'Administrator', LT_PASS: 'secret' }

describe('loadConfig', () => {
  test('reads credentials from env, not from the config file', () => {
    const c = loadConfig(raw, env)
    expect(c.creds).toEqual({ user: 'Administrator', pass: 'secret' })
  })

  test('normalizes baseUrl by stripping a trailing slash', () => {
    const c = loadConfig(raw, env)
    expect(c.baseUrl).toBe('https://host/MicroStrategyLibrary')
  })

  test('defaults loginPath when not provided', () => {
    const c = loadConfig(raw, env)
    expect(c.loginPath).toBe('/api/auth/login')
  })

  test('throws when LT_USER is missing', () => {
    expect(() => loadConfig(raw, { LT_PASS: 'x' })).toThrow(/LT_USER/)
  })

  test('throws when LT_PASS is missing', () => {
    expect(() => loadConfig(raw, { LT_USER: 'x' })).toThrow(/LT_PASS/)
  })

  test('throws when baseUrl is missing from config', () => {
    const { baseUrl, ...noBase } = raw
    expect(() => loadConfig(noBase, env)).toThrow(/baseUrl/)
  })

  test('throws when stages are empty', () => {
    expect(() => loadConfig({ ...raw, stages: [] }, env)).toThrow(/stages/)
  })

  test('passes the optional pilot block through', () => {
    const pilot = { levels: [1, 2, 4], holdSec: 20, maxErrorRate: 0.05 }
    expect(loadConfig({ ...raw, pilot }, env).pilot).toEqual(pilot)
  })

  test('passes flow ids (dossierId/projectId/applicationId) through', () => {
    const c = loadConfig({ ...raw, dossierId: 'D1', projectId: 'P1', applicationId: 'A1' }, env)
    expect(c.dossierId).toBe('D1')
    expect(c.projectId).toBe('P1')
    expect(c.applicationId).toBe('A1')
  })
})

describe('loadConfig — session from env (no login)', () => {
  const tokenEnv = { LT_TOKEN: 'tkn123', LT_COOKIE: 'iSession=tkn123; JSESSIONID=J' }

  test('uses LT_TOKEN/LT_COOKIE as a static session when present', () => {
    const c = loadConfig(raw, tokenEnv)
    expect(c.session).toEqual({ token: 'tkn123', cookieHeader: 'iSession=tkn123; JSESSIONID=J' })
    expect(c.creds).toBeNull()
  })

  test('falls back to user/pass creds when no token is given', () => {
    const c = loadConfig(raw, env)
    expect(c.session).toBeNull()
    expect(c.creds).toEqual({ user: 'Administrator', pass: 'secret' })
  })

  test('throws when neither a token nor user/pass is provided', () => {
    expect(() => loadConfig(raw, {})).toThrow(/LT_TOKEN.*LT_USER|credentials|LT_USER/)
  })

  test('redactConfig masks a static session token', () => {
    const c = loadConfig(raw, tokenEnv)
    expect(redactConfig(c).session.token).toBe('***')
  })
})

describe('redactConfig', () => {
  test('replaces credentials so the resolved config is safe to write', () => {
    const c = loadConfig(raw, env)
    const safe = redactConfig(c)
    expect(safe.creds.pass).toBe('***')
    expect(safe.creds.user).toBe('Administrator')
    expect(c.creds.pass).toBe('secret') // original untouched
  })
})
