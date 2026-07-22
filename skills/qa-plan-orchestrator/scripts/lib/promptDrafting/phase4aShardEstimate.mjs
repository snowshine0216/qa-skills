// Exhaustive-4a per-shard candidate-volume estimation (item 003 finding 9; RESCOPED item 005).
// Split out of phase4aShards.mjs in the batch-5 decomposition -- pure, no I/O, no dependency
// on the shard-planning or assembly modules.

// Pure: rough per-shard candidate-row count for the defensive ceiling (finding 9) — counts
// candidate-shaped lines (a `- ` bulleted row, or a `| ... |` table data row, excluding
// separator rows and the shard's own `## ` heading line) anywhere in the shard's raw section
// content. Deliberately generic (not anchored to the literal "## Scenario Mapping Table"
// heading like countLedgerRows in runPhase.mjs) because a real coverage-ledger shard is a
// CATEGORY section (RD-Q4), not that mechanical table.
export function countShardCandidateRows(sectionContent) {
  const lines = String(sectionContent || '').split('\n').map((line) => line.trim())
  return lines.filter((line) => {
    if (!line) return false
    if (line.startsWith('##')) return false
    if (/^\|[\s\-:|]+\|$/.test(line)) return false   // table separator row
    return line.startsWith('- ') || line.startsWith('|')
  }).length
}

// Defensive warning threshold (finding 9, exported constant per the fix's instruction) — an
// estimated per-shard candidate volume above this is a loud warning + telemetry note, NEVER a
// truncation ("nothing may be dropped").
export const SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD = 200

// Pure: the estimated exhaustive-4a candidate volume for ONE shard — RECALIBRATED (item 005
// fix) to the relevance-scoped contract. The item-003 formula (rowCount * SUM of ALL per-axis
// value counts) modeled a full rows x every-declared-value cross product — the exact defect
// this fix removes (it projected ~364-2,912 candidates PER SHARD on the real BCIN-8337 ledger,
// ~6,600 total, against the plan's own ~150-250-candidate total scale assumption). The rescoped
// contract expands a dimension's values ONLY on the row(s) actually relevant to it, so no shard
// can know in advance how many of ITS rows carry that duty — the estimate is therefore additive,
// not multiplicative: each row contributes its own baseline candidate (rowCount), plus this
// shard's row-count-weighted SHARE of the total per-value duty across the whole drafting floor
// (`totalRowCount`, the ledger-row-value count from ALL drafting shards combined). A shard
// holding 20% of the floor's rows is estimated to carry ~20% of the total axis-value duty — a
// conservative ceiling, not an exact count (the real count is whatever the drafting agent
// authors). Omitting `totalRowCount` estimates this shard AS IF it were the whole floor
// (rowCount + every declared axis value) — the safe upper-bound default for a lone caller.
export function estimateShardCandidateCount(sectionContent, dimensions = [], totalRowCount) {
  const rowCount = countShardCandidateRows(sectionContent)
  const axisValueTotal = (dimensions || []).reduce((sum, d) => sum + (Array.isArray(d.values) ? d.values.length : 0), 0)
  const total = Number.isFinite(totalRowCount) && totalRowCount > 0 ? totalRowCount : rowCount
  const share = total > 0 ? rowCount / total : 0
  return rowCount + Math.ceil(share * axisValueTotal)
}
