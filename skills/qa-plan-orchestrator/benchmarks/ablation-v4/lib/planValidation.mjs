import { REQUIRED_SOURCE_FAMILIES } from './contracts.mjs'

export function riskIdsFromAnalysis(text) {
  return [...new Set(String(text ?? '').match(/\bRISK-\d{3}\b/g) ?? [])].sort()
}

export function validateGeneratedPlan(text, { requiredRiskIds = [], requireRiskIds = false } = {}) {
  const content = String(text ?? '')
  const blockingGaps = []
  if (!/^Feature QA Plan \(BCIN-8194\)/m.test(content)) blockingGaps.push('missing BCIN-8194 plan title')
  if (!/^## Pre-Requisites\s*$/m.test(content)) blockingGaps.push('missing ## Pre-Requisites')
  if (!/^\s{2,}\* .*<P[0-3]>/m.test(content) && !/^\s{2,}\* <P[0-3]>/m.test(content)) {
    blockingGaps.push('no prioritized scenarios')
  }
  const lower = content.toLowerCase()
  for (const family of REQUIRED_SOURCE_FAMILIES) {
    if (!lower.includes(family)) blockingGaps.push(`missing source traceability: ${family}`)
  }
  if (/<(?:FEATURE_ID|Object-Type-[AB]|fixture name|minimal shape description|purpose tag|user fixture|profile description)>/i.test(content)) {
    blockingGaps.push('unresolved template placeholder')
  }
  if (requiredRiskIds.length === 0) {
    if (requireRiskIds) blockingGaps.push('analysis emitted no stable RISK-### ids')
    return { blocking_gaps: blockingGaps, deterministic_quality: blockingGaps.length === 0 ? 1 : 0 }
  }
  const retained = requiredRiskIds.filter((id) => content.includes(id))
  const missing = requiredRiskIds.filter((id) => !retained.includes(id))
  if (missing.length > 0) blockingGaps.push(`missing analysis risks: ${missing.join(', ')}`)
  return {
    blocking_gaps: blockingGaps,
    retained_risk_ids: retained,
    analysis_risk_recall: requiredRiskIds.length === 0 ? 1 : retained.length / requiredRiskIds.length,
    deterministic_quality: blockingGaps.length === 0 ? 1 : 0,
  }
}
