import { planBackfill } from '../attribution/plan.mjs'
import { acceptRecord } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { assertBackfillRequest } from './requests.mjs'

const count = (outcomes, outcome) => outcomes.filter(item => item.outcome === outcome).length

async function indexAccepted(store, plans, outcomes, envelope) {
  const kept = plans.filter((_, index) => outcomes[index].outcome !== 'conflict')
  for (const name of [...new Set(kept.map(plan => plan.index))]) {
    await addToIndex(store, name, kept.filter(plan => plan.index === name).map(plan => plan.id), envelope)
  }
}

// Provenance-preserving import: every record is validated before any write;
// identical reimport is a no-op and changed bytes queue a conflict.
export async function backfill(input, { store }) {
  assertBackfillRequest(input)
  const plans = planBackfill(input.records)
  const envelope = { actor: input.actor, recordedAt: input.now }
  let outcomes = []
  for (const plan of plans) outcomes = [...outcomes, await acceptRecord(store, plan, envelope)]
  await indexAccepted(store, plans, outcomes, envelope)
  return { apiVersion: 'qa-progress/v1', operation: 'backfill', exitCode: 0, recordedAt: input.now,
    accepted: count(outcomes, 'accepted'), replayed: count(outcomes, 'replayed'),
    conflicts: outcomes.filter(item => item.outcome === 'conflict').map(item => ({ key: item.sourceKey, code: item.code })),
    inferred: 'none' }
}
