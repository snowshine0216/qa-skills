import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
export function correctionConflict({ correction, baseline, selection, rawValue, effectiveValue }) {
  const reviewable = correction && selection.resolved
  const comparable = baseline.state !== 'ambiguous' || baseline.rawValue != null
  const changed = reviewable && comparable && canonicalJson(baseline.rawValue) !== canonicalJson(rawValue)
  const resolved = reviewable && baseline.state === 'ambiguous'
  const reason = changed ? 'raw-value-changed' : resolved ? 'source-resolved' : null
  return { active: reason != null, reason,
    baselineRawValue: baseline.rawValue, rawValue, effectiveValue }
}
