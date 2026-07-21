// Shared pure renderer for the HALT_UX_PREFLIGHT block (AC-12). Extracted verbatim from
// runPhase0_5.mjs so phase 0.5 and the --refine UX gate produce byte-identical shared
// lines; parameterized by phase id and an optional extra-remediation line.
//
// ADR 0026 re-worded the reason/remediation for the agent-driven tiers (reuse the
// operator's Chrome via the claude-in-chrome MCP, else a headed manual-login browser).
// The block's shape, the marker token, and exit 3 are unchanged.

// The REASON line distinguishes a genuine login wall (the probe reached a Figma page but
// showed unauthenticated markers) from a probe that never reached a page at all — the two
// have completely different remediations, so collapsing them sends operators the wrong way.
export function describeHaltReason(probe, failure) {
  if (probe) {
    return 'the design was reached but showed unauthenticated markers (a login wall) — nobody is logged in yet.'
  }
  if (failure) {
    return `the design was never reached — ${failure}. Neither the operator's logged-in Chrome`
      + ' (claude-in-chrome MCP) nor a manual-login browser produced a readable page.'
  }
  return "no logged-in Chrome was reachable via the claude-in-chrome MCP, and the browser"
    + ' opened for manual login is not yet authenticated.'
}

export function renderUxPreflightHalt({ phaseId, figmaUrl, probe, failure, extraLines = [] }) {
  return [
    'HALT_UX_PREFLIGHT',
    `PHASE: ${phaseId}`,
    `FIGMA_URL: ${figmaUrl}`,
    `REASON: ${describeHaltReason(probe, failure)}`,
    'NEXT_ACTION: get an authenticated Figma session, then re-run with --resume. Either',
    '  (a) sign into Figma in your everyday Chrome and leave the claude-in-chrome extension',
    '      connected — the probe will reuse that session; or',
    '  (b) log in inside the browser window the probe opened for you (it keeps a persistent',
    '      profile, so the login survives the re-run).',
    '  See skills/qa-plan-orchestrator/references/ux-evidence-preflight.md.',
    '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ...extraLines,
  ].join('\n')
}
