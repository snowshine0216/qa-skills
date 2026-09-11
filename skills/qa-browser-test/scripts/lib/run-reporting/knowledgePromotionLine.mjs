// skills/qa-browser-test/scripts/lib/run-reporting/knowledgePromotionLine.mjs
// Prompt lines for knowledge promotions. Cumulative, latest-sync, already-promoted,
// and this-call skips are labeled separately so a latest-sync of 1 cannot be read
// as the run-wide total.

function formatSkipReasons(summary) {
  const reasonCounts = Object.entries(summary.skipped_by_reason ?? {})
    .map(([reason, findingIds]) => [reason, Array.isArray(findingIds) ? findingIds.length : 0])
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([reason, count]) => `${reason}: ${count}`)
  return reasonCounts.length > 0 ? ` (${reasonCounts.join('; ')})` : ''
}

function latestSyncCount(summary) {
  if (Number.isInteger(summary.latest_sync_promoted_count)) return summary.latest_sync_promoted_count
  if (Number.isInteger(summary.promoted_count)) return summary.promoted_count
  return null
}

function alreadyPromotedCount(summary) {
  if (Number.isInteger(summary.already_promoted_count)) return summary.already_promoted_count
  return Array.isArray(summary.already_promoted) ? summary.already_promoted.length : 0
}

export function formatKnowledgePromotionLine(summary) {
  if (!summary) return ''
  const lines = []
  if (Number.isInteger(summary.cumulative_promoted_count)) {
    lines.push(`- Knowledge promotions (cumulative, distinct finding_ids): ${summary.cumulative_promoted_count}`)
  }
  const latest = latestSyncCount(summary)
  if (latest !== null) {
    lines.push(`- Knowledge promotions this latest sync (not the run total): ${latest}`)
  }
  const already = alreadyPromotedCount(summary)
  if (already > 0) {
    lines.push(`- Knowledge already promoted (not a novelty skip): ${already}`)
  }
  if (summary.skipped_count > 0) {
    lines.push(`- Knowledge save skipped ${summary.skipped_count} findings${formatSkipReasons(summary)}.`)
  }
  return lines.length > 0 ? `${lines.join('\n')}\n` : ''
}
