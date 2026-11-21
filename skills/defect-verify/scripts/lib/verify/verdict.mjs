// Pure: turn a confirmed verdict into the Jira CLI steps that record it.

export const VERDICT_LABELS = Object.freeze({
  pass: 'ai-verify-pass',
  failed: 'ai-verify-failed',
  blocked: 'ai-verify-blocked',
})

const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/

const assertInputs = (key, verdict) => {
  if (!ISSUE_KEY.test(key)) throw new Error(`invalid issue key: ${key}`)
  if (!Object.hasOwn(VERDICT_LABELS, verdict)) {
    throw new Error(`invalid verdict: ${verdict} (use pass, failed or blocked)`)
  }
}

// Only a pass closes the ticket. A failed or blocked verdict leaves it in
// Ready For Validation with its label.
export const buildApplyPlan = ({ key, verdict, closeTransition }) => {
  assertInputs(key, verdict)
  const label = {
    kind: 'label',
    args: ['issue', 'edit', key, '--label', VERDICT_LABELS[verdict], '--no-input'],
  }
  if (verdict !== 'pass') return [label]
  return [label, { kind: 'close', args: ['issue', 'move', key, closeTransition] }]
}
