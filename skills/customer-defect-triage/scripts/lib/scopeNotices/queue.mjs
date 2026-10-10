import { reduceOutboxState } from '../notification/outbox.mjs'
import { isOthersRow } from '../biIntake/others.mjs'
import { sequenceNotices } from '../attentionDurability/queue.mjs'
import { rowHumanLookedIn } from '../view/attention.mjs'

export function scopeQueue(outbox, deltas, next, now) {
  const keys = new Set((next.rows ?? []).filter(isOthersRow).map((row) => row.issueKey))
  const blocked = new Set((next.rows ?? []).filter(rowHumanLookedIn).map((row) => row.issueKey))
  const changedKeys = new Set(deltas.map((delta) => delta.issueKey))
  const retained = { ...outbox, items: (outbox?.items ?? []).filter((item) =>
    item.status === 'delivered' || !changedKeys.has(item.issueKey)) }
  const sequenced = sequenceNotices(outbox, deltas)
  const state = reduceOutboxState({ outbox: retained, deltas: sequenced.deltas, now })
  return { ...state, sequences: sequenced.sequences,
    items: state.items.filter((item) => item.kind === 'scope-notice'
      || item.kind === 'attention-entry').filter((item) => item.status === 'delivered'
      || (keys.has(item.issueKey) && !blocked.has(item.issueKey)))
      .map((item) => ({ ...item, kind: 'scope-notice',
        notice: sequenced.deltas.find((delta) => item.actionIds.includes(delta.actionId))?.notice ?? item.notice,
      })),
  }
}
