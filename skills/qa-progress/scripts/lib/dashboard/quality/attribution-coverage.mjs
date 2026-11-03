import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { scope } from '../../attribution/metrics/membership.mjs'
const ordered = entries => [...new Map(entries.map(entry => [canonicalJson(entry), entry])).values()]
  .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
const reference = entry => ({ ...entry.source, observedAt: entry.observedAt, inputs: entry.inputs ?? [] })
function eligibleGaps(entry, cutoff) {
  return (entry.gaps ?? []).filter(gap => gap.code !== 'ATTRIBUTION_ANSWER_UNPROVEN'
    || authoritativeInstant(gap.recordedAt) == null || authoritativeInstant(gap.recordedAt) <= cutoff)
}
function currentScope(entries, cutoff, key) {
  const timed = entries.filter(entry => authoritativeInstant(entry.observedAt) != null)
  const latest = timed.length ? Math.max(...timed.map(entry => authoritativeInstant(entry.observedAt))) : null
  const current = entries.filter(entry => authoritativeInstant(entry.observedAt) == null || authoritativeInstant(entry.observedAt) === latest)
  const sources = ordered(current.map(reference)), diagnostics = new Map()
  for (const entry of current) {
    for (const gap of eligibleGaps(entry, cutoff)) {
      const id = canonicalJson(gap), old = diagnostics.get(id)
      diagnostics.set(id, { ...gap, scope: key, sources: ordered([...(old?.sources ?? []), reference(entry)]) })
    }
  }
  const complete = key != null && current.every(entry => {
    if (authoritativeInstant(entry.observedAt) == null) return false
    if (entry.status === 'complete') return true
    // Requalify only a partial explained entirely by rejected answers proved future.
    return entry.status === 'partial' && entry.gaps?.length > 0 && eligibleGaps(entry, cutoff).length === 0
  })
  return { scope: key, status: complete ? 'complete' : 'partial', sources, gaps: ordered([...diagnostics.values()]) }
}
export function attributionCoverage(evidence, knowledgeCutoff, sourceRead) {
  const cutoff = authoritativeInstant(knowledgeCutoff)
  const eligible = evidence.filter(entry => authoritativeInstant(entry.observedAt) == null || authoritativeInstant(entry.observedAt) <= cutoff)
  const groups = Map.groupBy(eligible, entry => { const actual = scope(entry); return actual ? canonicalJson(actual) : null })
  const scopes = ordered([...groups].map(([key, entries]) => currentScope(entries, cutoff, key)))
  const readAt = authoritativeInstant(sourceRead?.readAt)
  const currentFailed = sourceRead && sourceRead.state !== 'succeeded' && (readAt == null || readAt <= cutoff)
  return { status: currentFailed ? 'partial' : !scopes.length ? 'unknown' : scopes.every(item => item.status === 'complete') ? 'complete' : 'partial',
    reason: scopes.length ? 'Current source read and D-answer coverage are separate.' : 'ATTRIBUTION_SOURCE_UNAVAILABLE',
    gaps: ordered(scopes.flatMap(item => item.gaps)), scopes }
}
