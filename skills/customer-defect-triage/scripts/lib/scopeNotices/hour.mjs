import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicJson } from '../biIntake/store.mjs'
import { reduceOutboxState } from '../notification/outbox.mjs'
import { deliverOutboxItem } from '../delivery/deliver.mjs'
import { isOthersRow } from '../biIntake/others.mjs'
import { scopeDeltas } from './delta.mjs'
import { scopeCard } from './card.mjs'

async function readQueue(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

const scopeQueue = (outbox, deltas, next, now) => {
  const keys = new Set((next.rows ?? []).filter(isOthersRow).map((row) => row.issueKey))
  const changedKeys = new Set(deltas.map((delta) => delta.issueKey))
  const retained = { ...outbox, items: (outbox?.items ?? []).filter((item) =>
    item.status === 'delivered' || !changedKeys.has(item.issueKey)) }
  const state = reduceOutboxState({ outbox: retained, deltas, now })
  return { ...state, items: state.items.filter((item) => item.kind === 'scope-notice'
    || item.kind === 'attention-entry').filter((item) => keys.has(item.issueKey))
    .map((item) => ({ ...item, kind: 'scope-notice',
      notice: deltas.find((delta) => item.actionIds.includes(delta.actionId))?.notice ?? item.notice,
    })),
  }
}

export async function notifyScopeHour({ hoursRoot, previousProjection, nextProjection, now,
  clients = {}, env = process.env } = {}) {
  if (previousProjection == null) return { receipts: [], skipped: 'no_previous_projection' }
  const path = join(hoursRoot, 'scope-notices.json')
  const deltas = scopeDeltas(previousProjection, nextProjection, now)
  const queued = scopeQueue(await readQueue(path), deltas, nextProjection, now)
  await atomicJson(path, queued)
  const receipts = await Promise.all(queued.items.filter((item) => item.status !== 'delivered')
    .map((item) => deliverOutboxItem({ item: { ...item, kind: 'attention-entry' },
      payload: scopeCard(item.notice), clients, now, env,
    })))
  const applied = reduceOutboxState({ outbox: queued, deltas: receipts, now })
  const outbox = { ...applied, items: applied.items.filter((item) => item.kind === 'scope-notice') }
  await atomicJson(path, outbox)
  return { receipts, outbox, path }
}
