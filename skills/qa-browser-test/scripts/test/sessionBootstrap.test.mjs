import { describe, it, expect } from 'vitest'
import { buildSessionBootstrapBlock } from '../lib/sessionBootstrap.mjs'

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
})
