export function recordSiblingCitationWarning(spine) {
  const source_accounting = (spine.source_accounting || []).map((entry) => (
    entry.source === 'sibling_plans'
      ? { ...entry, reason: 'resolver did not cite after 1 feedback round' }
      : entry
  ))
  return { ...spine, source_accounting }
}

export function repairSiblingAccounting(spine, consumedArtifactIds) {
  if ((consumedArtifactIds ?? []).length === 0) return spine
  const rows = spine.source_accounting || []
  const stale = rows.find((entry) => entry?.source === 'sibling_plans' && entry.outcome === 'empty')
  if (!stale) return spine
  console.warn(
    `[phase2.5] source_accounting.sibling_plans read "empty" while the spine cites ${consumedArtifactIds.length} `
    + 'selected sibling artifact(s); correcting the row to "used" — the citations are the evidence.'
  )
  return {
    ...spine,
    source_accounting: rows.map((entry) => (entry === stale
      ? { ...entry, outcome: 'used', reason: `cited ${consumedArtifactIds.length} selected sibling artifact(s)` }
      : entry)),
  }
}
