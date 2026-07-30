import { describe, it, expect } from 'vitest'
import { buildPlaywrightSkillRef } from '../lib/scenario-execution/scenarioRunner.mjs'

describe('buildPlaywrightSkillRef — legacy flat envInfo (no envs)', () => {
  const ENV_INFO = { url: 'https://test.example.com/Library/', user: 'testuser' }

  it('contains playwright-cli reference', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(ref).toContain('playwright-cli')
  })

  it('contains the env URL', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(ref).toContain('https://test.example.com/Library/')
  })

  it('omits the headed note when headless is true', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(ref).not.toContain('--headed')
    expect(ref).not.toContain('--no-headless')
  })

  // The note used to tell the executor to pass `--no-headless`, which playwright-cli does not
  // have: it prints `Unknown option: --headless`, opens NOTHING, and exits 0. It now teaches
  // `--headed` and names the bad flag only to stop an executor "correcting" it back.
  it('tells the executor to pass --headed when headless is false', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, false)
    expect(ref).toContain('`--headed`')
    expect(ref).toMatch(/`--no-headless` is not an option/)
  })

  it('returns a string', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(typeof ref).toBe('string')
    expect(ref.length).toBeGreaterThan(0)
  })

  it('does not embed the CDP attach instruction', () => {
    const ref = buildPlaywrightSkillRef(ENV_INFO, true)
    expect(ref).not.toMatch(/attach\s+--cdp/)
  })
})

describe('buildPlaywrightSkillRef — multi-env (envs)', () => {
  const MULTI_ENV = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: {
          admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' },
          user2: { user: 'user2', pass_env: 'QA_LIBRARY_USER2_PASS' },
        },
      },
      webstation: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary/apps/admin-modeling' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
      },
    },
  }

  it('lists every configured URL slot by role.slot', () => {
    const ref = buildPlaywrightSkillRef(MULTI_ENV, true)
    expect(ref).toContain('library.default')
    expect(ref).toContain('https://lib.com/MicroStrategyLibrary')
    expect(ref).toContain('webstation.default')
    expect(ref).toContain('https://lib.com/MicroStrategyLibrary/apps/admin-modeling')
  })

  it('lists every user slot with its pass_env reference', () => {
    const ref = buildPlaywrightSkillRef(MULTI_ENV, true)
    expect(ref).toContain('username=mstr1')
    expect(ref).toContain('$QA_LIBRARY_ADMIN_PASS')
    expect(ref).toContain('$QA_LIBRARY_USER2_PASS')
    expect(ref).toContain('$QA_WEBSTATION_ADMIN_PASS')
  })

  it('instructs the executor to resolve {role.slot.*} placeholders', () => {
    const ref = buildPlaywrightSkillRef(MULTI_ENV, true)
    expect(ref).toContain('{library.admin.user}')
    expect(ref).toContain('never prompt the user')
  })

  it('does not embed the CDP attach instruction', () => {
    const ref = buildPlaywrightSkillRef(MULTI_ENV, true)
    expect(ref).not.toMatch(/attach\s+--cdp/)
  })
})
