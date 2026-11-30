// The Jira verify labels and the value each reads as (SPEC-verify-labels). Pure data.
// Kinds run most cautious first. Legacy names follow the real one: ai-fix-confirmation reads as
// pass, ai-verify-block as blocked. not-testable (SPEC defect-verify-verdicts V1.4) is terminal: it leads.
export const VERIFY_KINDS = Object.freeze([
  Object.freeze({ label: 'not-testable', names: Object.freeze(['ai-verify-not-testable']) }),
  Object.freeze({ label: 'fail', names: Object.freeze(['ai-verify-failed']) }),
  Object.freeze({ label: 'block', names: Object.freeze(['ai-verify-blocked', 'ai-verify-block']) }),
  Object.freeze({ label: 'pass', names: Object.freeze(['ai-verify-pass', 'ai-fix-confirmation']) }),
])

export const VERIFY_LABEL_NAMES = Object.freeze(VERIFY_KINDS.flatMap((k) => k.names))
