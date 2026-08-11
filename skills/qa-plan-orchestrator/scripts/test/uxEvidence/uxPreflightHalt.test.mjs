import { describe, it, expect } from 'vitest'
import { renderUxPreflightHalt, describeHaltReason } from '../../lib/uxEvidence/uxPreflightHalt.mjs'

// ADR 0026 re-worded REASON/NEXT_ACTION for the agent-driven tiers. The block SHAPE is
// still pinned byte-exactly (phase 0.5 and refine must not drift apart), and the halt
// marker + the --allow-provisional-ux escape are unchanged.

describe('renderUxPreflightHalt (AC-12)', () => {
  const figmaUrl = 'https://www.figma.com/design/x/Y'

  it('phase0_5 output is byte-exact for a probe that never reached the design', () => {
    const out = renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe: null, failure: 'browser: window never opened' })
    expect(out).toBe([
      'HALT_UX_PREFLIGHT',
      'PHASE: phase0_5',
      `FIGMA_URL: ${figmaUrl}`,
      'REASON: the design was never reached — browser: window never opened. Neither the Codex in-app browser, the operator\'s'
        + ' logged-in Chrome (claude-in-chrome MCP), nor a manual-login browser produced a readable page.',
      'NEXT_ACTION: get an authenticated Figma session, then re-run with --resume. Either',
      '  (a) use Codex\'s integrated in-app browser if it already has your Figma authorization; or',
      '  (b) sign into Figma in your everyday Chrome and leave the claude-in-chrome extension',
      '      connected — the probe will reuse that session; or',
      '  (c) log in inside the browser window the probe opened for you (it keeps a persistent',
      '      profile, so the login survives the re-run).',
      '  See skills/qa-plan-orchestrator/references/ux-evidence-preflight.md.',
      '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ].join('\n'))
  })

  it('refine adds PHASE: refine and appends the extra remediation line(s)', () => {
    const out = renderUxPreflightHalt({
      phaseId: 'refine', figmaUrl, probe: null, failure: 'mcp: no browser connected',
      extraLines: ['EXPECTED_CAPTURE: land a context/ file matching /figma/i'],
    })
    expect(out).toContain('PHASE: refine')
    expect(out.endsWith('EXPECTED_CAPTURE: land a context/ file matching /figma/i')).toBe(true)
  })

  it('both phases share byte-identical REASON/NEXT_ACTION lines (no drift)', () => {
    const args = { figmaUrl, probe: null, failure: 'mcp: no browser connected' }
    const shared = (phaseId) => renderUxPreflightHalt({ ...args, phaseId }).split('\n').filter((l) => !l.startsWith('PHASE: '))
    expect(shared('phase0_5')).toEqual(shared('refine'))
  })

  it('describeHaltReason distinguishes login-wall, never-reached, and neither', () => {
    // A reached-but-walled page and a never-reached probe have different remediations —
    // the retired edge collapsed them and sent operators the wrong way forever.
    expect(describeHaltReason({ pathname: '/email_only' }, null)).toMatch(/login wall/)
    expect(describeHaltReason(null, 'browser: playwright-cli not found')).toMatch(/never reached — browser: playwright-cli not found/)
    expect(describeHaltReason(null, null)).toMatch(/not yet authenticated/)
  })

  it('remediation names all tiers and never asks the operator to relaunch a debug-port Chrome', () => {
    const out = renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe: { pathname: '/email_only' }, failure: null })
    expect(out).toMatch(/integrated in-app browser/)
    expect(out).toMatch(/claude-in-chrome/)
    expect(out).toMatch(/log in inside the browser window/)
    expect(out).toContain('--resume')
    expect(out).toContain('--allow-provisional-ux')
    // ADR 0026 §1: the retired prerequisite ("quit Chrome, relaunch with a debug port")
    // must never reappear in operator-facing remediation.
    expect(out).not.toMatch(/9222|remote-debugging/)
  })
})
