// Pure: classify each output-folder file row into a pipeline stage using a
// target's ordered ruleset (first match wins), with an optional ground-truth
// override map layered on top. An unmatched file degrades to the
// 'unclassified' sentinel; a broken matching rule fails loudly because a
// plausible fallback classification would hide a target-definition defect.

// Frozen: classifyFile is public and callers may hold onto or (mis)mutate a
// returned classification directly, not only through classifyAll (which
// already spreads into a fresh object per row). Freezing the shared sentinel
// means an in-place mutation attempt fails loudly instead of silently
// corrupting every subsequent unmatched file in the process.
const UNCLASSIFIED = Object.freeze({
  stageId: 'unclassified',
  typeLabel: "Unclassified — needs a new rule in this target's config",
  agentHint: '',
  promptRef: '',
})

export function classifyFile(relPath, target) {
  const rules = target && Array.isArray(target.rules) ? target.rules : []
  for (const [pattern, resolve] of rules) {
    const match = relPath.match(pattern)
    if (match) return resolve(match)
  }
  return UNCLASSIFIED
}

export function classifyAll(fileRows, target, groundTruthMap) {
  const overrides = groundTruthMap instanceof Map ? groundTruthMap : new Map()
  return fileRows.map((row) => {
    const classification = classifyFile(row.relPath, target)
    const override = overrides.get(row.relPath)
    if (!override) {
      return { ...row, ...classification }
    }
    return {
      ...row,
      ...classification,
      stageId: override.stageId,
      groundTruthNote: override.note,
    }
  })
}
