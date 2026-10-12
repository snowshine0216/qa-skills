import { join } from 'node:path'
import { deliverOutboxItem } from '../delivery/deliver.mjs'
import { readNoticeQueue, persistNoticeQueue } from '../attentionDurability/store.mjs'
import { applyNoticeReceipts } from '../attentionDurability/queue.mjs'
import { scopeDeltas } from './delta.mjs'
import { scopeCard } from './card.mjs'
import { scopeQueue } from './queue.mjs'

export async function prepareScopeHour({ hoursRoot, previousProjection, nextProjection, now, noticeIO }) {
  if (previousProjection == null) return { receipts: [], skipped: 'no_previous_projection' }
  const path = join(hoursRoot, 'scope-notices.json')
  const queue = await readNoticeQueue(path)
  const deltas = scopeDeltas(previousProjection, nextProjection, now, queue)
  const outbox = scopeQueue(queue, deltas, nextProjection, now)
  await persistNoticeQueue(path, outbox, noticeIO)
  return { outbox, path }
}

export async function deliverScopeHour({
  prepared, now, clients = {}, env = process.env, noticeIO, mentionDirectory, mentionApproval,
}) {
  if (prepared.skipped) return prepared
  const receipts = await Promise.all(prepared.outbox.items.filter((item) => item.status !== 'delivered')
    .map((item) => deliverOutboxItem({ item: { ...item, kind: 'attention-entry' },
      payload: scopeCard(item.notice, { directory: mentionDirectory, approval: mentionApproval }),
      clients, now, env })))
  const outbox = applyNoticeReceipts(prepared.outbox, receipts, now)
  await persistNoticeQueue(prepared.path, outbox, noticeIO)
  return { receipts, outbox, path: prepared.path }
}

export async function notifyScopeHour(options = {}) {
  const prepared = await prepareScopeHour(options)
  return deliverScopeHour({ ...options, prepared })
}
