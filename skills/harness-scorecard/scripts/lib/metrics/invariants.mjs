// Runtime invariants (SPEC-ledger-core success criterion 5). Pure. A violation turns every
// affected result into state 'error' with reason INVARIANT:<name>; numbers are never shown silently.
import { CATALOG } from './catalog.mjs'
import { latestReceipts } from './sources.mjs'

const MERGED_OUTCOMES = ['green', 'refailed', 'pending-window']
const POST_MERGE_STEPS = ['merged']

const rateConsistency = ({ results }) =>
  results
    .filter((r) => r.kind === 'rate' && (r.state === 'ok' || r.state === 'partial'))
    .filter((r) => r.k > r.n || r.n + r.pending !== r.unitCount)
    .map((r) => ({ name: 'rate-consistency', metricIds: [r.metricId], detail: { k: r.k, n: r.n, pending: r.pending, units: r.unitCount } }))

const fixFunnelConsistency = ({ rows }) => {
  const bad = rows.filter((r) => r.lane === 'fix' && MERGED_OUTCOMES.includes(r.facts.outcome) && !POST_MERGE_STEPS.includes(r.facts.step))
  if (bad.length === 0) return []
  const metricIds = CATALOG.filter((e) => e.id.startsWith('fix.') || e.id.startsWith('fixdirect.')).map((e) => e.id)
  return [{ name: 'fix-funnel-consistency', metricIds, rowIds: bad.map((r) => r.id) }]
}

const receiptCountParity = ({ receipts }) =>
  latestReceipts(receipts)
    .filter((r) => r.status === 'ok' && Number.isInteger(r.itemsExpected) && r.itemsRead !== r.itemsExpected)
    .map((r) => ({
      name: 'receipt-count-parity',
      metricIds: CATALOG.filter((e) => e.requiredSources.includes(r.sourceId) || e.optionalSources.includes(r.sourceId)).map((e) => e.id),
      detail: { sourceId: r.sourceId, itemsRead: r.itemsRead, itemsExpected: r.itemsExpected },
    }))

export const checkInvariants = (input) => [...rateConsistency(input), ...fixFunnelConsistency(input), ...receiptCountParity(input)]

export const applyInvariants = (results, violations) =>
  results.map((result) => {
    const hit = violations.find((v) => v.metricIds.includes(result.metricId))
    return hit ? { ...result, state: 'error', reason: `INVARIANT:${hit.name}`, value: null, ci: null } : result
  })
