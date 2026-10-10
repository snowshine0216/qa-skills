import { sha256 } from '../sha256.mjs'
import { canonicalJson } from '../canonical-json.mjs'
import { reduceOutboxState } from '../notification/outbox.mjs'

// Persistent sequence distinguishes a later recurrence from a delivery retry.
export function sequenceNotices(outbox, deltas) {
  const initial = { sequences: { ...outbox?.sequences }, deltas: [] }
  return deltas.reduce((state, delta) => {
    const sequence = (state.sequences[delta.issueKey] ?? 0) + 1
    return {
      sequences: { ...state.sequences, [delta.issueKey]: sequence },
      deltas: [...state.deltas, { ...delta,
        actionId: sha256(canonicalJson({ actionId: delta.actionId, sequence })),
      }],
    }
  }, initial)
}

export function applyNoticeReceipts(outbox, receipts, now) {
  return { ...reduceOutboxState({ outbox, deltas: receipts, now }), sequences: outbox.sequences }
}

export function attentionQueue(outbox, deltas, projection, now) {
  const active = new Set((projection.rows ?? []).filter((row) => row.needsAttention === true)
    .map((row) => row.issueKey))
  const changed = new Set(deltas.map((delta) => delta.issueKey))
  const retained = { ...outbox, items: (outbox?.items ?? []).filter((item) =>
    item.status === 'delivered' || active.has(item.issueKey) && !changed.has(item.issueKey)) }
  const sequenced = sequenceNotices(outbox, deltas)
  const reduced = reduceOutboxState({ outbox: retained, deltas: sequenced.deltas, now })
  return { ...reduced, sequences: sequenced.sequences,
    items: reduced.items.filter((item) => item.kind === 'attention-entry') }
}
