import { redactText } from '../../../../customer-defect-triage/scripts/lib/redact-sensitive.mjs'

// Secret shapes the customer-defect scan misses (review N1). Checked over the raw text of both files, so
// meta.json values are covered too.
const PASSWORD_KEY = 'password|passwd|pwd'
const SECRET_SHAPES = [
  /(?:^|[^A-Za-z0-9])(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|xox[abprs]-)[A-Za-z0-9_-]{12,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/,
  /[a-z][a-z0-9+.-]*:\/\/[^/\s?#@:]+:[^/\s?#@]+@/i,
  new RegExp(`(?:${PASSWORD_KEY})["']?\\s*[:=]\\s*\\S+`, 'i'),
  new RegExp(`--[\\w.-]*(?:${PASSWORD_KEY})\\s+\\S+`, 'i'),
]


export function hasSourceSecrets(text) {
  return redactText(text).findings.length > 0 || SECRET_SHAPES.some(shape => shape.test(text))
}
