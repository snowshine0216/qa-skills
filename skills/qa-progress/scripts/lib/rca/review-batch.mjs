import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'

// Combined independent review batch (spec R13, AC33/AC34). Each item keeps its
// own digest and decision; rejecting RCA never rewrites an accepted FC verdict.
const ACTIONS = ['accept', 'correct', 'reject', 'defer']
const KINDS = ['verification', 'rca', 'lesson', 'plan']
const INDEX = 'review-batches'

function assertItem(item) {
  if (!KINDS.includes(item?.kind) || typeof item.entityId !== 'string' || typeof item.revisionId !== 'string' ||
    typeof item.digest !== 'string') throw new Error('INVALID_REQUEST')
  return item
}

async function saveBatch(store, batch, envelope) {
  const id = `qp-review-batch-${batch.batchId.slice(0, 24)}`
  const record = { id, kind: 'qa-progress-review-batch', sourceKey: `review-batch:${batch.batchId}:${batch.revision}`,
    payload: { schema: 'qa-progress/v1', type: 'review-batch', ...batch } }
  const saved = await appendAccepted(store, record, envelope)
  await verifiedReadback(store, saved)
  await addToIndex(store, INDEX, [id], envelope)
  return batch
}

async function loadBatch(store, batchId) {
  return (await readIndexed(store, INDEX)).map(item => item.snapshot).filter(item => item.batchId === batchId).at(-1) ?? null
}

export async function reviewBatch(input, { store }) {
  if (!input?.now || !input.actor) throw new Error('INVALID_REQUEST')
  const envelope = { actor: input.actor, recordedAt: input.now }
  if (Array.isArray(input.items) && !input.batchId) {
    const items = input.items.map(assertItem).map(item => ({ ...item, decision: 'pending' }))
    const batchId = digestValue(items.map(item => [item.kind, item.entityId, item.revisionId, item.digest]))
    const batch = { batchId, revision: 'open', items, openedAt: input.now }
    await saveBatch(store, batch, envelope)
    return { apiVersion: 'qa-progress/v1', operation: 'review-batch', exitCode: 0, batch }
  }
  if (!input.batchId || !Array.isArray(input.decisions)) throw new Error('INVALID_REQUEST')
  const current = await loadBatch(store, input.batchId)
  if (!current) throw new Error('INVALID_REQUEST')
  const byId = new Map(input.decisions.map(decision => {
    if (!ACTIONS.includes(decision.action) || typeof decision.entityId !== 'string') throw new Error('INVALID_REQUEST')
    return [decision.entityId, decision]
  }))
  const items = current.items.map(item => {
    const decision = byId.get(item.entityId)
    if (!decision) return item
    return { ...item, decision: decision.action, reason: decision.reason ?? null, decidedAt: input.now,
      // Accepting a failed verification retains the failed verdict.
      verdict: item.verdict ?? null }
  })
  const batch = { ...current, revision: `decided-${Date.parse(input.now)}`, items, decidedAt: input.now }
  await saveBatch(store, batch, envelope)
  return { apiVersion: 'qa-progress/v1', operation: 'review-batch', exitCode: 0, batchId: batch.batchId, items }
}
