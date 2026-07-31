import { parseAsOf } from './backtestCutoff.mjs'

const validEpoch = (value) => {
  const epoch = Date.parse(String(value || ''))
  return Number.isFinite(epoch) ? epoch : null
}

function quarantineReason(row, cutoffMs) {
  const observedMs = validEpoch(row?.observed_at)
  if (observedMs === null) return 'invalid_or_missing_observed_at'
  if (!row?.provenance || typeof row.provenance !== 'object' || !String(row.provenance.source || '').trim()) {
    return 'invalid_or_missing_provenance'
  }
  if (observedMs > cutoffMs) return 'observed_after_cutoff'
  const sourceKeyCreated = row.provenance.source_key_created
  if (sourceKeyCreated && validEpoch(sourceKeyCreated) === null) return 'invalid_source_key_created_at'
  if (sourceKeyCreated && validEpoch(sourceKeyCreated) > cutoffMs) return 'source_key_created_after_cutoff'
  return null
}

export function partitionBacktestEvidence(rows = [], { asOf } = {}) {
  const cutoff = parseAsOf(asOf)
  if (!cutoff.ok) {
    throw new Error(cutoff.reason || 'backtest evidence cutoff requires --as-of')
  }
  const classified = rows.map((row) => {
    const quarantine_reason = quarantineReason(row, cutoff.epochMs)
    if (!quarantine_reason) return { ...row }
    const { content: _withheld, ...metadata } = row
    return { ...metadata, quarantine_reason }
  })
  return {
    retained: classified.filter((row) => !row.quarantine_reason),
    quarantined: classified.filter((row) => Boolean(row.quarantine_reason)),
  }
}
