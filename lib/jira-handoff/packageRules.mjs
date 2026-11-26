// Pure rules for what a Jira package may hold. Session bookkeeping (receipts/, trace.jsonl) is left out so a stamp
// never changes a package's fingerprint; dotfiles, .env files, node_modules and raw network captures never leave
// the machine. secretFindings is a refusal check on what remains, not a scrubber.
import { credentialPathsInJson } from '../credentialExposure.mjs'

const BOOKKEEPING = ['jira', 'receipts', 'trace.jsonl']
export const PLAN_EXCLUDES = Object.freeze({ top: BOOKKEEPING, anywhere: [] })
export const RUN_EXCLUDES = Object.freeze({ top: BOOKKEEPING, anywhere: ['node_modules', 'capture'] })

const isHidden = (part) => part.startsWith('.') || part.endsWith('.env')

/** Whether a folder-relative POSIX path goes in the package. */
export const isPackaged = (rel, { top = [], anywhere = [] } = {}) => {
  const parts = rel.split('/')
  if (top.includes(parts[0])) return false
  return !parts.some((part) => isHidden(part) || anywhere.includes(part))
}

const TEXT = /\.(md|txt|log|json|jsonl|html?|ya?ml|csv|xml|js|mjs|sh|har)$/i
const PATTERNS = [
  // A header name followed by a value (JSON, curl -H or HTTP form); prose that only names the header is fine.
  { re: /x-mstr-authtoken["']?\s*[:=]\s*["']?[A-Za-z0-9]{8,}/i, label: 'x-mstr-authtoken' },
  { re: /["']?\bauthorization["']?\s*[:=]\s*["']?(basic|bearer)\s/i, label: 'authorization header' },
  { re: /\bbearer\s+[A-Za-z0-9._~+/-]{20,}/i, label: 'bearer token' },
  { re: /["']?\b(set-)?cookie["']?\s*[:=]\s*["']?[^\s"']*=/i, label: 'cookie header' },
  { re: /JIRA_API_TOKEN\s*=\s*\S/, label: 'JIRA_API_TOKEN value' },
]

const jsonCredential = (rel, text) => {
  if (/\.json$/i.test(rel)) return credentialPathsInJson(text).filter((p) => p !== 'unreadable-json').length > 0
  if (!/\.jsonl$/i.test(rel)) return false
  return text.split('\n').some((line) => line.trim() && credentialPathsInJson(line).some((p) => p !== 'unreadable-json'))
}

/** Labels of the secrets a text file appears to hold; empty for clean or non-text files. */
export const secretFindings = (rel, text) => {
  if (!TEXT.test(rel)) return []
  const labels = PATTERNS.filter(({ re }) => re.test(text)).map(({ label }) => label)
  return jsonCredential(rel, text) ? [...labels, 'credential key'] : labels
}
