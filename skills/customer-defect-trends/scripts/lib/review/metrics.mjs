const copyShare = (share) => {
  if (!share || typeof share !== 'object') return { count: null, denominator: null }
  return { count: share.count, denominator: share.denominator }
}

export function reportQueue({
  selected = [],
  pending = [],
  automationCoverage,
  sourceUnknownShare,
  conflictShare,
  samplingDesign,
} = {}) {
  const denominator = selected.length + pending.length
  const probabilityAudit = samplingDesign?.method === 'probability-audit'
  return {
    selected: { count: selected.length, denominator },
    pending: { count: pending.length, denominator },
    automationCoverage: copyShare(automationCoverage),
    sourceUnknownShare: copyShare(sourceUnknownShare),
    conflictShare: copyShare(conflictShare),
    populationAccuracy: probabilityAudit ? { estimable: true, n: selected.length } : null,
  }
}
