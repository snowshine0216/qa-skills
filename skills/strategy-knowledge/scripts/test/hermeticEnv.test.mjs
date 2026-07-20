import { describe, it, expect } from 'vitest'
import { hermeticEnv } from './testHelpers.mjs'

describe('hermeticEnv', () => {
  it('applies the isolated HOME', () => {
    expect(hermeticEnv({ PATH: '/bin' }, '/tmp/home').HOME).toBe('/tmp/home')
  })

  it('passes caller overrides through', () => {
    expect(hermeticEnv({}, '/tmp/home', { KNOWLEDGE_DIR: '/k' }).KNOWLEDGE_DIR).toBe('/k')
  })

  // The bug: a caller passing HOME used to win, re-pointing the spawn at a real home.
  it('a caller CANNOT override HOME', () => {
    const env = hermeticEnv({ HOME: '/Users/real' }, '/tmp/home', { HOME: '/Users/real' })
    expect(env.HOME).toBe('/tmp/home')
  })

  it('drops npm_config_prefix even when a caller re-adds it', () => {
    const env = hermeticEnv({ npm_config_prefix: '/usr/local' }, '/tmp/home', { npm_config_prefix: '/opt' })
    expect(env.npm_config_prefix).toBeUndefined()
  })

  it('does not mutate the base env or the overrides', () => {
    const base = { HOME: '/Users/real', npm_config_prefix: '/usr/local' }
    const overrides = { HOME: '/Users/real' }
    hermeticEnv(base, '/tmp/home', overrides)
    expect(base).toEqual({ HOME: '/Users/real', npm_config_prefix: '/usr/local' })
    expect(overrides).toEqual({ HOME: '/Users/real' })
  })
})
