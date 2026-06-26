// skills/library-language-users/scripts/test/env.test.mjs
import { describe, it, expect } from 'vitest'
import { loadEnv, redact } from '../lib/env.mjs'

const full = {
  LIB_BASE_URL: 'https://h/MicroStrategyLibrary/',
  LIB_ADMIN_USER: 'administrator',
  LIB_ADMIN_PASS: '1',
  NEW_USER_PASS: '1',
}

describe('loadEnv', () => {
  it('returns a normalized config with trailing slash stripped and default source user', () => {
    const cfg = loadEnv(full)
    expect(cfg).toEqual({
      baseUrl: 'https://h/MicroStrategyLibrary',
      adminUser: 'administrator',
      adminPass: '1',
      newUserPass: '1',
      sourceUser: 'aexpm',
    })
  })

  it('honors an explicit SOURCE_USER', () => {
    expect(loadEnv({ ...full, SOURCE_USER: 'tester' }).sourceUser).toBe('tester')
  })

  it('throws listing every missing required var', () => {
    expect(() => loadEnv({ LIB_BASE_URL: 'x' })).toThrow(/LIB_ADMIN_USER, LIB_ADMIN_PASS, NEW_USER_PASS/)
  })
})

describe('redact', () => {
  it('masks both passwords', () => {
    const r = redact(loadEnv(full))
    expect(r.adminPass).toBe('***')
    expect(r.newUserPass).toBe('***')
    expect(r.adminUser).toBe('administrator')
  })
})
