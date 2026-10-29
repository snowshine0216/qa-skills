const labels = Object.freeze({ 'ai-verify-pass': 'pass', 'ai-fix-confirmation': 'pass',
  'ai-verify-failed': 'failed', 'ai-verify-blocked': 'blocked' })

export const supportedVerificationOutcome = value => ['pass', 'failed', 'blocked'].includes(value)
export const verificationLabelOutcome = value => typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value] : null

// Apply only to current resolved owner facts, after proof/refinement and corrections.
export const qualifyVerificationOutcome = event => supportedVerificationOutcome(event.outcome) ? event : {
  ...event, gaps: [...event.gaps, { code: 'verification-outcome-unsupported',
    action: 'Inspect the exact current source outcome and original proof; apply a reasoned supported owner correction or recover supported source evidence.' }] }
