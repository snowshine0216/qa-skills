import { describe, it, expect } from 'vitest'
import { buildSessionPreflightBlock, DEFAULT_CANVAS_SELECTOR } from '../lib/browser-session/sessionPreflight.mjs'
import { BROWSER_UNIT_REQUIRED_ENV } from '../lib/browser-session/sessionBootstrap.mjs'

describe('buildSessionPreflightBlock', () => {
  const BASE_OPTS = {
    headless: true,
    sessionName: 'qa-BCIN-8194',
    dashboardUrl: 'https://tec.labs/MicroStrategyLibrary/app/PROJ123/DASH456/edit',
    canvasSelector: '[data-feature-id^="authoring-toolbar"]',
  }

  it('returns a string (pure function — no side effects)', () => {
    const result = buildSessionPreflightBlock(BASE_OPTS)
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
  })

  it('emits a ## Stage 6 preflight heading', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    expect(block).toMatch(/^## Stage 6 preflight/m)
  })

  it('ensures the shared session is alive (reuses buildSessionBootstrapBlock logic)', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    expect(block).toMatch(/playwright-cli list/)
    expect(block).toMatch(/PLAYWRIGHT_CLI_SESSION/)
  })

  // The block is run BY HAND by the orchestrator, and it opens a browser. That makes it the
  // one remaining session-opening site the ninth pass's budget guard could not reach: it named
  // `$QA_BROWSER_PW_SESSION`, so there was no value for assertSessionNameFits to check even in
  // principle. The name is now a required parameter rendered as a literal, which routes it
  // through the SAME assertSessionNameFits every code path uses — no second copy of the budget.
  describe('session name is a guarded literal, not an env var', () => {
    it('renders the name as a literal and names no session env var', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toContain('qa-BCIN-8194')
      expect(block).not.toMatch(/\$\{?QA_BROWSER_PW_SESSION/)
    })

    it('refuses a missing or empty name rather than opening an unnamed session', () => {
      expect(() => buildSessionPreflightBlock({ ...BASE_OPTS, sessionName: undefined })).toThrow(/sessionName/)
      expect(() => buildSessionPreflightBlock({ ...BASE_OPTS, sessionName: '' })).toThrow(/sessionName/)
    })

    it('refuses a name that is not shell/grep safe', () => {
      for (const bad of ['qa run', 'qa;rm -rf /', 'qa$(id)', 'qa.run']) {
        expect(() => buildSessionPreflightBlock({ ...BASE_OPTS, sessionName: bad })).toThrow(/session-safe/)
      }
    })

    // The failure this closes: an over-budget name makes `open` die with listen EINVAL while
    // `playwright-cli list` still reports status:open. Refused here instead of half-opened.
    it('refuses a name over the macOS socket budget, naming this call site', () => {
      expect(() => buildSessionPreflightBlock({ ...BASE_OPTS, sessionName: 'qa-lane-probe-run-w1' }))
        .toThrow(/buildSessionPreflightBlock.*20 chars.*17-char/s)
      expect(() => buildSessionPreflightBlock({ ...BASE_OPTS, sessionName: 'q'.repeat(17) })).not.toThrow()
    })
  })

  it('detects login page and authenticates before proceeding', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    // Must reference the login flow
    expect(block).toMatch(/login/i)
    // Must reference how to fill credentials
    expect(block).toMatch(/QA_LIBRARY_DEFAULT_USER|QA_LIBRARY_DEFAULT_PASS|login\.md/i)
  })

  it('navigates the session to the dashboard /edit URL', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    expect(block).toContain(BASE_OPTS.dashboardUrl)
    expect(block).toMatch(/playwright-cli goto/)
  })

  it('asserts canvas node presence via playwright-cli eval', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    expect(block).toMatch(/playwright-cli.*eval/i)
    expect(block).toContain(BASE_OPTS.canvasSelector)
  })

  it('exits non-zero with a clear message when canvas is absent', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    // Must have a non-zero exit for the canvas-absent case
    expect(block).toMatch(/exit [1-9]|exit\s+[1-9]/i)
    // Must have a message explaining the failure
    expect(block).toMatch(/canvas|editor|preflight|authoring/i)
  })

  // `--headed` is the option playwright-cli actually has; `--no-headless` prints
  // `Unknown option: --headless`, opens nothing, and exits 0.
  it('emits --headed when headless=false', () => {
    const block = buildSessionPreflightBlock({ ...BASE_OPTS, headless: false })
    expect(block).toContain('open --headed')
    expect(block).not.toMatch(/--no-headless/)
  })

  it('omits the headed flag when headless=true', () => {
    const block = buildSessionPreflightBlock({ ...BASE_OPTS, headless: true })
    expect(block).not.toMatch(/--headed/)
  })

  it('uses the default canvas selector when none provided', () => {
    const block = buildSessionPreflightBlock({ headless: true, sessionName: 'qa-x', dashboardUrl: BASE_OPTS.dashboardUrl })
    // Default selector should come from the documented authoring toolbar
    expect(block).toMatch(/authoring-toolbar/i)
  })

  it('accepts a custom canvasSelector parameter', () => {
    const customSelector = '.my-custom-canvas-node'
    const block = buildSessionPreflightBlock({ ...BASE_OPTS, canvasSelector: customSelector })
    expect(block).toContain(customSelector)
  })

  it('emits a clearly-marked dashboardUrl placeholder when no url provided', () => {
    const block = buildSessionPreflightBlock({ headless: true, sessionName: 'qa-x' })
    // Must have a placeholder — orchestrator must fill it in
    expect(block).toMatch(/DASHBOARD_EDIT_URL|<dashboard.*url>|placeholder/i)
  })

  it('does NOT close the session under any condition (preserves the contract)', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    // The preflight must not close the shared session — it's preflight, not teardown
    expect(block).not.toMatch(/playwright-cli.*close/i)
  })

  it('instructs the orchestrator to run this block ONCE before Stage 6 dispatch loop', () => {
    const block = buildSessionPreflightBlock(BASE_OPTS)
    expect(block).toMatch(/once|before.*scenario|pre.*stage.?6|stage.?6.*pre/i)
  })

  // CRITICAL (review fix): the default selector CONTAINS double-quotes
  // (`[data-feature-id^="authoring-toolbar"]`). Interpolating it raw into a
  // double-quoted bash `echo "..."` body terminates the string early and garbles
  // the diagnostic — the whole point of the preflight. The selector belongs in
  // the comment + eval (single-quoted JS string), never the echo body.
  describe('echo diagnostics are not broken by a double-quote-containing selector', () => {
    const echoLines = (block) =>
      block.split('\n').filter((l) => /^\s*echo\s+"/.test(l))

    it('the default selector contains double-quotes (guards the regression)', () => {
      expect(DEFAULT_CANVAS_SELECTOR).toContain('"')
    })

    it('no echo "..." line embeds the canvas selector string', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      for (const line of echoLines(block)) {
        expect(line).not.toContain('authoring-toolbar')
      }
    })

    it('every echo "..." line has balanced double-quotes (even count)', () => {
      const block = buildSessionPreflightBlock({ ...BASE_OPTS, canvasSelector: DEFAULT_CANVAS_SELECTOR })
      for (const line of echoLines(block)) {
        const quoteCount = (line.match(/"/g) || []).length
        expect(quoteCount % 2, `unbalanced quotes in: ${line}`).toBe(0)
      }
    })

    it('still references the selector for diagnosis (in a comment, not the echo)', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      // Selector must still be visible somewhere for the operator to diagnose —
      // just not inside an echo body.
      expect(block).toContain('authoring-toolbar')
    })
  })

  // IMPORTANT (review fix I3): `$(... || echo "false")` only defaults on non-zero
  // exit, NOT empty stdout. playwright-cli --raw eval prints the JS value and
  // returns nothing (exit 0) when there's no output, so an empty CANVAS_READY
  // would spuriously trip the != "true" check. Guard with ${VAR:-false}.
  describe('empty-stdout guard for --raw eval captures', () => {
    it('defaults CANVAS_READY to false when stdout is empty', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toMatch(/CANVAS_READY="\$\{CANVAS_READY:-false\}"/)
    })

    it('defaults LOGIN_DETECTED to false when stdout is empty', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toMatch(/LOGIN_DETECTED="\$\{LOGIN_DETECTED:-false\}"/)
    })

    it('documents the --raw eval stdout contract', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toMatch(/--raw eval prints.*stdout|prints the JS boolean|stdout/i)
    })
  })

  // IMPORTANT (review fix I1): username fill must prefer a specific selector and
  // fall back to a generic one, so a multi-match generic selector never triggers
  // strict-mode failures or fills the wrong field.
  describe('login username fill prefers specific selector with generic fallback', () => {
    it('tries name=username/login first, falls back to type=text', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toMatch(/#loginForm input\[name=username\], #loginForm input\[name=login\]/)
      expect(block).toMatch(/\|\|.*#loginForm input\[type=text\]/)
    })
  })

  // Measured on the live Library login page (tec-l-1183620, 2026-07-31): it serves THREE
  // forms at once — `loginForm` plus the hidden `miscLoginForm` and `changePwdForm` — so
  // the UNSCOPED selectors this block used matched **3** username nodes and **5** password
  // nodes. The fill landed on a HIDDEN form and the submit did nothing: the preflight ran to
  // completion, reported `[PREFLIGHT FAIL] … the URL may be wrong, or login failed`, and left
  // the session sitting on `/auth/ui/loginPage` — indistinguishable from a bad password, which
  // is how it burns the ~5-attempt lockout budget chasing a selector bug. `ensureLanesAuthed`
  // learned this during the BCIN-8194 pilot and scoped its own three selectors to `#loginForm`;
  // the knowledge was never ported back here, and this block is the other place a login is
  // typed. Pin every fill scoped, and pin the unscoped form never being emitted.
  describe('every login fill is scoped to the VISIBLE #loginForm', () => {
    const fillLines = (block) => block.split('\n').filter((l) => /playwright-cli fill /.test(l))

    it('emits at least one fill, and every one of them is #loginForm-scoped', () => {
      const lines = fillLines(buildSessionPreflightBlock(BASE_OPTS))
      expect(lines.length).toBeGreaterThan(0)
      for (const line of lines) {
        expect(line, `unscoped fill would hit a hidden form: ${line}`).toMatch(/fill "#loginForm /)
        expect(line).not.toMatch(/fill "input\[/)
      }
    })

    it('matches the selectors ensureLanesAuthed already proved on this page', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toContain('#loginForm input[type=password]')
      expect(block).toContain('#loginForm input[type=text]')
    })
  })

  // IMPORTANT (review fix I2): the --submit fallback must actually submit. The
  // old fallback re-filled the password WITHOUT submitting, so login never
  // completed and the canvas check then failed with a misleading message.
  //
  // This test used to accept `key "Enter"`, which is what the block emitted — and `key` is
  // not a playwright-cli command at all (exit 1, "Unknown command: key"), so it was green
  // while pinning a fallback that could never submit. The command is `press`.
  describe('password submit fallback actually submits', () => {
    it('falls back to an explicit submit via the command that exists', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      const fillFallback = /playwright-cli press "Enter"/.test(block)
        || block.includes('button[type=submit]')
        || /button=Log/i.test(block)
      expect(fillFallback).toBe(true)
    })

    // Pin the command that is PASSED, not the absence of a word: the surrounding comment
    // names `key` on purpose so nobody "corrects" `press` back to it.
    it('never passes `key` to playwright-cli', () => {
      expect(buildSessionPreflightBlock(BASE_OPTS)).not.toMatch(/playwright-cli\s+key\b/)
    })

    // A bare `fill` echoes the value too, so --raw is required on BOTH branches, not just
    // the --submit one. Without it the password lands in the orchestrator's transcript.
    it('passes --raw on every password fill', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      const fills = block.split('\n').filter((l) => l.includes('fill "#loginForm input[type=password]"'))
      expect(fills.length).toBeGreaterThan(0)
      for (const line of fills) expect(line).toMatch(/--raw/)
    })
  })

  // MINOR (review fix m1): the sleeps should explain WHY they wait.
  describe('sleeps are annotated with intent', () => {
    it('annotates the editor-mount waits', () => {
      const block = buildSessionPreflightBlock(BASE_OPTS)
      expect(block).toMatch(/wait for.*(editor|dashboard).*mount|mount/i)
    })
  })
})
