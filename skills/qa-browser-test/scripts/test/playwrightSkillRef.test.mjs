import { describe, it, expect } from 'vitest'
// Physical home, not a facade re-export through scenarioRunner.mjs — the ratchet rejects
// facade-routed imports, and this block moved out of that module when it needed room.
import { buildPlaywrightSkillRef } from '../lib/scenario-execution/browserEnvBlocks.mjs'

const CREDS = { path: '/fixture/repo/.env', defines: true }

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

  it('names each slot pass var in the load step, not just in the table', () => {
    const ref = buildPlaywrightSkillRef(MULTI_ENV, true, CREDS)
    expect(ref).toMatch(/QA_LIBRARY_ADMIN_PASS:\?/)
    expect(ref).toMatch(/QA_WEBSTATION_ADMIN_PASS:\?/)
  })
})

// The defect this block closes: both branches used to hand the unit bare `$VAR` names.
// A Claude-dispatched subagent has no environment, so those resolved to nothing and
// login.md's `${VAR:?}` guards aborted the unit before any browser action.
describe('buildPlaywrightSkillRef — tells the unit where to GET credentials', () => {
  const FLAT = { url: 'https://test.example.com/Library/' }

  it.each([
    ['legacy flat', FLAT],
    ['multi-env', { envs: { library: { urls: { default: 'https://l/' }, users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } } } } }],
  ])('renders a runnable load step naming the resolved .env — %s', (_label, envInfo) => {
    const ref = buildPlaywrightSkillRef(envInfo, true, CREDS)
    expect(ref).toContain('/fixture/repo/.env')
    expect(ref).toMatch(/set -a; \. "\/fixture\/repo\/\.env"; set \+a/)
  })

  it('never emits the OLD bare-credentials line that promised an inherited environment', () => {
    const ref = buildPlaywrightSkillRef(FLAT, true, CREDS)
    expect(ref).not.toMatch(/Credentials: `\$QA_LIBRARY_DEFAULT_USER` \/ `\$QA_LIBRARY_DEFAULT_PASS`/)
  })

  it('still emits a credentials section when the caller passes NO resolved source', () => {
    // An absent section would read to the executor as "no credentials needed" — the exact
    // silent-promise shape this change exists to end. It must say so out loud instead.
    const ref = buildPlaywrightSkillRef(FLAT, true, null)
    expect(ref).toMatch(/Credentials/)
    expect(ref).toMatch(/blocked/i)
  })

  it('teaches --raw on the password fill, since a bare fill echoes the value', () => {
    const ref = buildPlaywrightSkillRef(FLAT, true, CREDS)
    expect(ref).toMatch(/--submit --raw/)
  })

  it('carries no password VALUE — the manifest holding this prompt is written to disk', () => {
    const ref = buildPlaywrightSkillRef(FLAT, true, CREDS)
    // Only names and a path may appear; assert the shape that would indicate a leak.
    expect(ref).not.toMatch(/QA_LIBRARY_DEFAULT_PASS\s*=\s*\S/)
  })
})
