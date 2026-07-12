import { describe, it, expect } from 'vitest'
import { renderUxPreflightHalt, describeHaltReason } from '../lib/uxPreflightHalt.mjs'

describe('renderUxPreflightHalt (AC-12)', () => {
  const figmaUrl = 'https://www.figma.com/design/x/Y'

  it('phase0_5 output is byte-identical to the pre-extraction haltBlock for a capture failure', () => {
    const out = renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe: null, failure: 'cdp-unreachable: test' })
    expect(out).toBe([
      'HALT_UX_PREFLIGHT',
      'PHASE: phase0_5',
      `FIGMA_URL: ${figmaUrl}`,
      'REASON: the design was never reached — cdp-unreachable: test. Neither a connected authenticated Chrome'
        + ' (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli) could be verified.',
      'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
      '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
      '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ].join('\n'))
  })

  it('refine adds PHASE: refine and appends the extra remediation line(s)', () => {
    const out = renderUxPreflightHalt({
      phaseId: 'refine', figmaUrl, probe: null, failure: 'cdp-unreachable: test',
      extraLines: ['EXPECTED_CAPTURE: land a context/ file matching /figma/i'],
    })
    expect(out).toContain('PHASE: refine')
    expect(out.endsWith('EXPECTED_CAPTURE: land a context/ file matching /figma/i')).toBe(true)
  })

  it('describeHaltReason distinguishes login-wall, capture-failure, and neither', () => {
    expect(describeHaltReason({ pathname: '/login' }, null)).toMatch(/login wall/)
    expect(describeHaltReason(null, 'cdp-unreachable: x')).toMatch(/never reached — cdp-unreachable/)
    expect(describeHaltReason(null, null)).toMatch(/a login wall was detected/)
  })
})
