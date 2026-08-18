// Pure: sidecar emission grounds that are independent of the generator stamp.
export function isParityCapabilityRun(spine) {
  return String(spine?.feature_type ?? '').trim() === 'parity-port'
    && String(spine?.capability_applicability ?? '').trim() === 'required'
}

const IMPLEMENTATION_CHANGE_PATTERNS = [
  /github\.com\/[^\s)]+\/pull\/\d+/i,
  /\bpull requests?\b/i,
  /\bPR[\s#-]?\d+\b/,
  /\/commit\/[0-9a-f]{7,40}\b/i,
]
export function jiraNamesImplementationChanges(jiraText) {
  return IMPLEMENTATION_CHANGE_PATTERNS.some((re) => re.test(String(jiraText ?? '')))
}
