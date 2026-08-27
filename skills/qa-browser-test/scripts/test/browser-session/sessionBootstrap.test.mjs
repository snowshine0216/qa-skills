import { describe, it, expect } from 'vitest'
import { buildSessionBootstrapBlock, BROWSER_UNIT_REQUIRED_ENV } from '../../lib/browser-session/sessionBootstrap.mjs'
import { buildSessionPreflightBlock } from '../../lib/browser-session/sessionPreflight.mjs'

// The block names its session as a LITERAL now, not via `$QA_BROWSER_PW_SESSION` — a
// Claude-dispatched subagent inherits no env, so the variable was never set and the block's
// `${VAR:?}` guard aborted the unit before any browser action. See sessionPinContract.test.mjs
// for the measurement and for why a `:=` default to the base session name is not the fix.
const SESSION = 'qa-BCIN-2681'

describe('buildSessionBootstrapBlock', () => {
  it('enters the explicit owner before listing and conditionally opening the session', () => {
    const md = buildSessionBootstrapBlock({ sessionName: SESSION, sessionOwnerDir: "/checkout/owner's tree" })
    const cd = `cd -- '/checkout/owner'\"'\"'s tree'`
    expect(md.indexOf(cd)).toBeLessThan(md.indexOf('playwright-cli list 2>/dev/null'))
    expect(md.indexOf(cd)).toBeLessThan(md.indexOf(`playwright-cli -s="${SESSION}"`))
    expect(md.split(cd)).toHaveLength(2)
  })
  it('includes the ensure-session bash snippet', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
    expect(md).toMatch(/playwright-cli list/)
    expect(md).toContain(SESSION)
    expect(md).toMatch(/PLAYWRIGHT_CLI_SESSION/)
    expect(md).toContain(`playwright-cli -s="${SESSION}" --config=`)
    expect(md).toContain(' open')
  })

  it('uses the run-local connectivity config instead of inheriting a proxy implicitly', () => {
    const configPath = '/run/context/playwright.config.json'
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION, configPath })
    expect(md).toContain(`--config="${configPath}" open`)
    expect(md).not.toContain('PLAYWRIGHT_MCP_PROXY_SERVER')
  })

  it('omits --headed when headless=true (default)', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
    expect(md).not.toMatch(/--headed/)
    expect(md).not.toMatch(/--no-headless/)
  })

  // Was `--no-headless`, which playwright-cli does not have: measured against the binary it
  // prints `Unknown option: --headless`, opens NOTHING, and **exits 0**, so the bootstrap read
  // as successful and every later call answered "is not open". Only the headed branch was hit.
  it('emits --headed when headless=false', () => {
    const md = buildSessionBootstrapBlock({ headless: false, sessionName: SESSION })
    expect(md).toMatch(new RegExp(`playwright-cli -s="${SESSION}" --config=.* open --headed`))
    expect(md).not.toMatch(/--no-headless/)
  })

  it('warns the executor never to call playwright-cli attach --cdp', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
    expect(md).toMatch(/do NOT call.*attach.*--cdp/i)
  })

  it('returns a section heading "## Browser session"', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
    expect(md).toMatch(/^## Browser session/m)
  })

  // Was: "hard-fails when QA_BROWSER_PW_SESSION is empty or unset (bash :? guard)". The guard
  // was the abort — the variable is never set under a Claude dispatch, so the check fired on
  // every unit. The failure moved from the executor's shell to the builder: there is no runtime
  // variable left to be empty, and a caller that supplies no name cannot produce a prompt.
  it('refuses to emit a block with no session name, rather than emitting a bash guard', () => {
    expect(() => buildSessionBootstrapBlock({ headless: true })).toThrow(/sessionName/)
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
    expect(md).not.toMatch(/QA_BROWSER_PW_SESSION/)
  })

  // Account-lockout safety (item 6). Every lane authenticates as the same shared
  // user, and the server disables that account after ~5 consecutive failed logins.
  // The instruction that bounds retries is prose in a generated prompt — trivially
  // deleted with nothing noticing — so pin it.
  describe('login attempt cap', () => {
    it('caps mid-scenario login at ONE attempt per unit', () => {
      const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
      expect(md).toMatch(/at most ONE login attempt per unit/i)
    })

    it('tells the executor to report blocked rather than retry', () => {
      const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
      expect(md).toMatch(/\bblocked\b/i)
      expect(md).toMatch(/[Dd]o not retry/)
    })

    it('states the lockout rationale, so the cap is not "tidied away" as redundant', () => {
      const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
      expect(md).toMatch(/disables that account|locked|lockout/i)
      expect(md).toMatch(/shared|same shared user/i)
    })

    it('does not invite falling back to another account', () => {
      const md = buildSessionBootstrapBlock({ headless: true, sessionName: SESSION })
      expect(md).toMatch(/do not fall back to another account/i)
    })
  })
})

// The declared contract and the guards that enforce it must not drift apart: a var
// the preflight hard-fails on but nobody declares is exactly the gap item 6 fixed.
describe('BROWSER_UNIT_REQUIRED_ENV', () => {
  it('declares every credential the preflight block guards with ${VAR:?}', () => {
    const md = buildSessionPreflightBlock({ headless: true, sessionName: 'qa-BCIN-8194', dashboardUrl: 'https://example/app/x/y/edit' })
    const guarded = [...md.matchAll(/\$\{(QA_LIBRARY_[A-Z_]+):\?/g)].map((m) => m[1])
    expect(guarded.length).toBeGreaterThan(0)
    for (const name of guarded) expect(BROWSER_UNIT_REQUIRED_ENV).toContain(name)
  })

  it('is frozen — callers embed it in manifests and must not mutate it', () => {
    expect(Object.isFrozen(BROWSER_UNIT_REQUIRED_ENV)).toBe(true)
  })
})

// The block renders `playwright-cli -s="<name>" open` for the unit to run, so this is the
// last orchestrator-side moment before a browser is opened on that name — and it is the ONE
// site every browser-driving unit prompt routes through (Stage 5 object-creator, Stage 5
// page-builder, Stage 6 scenario executor). It already refuses a name that is absent and one
// that is not shell-safe; length is the third property of the same value.
describe('buildSessionBootstrapBlock refuses an over-budget session name', () => {
  it('throws rather than rendering a name that cannot bind its socket', () => {
    expect(() => buildSessionBootstrapBlock({ sessionName: 'qa-lane-probe-run-w1' }))
      .toThrow(/buildSessionBootstrapBlock.*20 chars.*17-char/s)
  })

  it('accepts a name at exactly the budget', () => {
    expect(() => buildSessionBootstrapBlock({ sessionName: 'q'.repeat(17) })).not.toThrow()
  })

  it('the failure lands at prompt-BUILD time, not in the executor shell', () => {
    // The whole point: an over-budget name must stop the orchestrator, not produce a runnable
    // block whose `open` exits 0 and whose every later call answers "is not open".
    let block = null
    try { block = buildSessionBootstrapBlock({ sessionName: 'qa-lane-probe-run-w1' }) } catch { /* expected */ }
    expect(block).toBeNull()
  })
})
