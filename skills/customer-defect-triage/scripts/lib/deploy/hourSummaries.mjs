import { operationalRowsOf } from '../source/sourceMembership.mjs'

export function rankingSummary(projection) {
  const ranked = projection.rows.filter((row) => row.ranking)
  return {
    runId: projection.runId,
    ranker: 'meeting-note-ownership',
    ranked: ranked.length,
    roster: projection.roster.map((row) => row.displayName),
    tops: ranked.map((row) => ({
      issueKey: row.issueKey,
      qe: row.proposedQePOC?.displayName ?? null,
      score: row.proposalConfidence,
      reason: row.abstentionReason ?? row.fallbackReason ?? null,
      assignee: row.currentAssignee?.displayName ?? null,
      inTriage: row.inTriage === true,
    })),
  }
}

const countBy = (rows, keyOf) => {
  const counts = (rows ?? []).reduce((acc, row) => {
    const key = keyOf(row)
    return { ...acc, [key]: (acc[key] ?? 0) + 1 }
  }, {})
  return Object.fromEntries(
    Object.entries(counts).toSorted(([left], [right]) => left.localeCompare(right)),
  )
}

export function rebuildSummary({ runId, now, ingested, projection }) {
  const rows = operationalRowsOf(ingested)
  return {
    runId,
    now,
    fetched: rows.length,
    liveOpen: rows.filter((row) => row.stale14d !== true || row.membership?.escalated === true).length,
    stale14d: rows.filter((row) => row.stale14d === true).length,
    noProgress14Days: rows.filter((row) => row.noProgress14Days === true).length,
    eligible: rows.filter((row) => row.eligible === true).length,
    escalated: rows.filter((row) => row.membership?.escalated === true).length,
    alreadyProcessed: rows.filter((row) => row.alreadyProcessed === true).length,
    inTriage: rows.filter((row) => row.membership?.inTriage === true).length,
    needsAttention: projection.rows.filter((row) => row.needsAttention === true).map((row) => row.issueKey),
    dispositions: countBy(rows, (row) => row.decision?.disposition ?? 'unknown'),
  }
}
