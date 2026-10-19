import { boundDefinition, definitionsFor } from '../sources/definitions.mjs'
import { readSource } from '../collection/read.mjs'
import { projectRead } from '../collection/project.mjs'
import { sourceReceipt } from '../collection/receipt.mjs'
import { unsafeContentOf, withheldRead } from '../collection/content-safety.mjs'
import { sourceEventsOf } from '../inventory/events.mjs'
import { nextInventory } from '../inventory/reconcile.mjs'
import { eventRecordId, inventoryKeyOf, inventoryRecordId, receiptRecordId, runIdOf } from '../ledger/ids.mjs'
import { acceptRecord, appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { collectDisposition, collectResult } from './collect-result.mjs'
import { assertCollectRequest } from './requests.mjs'

const eventRecordsOf = (histories, fieldsRequested) => histories
  .filter(history => history.status === 'complete')
  .flatMap(history => sourceEventsOf(history, fieldsRequested))
  .map(event => ({ id: eventRecordId(event.sourceKey), kind: 'qa-progress-source-event', ...event }))

async function acceptEvents(store, eventRecords, envelope) {
  let outcomes = []
  for (const record of eventRecords) outcomes = [...outcomes, await acceptRecord(store, record, envelope)]
  return outcomes
}

const eventCounts = (eventRecords, events, unsafe) => ({ staged: eventRecords.length,
  saved: events.filter(event => event.outcome !== 'conflict').length, withheld: unsafe.length > 0 ? eventRecords.length : 0 })

// Events are staged and screened before any write: an unsafe source saves no
// events, and a safe one saves them only on the way to its receipt.
async function settleEvents({ definition, search, histories, store, envelope, periodStart }) {
  const eventRecords = eventRecordsOf(histories, definition.fields)
  const screened = projectRead({ definition, search, histories, conflicts: [], periodStart })
  const unsafe = unsafeContentOf(eventRecords, screened, envelope)
  if (unsafe.length > 0) {
    return { read: withheldRead(screened, unsafe), events: [], conflicts: [], unsafe, counts: eventCounts(eventRecords, [], unsafe) }
  }
  const events = await acceptEvents(store, eventRecords, envelope)
  const conflicts = events.filter(event => event.outcome === 'conflict')
  const read = projectRead({ definition, search, histories, conflicts, periodStart })
  return { read, events, conflicts, unsafe, counts: eventCounts(eventRecords, events, unsafe) }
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

async function collectSource({ definition, readers, store, context }) {
  const { runId, envelope, input } = context
  const inventoryKey = inventoryKeyOf(definition)
  const inventoryId = inventoryRecordId(inventoryKey)
  const inventorySourceKey = `inventory:${inventoryKey}:${runId}`
  const previous = await predecessorInventory(store, inventoryId, inventorySourceKey)
  const { search, histories } = await readSource({ definition, readers, previous, periodStart: input.periodStart })
  const { read, events, conflicts, unsafe, counts } = await settleEvents({ definition, search, histories, store, envelope,
    periodStart: input.periodStart })
  const receiptPayload = sourceReceipt({ boundDefinition: boundDefinition(definition, input.principal), runId, asOf: input.now,
    overlapCursor: input.overlapCursor, search, histories, status: read.status, conflicts, events: counts, unsafe })
  const receipt = await saveSnapshot(store, { id: receiptRecordId(inventoryKey, runId), kind: 'qa-progress-source-receipt',
    sourceKey: `receipt:${inventoryKey}:${runId}`, payload: receiptPayload }, envelope)
  const inventoryPayload = nextInventory({ previous, definition, read, asOf: input.now, receiptRef: receipt.ref })
  const inventory = await saveSnapshot(store, { id: inventoryId, kind: 'qa-progress-inventory',
    sourceKey: inventorySourceKey, payload: inventoryPayload }, envelope)
  return { definition, read, events, receipt, inventory, inventoryPayload }
}

export async function collect(input, { store, readers }) {
  assertCollectRequest(input)
  const runId = runIdOf(input)
  const context = { runId, input, envelope: { actor: input.actor, recordedAt: input.now } }
  let sources = []
  for (const definition of definitionsFor(input.sources)) {
    sources = [...sources, await collectSource({ definition, readers, store, context })]
  }
  return collectResult({ runId, input, sources, disposition: collectDisposition(sources) })
}
