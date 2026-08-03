const strings = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : []

const escapeRegex = value => String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasSourceSpecificDetail = (text, sourceFeature) => {
  const value = String(text ?? '')
  const sourcePattern = sourceFeature ? new RegExp(`\\b${escapeRegex(sourceFeature)}\\b`, 'i') : null
  return Boolean(
    sourcePattern?.test(value)
    || /\b[A-Z]{2,10}-\d+\b/.test(value)
    || /\b(?:object|project|artifact)\s+id\s+[A-F0-9]{8,}\b/i.test(value)
    || /\[data-[^\]]+\]|#[a-z][\w-]+/i.test(value)
    || /\btec-[a-z0-9-]+\b|https?:\/\/|\b(?:\d{1,3}\.){3}\d{1,3}\b/i.test(value)
    || /\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/i.test(value)
  )
}

export function assessGeneralizability(row, { sourceFeature } = {}) {
  const reasons = []
  if (row?.reviewer_disposition !== 'approved') reasons.push('reviewer_disposition must be approved')
  if (row?.feature_specificity !== 'potentially_generalizable') reasons.push('feature_specificity must be potentially_generalizable')
  if (String(row?.behavior_risk ?? '').trim().length < 24) reasons.push('behavior_risk must describe a reusable behavior and risk')
  if (hasSourceSpecificDetail(row?.behavior_risk, sourceFeature)) {
    reasons.push('behavior_risk contains source-specific identifiers or environment details')
  }
  if (strings(row?.evidence).length === 0) reasons.push('evidence is required')
  if (strings(row?.applies_when).length === 0) reasons.push('applies_when is required')
  if (!Array.isArray(row?.substitution_slots) || row.substitution_slots.length === 0) {
    reasons.push('substitution_slots are required')
  } else if (row.substitution_slots.some(slot => (
    !/^[a-z][a-z0-9_]*$/.test(String(slot?.name ?? ''))
    || String(slot?.description ?? '').trim().length < 8
  ))) {
    reasons.push('substitution_slots must have stable names and descriptions')
  }
  return { eligible: reasons.length === 0, reasons }
}
