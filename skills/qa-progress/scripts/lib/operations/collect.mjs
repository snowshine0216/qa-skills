import { boundDefinition, definitionsFor } from '../sources/definitions.mjs'
import { readSource } from '../collection/read.mjs'
import { projectRead } from '../collection/project.mjs'
import { sourceReceipt } from '../collection/receipt.mjs'
import { sourceEventsOf } from '../inventory/events.mjs'
import { nextInventory } from '../inventory/reconcile.mjs'
import { eventRecordId, inventoryKeyOf, inventoryRecordId, receiptRecordId, runIdOf } from '../ledger/ids.mjs'
import { acceptSourceEvent, appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { collectDisposition, collectResult } from './collect-result.mjs'
import { assertCollectRequest } from './requests.mjs'

async function acceptEvents(store, histories, envelope) {
  let outcomes = []
  for (const history of histories.filter(item => item.status === 'complete')) {
    for (const event of sourceEventsOf(history)) {
      const record = { id: eventRecordId(event.sourceKey), kind: 'qa-progress-source-event', ...event }
      outcomes = [...outcomes, await acceptSourceEvent(store, record, envelope)]
    }
  }
  return outcomes
}

async function saveSnapshot(store, record, envelope) {
  const receipt = await appendAccepted(store, record, envelope)
  return { ref: await verifiedReadback(store, receipt), replay: receipt.replay }
}

// The inventory a run reconciles against is the one before that run's own
// revision, so an exact replay recomputes identical bytes.
async function predecessorInventory(store, inventoryId, runSourceKey) {
  const history = (await store.read(inventoryId))?.history ?? []
  const runIndex = history.findIndex(record => record.sourceKey === runSourceKey)
  const predecessor = runIndex === -1 ? history.at(-1) : history[runIndex - 1]
  return predecessor?.snapshot ?? null
}

async function collectSource({ definition, request, store, context }) {
  const { runId, envelope, input } = context
  const inventoryKey = inventoryKeyOf(definition)
  const inventoryId = inventoryRecordId(inventoryKey)
  const inventorySourceKey = `inventory:${inventoryKey}:${runId}`
  const previous = await predecessorInventory(store, inventoryId, inventorySourceKey)
  const { search, histories } = await readSource({ definition, request, previous, periodStart: input.periodStart })
  const events = await acceptEvents(store, histories, envelope)
  const conflicts = events.filter(event => event.outcome === 'conflict')
  const read = projectRead({ definition, search, histories, conflicts, periodStart: input.periodStart })
  const receiptPayload = sourceReceipt({ boundDefinition: boundDefinition(definition, input.principal), runId, asOf: input.now,
    overlapCursor: input.overlapCursor, search, histories, status: read.status, conflicts })
  const receipt = await saveSnapshot(store, { id: receiptRecordId(inventoryKey, runId), kind: 'qa-progress-source-receipt',
    sourceKey: `receipt:${inventoryKey}:${runId}`, payload: receiptPayload }, envelope)
  const inventoryPayload = nextInventory({ previous, definition, read, asOf: input.now, receiptRef: receipt.ref })
  const inventory = await saveSnapshot(store, { id: inventoryId, kind: 'qa-progress-inventory',
    sourceKey: inventorySourceKey, payload: inventoryPayload }, envelope)
  return { definition, read, events, receipt, inventory, inventoryPayload }
}

export async function collect(input, { store, request }) {
  assertCollectRequest(input)
  const runId = runIdOf(input)
  const context = { runId, input, envelope: { actor: input.actor, recordedAt: input.now } }
  let sources = []
  for (const definition of definitionsFor(input.sources)) {
    sources = [...sources, await collectSource({ definition, request, store, context })]
  }
  return collectResult({ runId, input, sources, disposition: collectDisposition(sources) })
}
