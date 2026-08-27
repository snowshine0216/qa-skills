import { readFile } from 'node:fs/promises'
import { deliverOutboxItem } from '../delivery/deliver.mjs'
import { readPreviousHourProjection } from '../deploy/hourProjection.mjs'
import { deriveMaterialDeltas } from './delta.mjs'
import { reduceOutboxState } from './outbox.mjs'

export { readPreviousHourProjection }

export async function loadMentionApproval(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

const attentionDeltas = (previous, next, now) => deriveMaterialDeltas({ previous, next })
  .filter((delta) => delta.kind === 'attention-entry')
  .map((delta) => ({ ...delta, at: now }))

const pendingAttention = (outbox) => (outbox.items ?? [])
  .filter((item) => item.kind === 'attention-entry' && item.status === 'pending')

export async function notifyAttentionHour({
  hoursRoot,
  previousProjection,
  nextProjection,
  now,
  clients = {},
  mentionDirectory,
  mentionApproval,
  env = process.env,
} = {}) {
  if (nextProjection == null) return { receipts: [], skipped: 'no_next_projection' }
  const previous = previousProjection !== undefined
    ? previousProjection
    : await readPreviousHourProjection(hoursRoot)
  if (previous == null) return { receipts: [], skipped: 'no_previous_projection' }
  const outbox = reduceOutboxState({
    deltas: attentionDeltas(previous, nextProjection, now), now,
  })
  const receipts = await Promise.all(pendingAttention(outbox).map((item) => deliverOutboxItem({
    item, previous, next: nextProjection, clients, now, mentionDirectory, mentionApproval, env,
  })))
  return { receipts, outbox }
}
