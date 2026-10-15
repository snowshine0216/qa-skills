import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { deliverOutboxItem } from '../delivery/deliver.mjs'
import { readPreviousHourProjection } from '../deploy/hourProjection.mjs'
import { deriveMaterialDeltas, includedAttentionDeltas } from './delta.mjs'
import { attentionQueue, applyNoticeReceipts } from '../attentionDurability/queue.mjs'
import { readNoticeQueue, persistNoticeQueue } from '../attentionDurability/store.mjs'

export { readPreviousHourProjection }

export async function loadMentionApproval(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch { return null }
}

const attentionDeltas = (previous, next, now, queue, includeEscalatedAndStories) => {
  const entered = deriveMaterialDeltas({ previous, next })
    .filter((delta) => delta.kind === 'attention-entry')
  const seen = new Set(entered.map((delta) => delta.issueKey))
  const extra = includedAttentionDeltas({ previous, next, queue, includeEscalatedAndStories })
    .filter((delta) => !seen.has(delta.issueKey))
  return [...entered, ...extra].map((delta) => ({ ...delta, at: now }))
}

export async function prepareAttentionHour({
  hoursRoot, previousProjection, nextProjection, now, noticeIO, includeEscalatedAndStories = false,
}) {
  if (nextProjection == null) return { receipts: [], skipped: 'no_next_projection' }
  const previous = previousProjection !== undefined ? previousProjection
    : await readPreviousHourProjection(hoursRoot)
  if (previous == null) return { receipts: [], skipped: 'no_previous_projection' }
  const path = hoursRoot ? join(hoursRoot, 'attention-notices.json') : null
  const queue = await readNoticeQueue(path)
  const outbox = attentionQueue(queue,
    attentionDeltas(previous, nextProjection, now, queue, includeEscalatedAndStories),
    nextProjection, now)
  await persistNoticeQueue(path, outbox, noticeIO)
  return { outbox, path, previous }
}

export async function deliverAttentionHour({ prepared, nextProjection, now, clients = {},
  mentionDirectory, mentionApproval, env = process.env, noticeIO }) {
  if (prepared.skipped) return prepared
  const receipts = await Promise.all(prepared.outbox.items.filter((item) => item.status !== 'delivered')
    .map((item) => deliverOutboxItem({ item, previous: prepared.previous, next: nextProjection,
      clients, now, mentionDirectory, mentionApproval, env })))
  const outbox = applyNoticeReceipts(prepared.outbox, receipts, now)
  await persistNoticeQueue(prepared.path, outbox, noticeIO)
  return { receipts, outbox, path: prepared.path }
}

export async function notifyAttentionHour(options = {}) {
  const prepared = await prepareAttentionHour(options)
  return deliverAttentionHour({ ...options, prepared })
}
