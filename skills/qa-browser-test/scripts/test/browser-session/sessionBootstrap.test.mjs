import { describe, it, expect } from 'vitest'
import { buildSessionBootstrapBlock, buildSessionPreflightBlock, BROWSER_UNIT_REQUIRED_ENV } from '../../lib/browser-session/sessionBootstrap.mjs'

describe('buildSessionBootstrapBlock', () => {
  it('includes the ensure-session bash snippet', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/playwright-cli list/)
    expect(md).toMatch(/\$QA_BROWSER_PW_SESSION/)
    expect(md).toMatch(/PLAYWRIGHT_CLI_SESSION/)
    expect(md).toMatch(/playwright-cli -s="\$QA_BROWSER_PW_SESSION" open/)
  })

  it('omits --headed when headless=true (default)', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).not.toMatch(/--headed/)
    expect(md).not.toMatch(/--no-headless/)
  })

  it('emits --no-headless when headless=false', () => {
    const md = buildSessionBootstrapBlock({ headless: false })
    expect(md).toMatch(/--no-headless/)
  })

  it('warns the executor never to call playwright-cli attach --cdp', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/do NOT call.*attach.*--cdp/i)
  })

  it('returns a section heading "## Browser session"', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    expect(md).toMatch(/^## Browser session/m)
  })

  it('hard-fails when QA_BROWSER_PW_SESSION is empty or unset (bash :? guard)', () => {
    const md = buildSessionBootstrapBlock({ headless: true })
    // The ${VAR:?msg} form is the bash builtin for "fail with message if unset/empty".
    expect(md).toMatch(/\$\{QA_BROWSER_PW_SESSION:\?/)
  })

  // Account-lockout safety (item 6). Every lane authenticates as the same shared
  // user, and the server disables that account after ~5 consecutive failed logins.
  // The instruction that bounds retries is prose in a generated prompt — trivially
  // deleted with nothing noticing — so pin it.
  describe('login attempt cap', () => {
    it('caps mid-scenario login at ONE attempt per unit', () => {
      const md = buildSessionBootstrapBlock({ headless: true })
      expect(md).toMatch(/at most ONE login attempt per unit/i)
    })

    it('tells the executor to report blocked rather than retry', () => {
      const md = buildSessionBootstrapBlock({ headless: true })
      expect(md).toMatch(/\bblocked\b/i)
      expect(md).toMatch(/[Dd]o not retry/)
    })

    it('states the lockout rationale, so the cap is not "tidied away" as redundant', () => {
      const md = buildSessionBootstrapBlock({ headless: true })
      expect(md).toMatch(/disables that account|locked|lockout/i)
      expect(md).toMatch(/shared|same shared user/i)
    })

    it('does not invite falling back to another account', () => {
      const md = buildSessionBootstrapBlock({ headless: true })
      expect(md).toMatch(/do not fall back to another account/i)
    })
  })
})

// The declared contract and the guards that enforce it must not drift apart: a var
// the preflight hard-fails on but nobody declares is exactly the gap item 6 fixed.
describe('BROWSER_UNIT_REQUIRED_ENV', () => {
  it('declares every credential the preflight block guards with ${VAR:?}', () => {
    const md = buildSessionPreflightBlock({ headless: true, dashboardUrl: 'https://example/app/x/y/edit' })
    const guarded = [...md.matchAll(/\$\{(QA_LIBRARY_[A-Z_]+):\?/g)].map((m) => m[1])
    expect(guarded.length).toBeGreaterThan(0)
    for (const name of guarded) expect(BROWSER_UNIT_REQUIRED_ENV).toContain(name)
  })

  it('is frozen — callers embed it in manifests and must not mutate it', () => {
    expect(Object.isFrozen(BROWSER_UNIT_REQUIRED_ENV)).toBe(true)
  })
})
