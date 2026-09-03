export function classifyEvidenceTimestamp(iso, cutoffIso) {
  return Date.parse(iso) < Date.parse(cutoffIso) ? 'pre_cutoff' : 'post_cutoff'
}
