// Shared pure renderer for the HALT_UX_PREFLIGHT block (AC-12). Extracted verbatim from
// runPhase0_5.mjs so phase 0.5 and the --refine UX gate produce byte-identical shared
// lines; parameterized by phase id and an optional extra-remediation line.

// The REASON line distinguishes a genuine login wall (the probe reached a Figma page but
// showed unauthenticated markers) from a capture failure (the probe never reached a page).
export function describeHaltReason(probe, failure) {
  if (probe) {
    return 'a connected/CDP-attached Chrome reached the design but it showed unauthenticated markers (a login wall).'
  }
  if (failure) {
    return `the design was never reached — ${failure}. Neither a connected authenticated Chrome`
      + ' (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli) could be verified.'
  }
  return 'neither a connected authenticated Chrome (claude-in-chrome MCP) nor a CDP-attached'
    + ' login (playwright-cli) reached the design; a login wall was detected.'
}

export function renderUxPreflightHalt({ phaseId, figmaUrl, probe, failure, extraLines = [] }) {
  return [
    'HALT_UX_PREFLIGHT',
    `PHASE: ${phaseId}`,
    `FIGMA_URL: ${figmaUrl}`,
    `REASON: ${describeHaltReason(probe, failure)}`,
    'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
    '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
    '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ...extraLines,
  ].join('\n')
}
