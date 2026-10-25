import { boundDefinition, definitionsFor, withRunQuery } from '../sources/definitions.mjs'
import { readSource } from '../collection/read.mjs'
import { failedRead, projectRead } from '../collection/project.mjs'
import { sourceReceipt } from '../collection/receipt.mjs'
import { unsafeContentOf, withheldRead } from '../collection/content-safety.mjs'
import { sourceEventsOf } from '../inventory/events.mjs'
import { nextInventory } from '../inventory/reconcile.mjs'
import { eventRecordId, inventoryKeyOf, inventoryRecordId, receiptRecordId, runIdOf } from '../ledger/ids.mjs'
import { acceptRecord, appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { collectDisposition, collectResult } from './collect-result.mjs'
import { assertCollectRequest } from './requests.mjs'
import { suggestPullRequests } from '../pr/suggest.mjs'
import { saveAiCloseCandidates } from '../rtt/ai-closes.mjs'
import { saveAiLabelIssues } from '../ai-labels/sources.mjs'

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

const RECEIPT_CONFLICT_ACTION = 'This run already has a stored receipt with different bytes, so nothing new was saved ' +
  'for this source. Re-run collect at a new time, or reconcile the stored receipt.'

async function saveSnapshot(store, record, envelope) {
  const receipt = await appendAccepted(store, record, envelope)
  return { ref: await verifiedReadback(store, receipt), replay: receipt.replay }
}

// A receipt that conflicts with this run's stored receipt fails only its own
// source; the other sources still save.
async function saveReceipt(store, record, envelope) {
  try {
    return { saved: await saveSnapshot(store, record, envelope) }
  } catch (error) {
    if (error.message !== 'SOURCE_CONFLICT') throw error
    return { conflict: { code: 'source-receipt-conflict', sourceKey: record.sourceKey, action: RECEIPT_CONFLICT_ACTION } }
  }
}

const savedOf = (type, saved) => ({ type, ...saved.ref, replay: saved.replay })

// The inventory a run reconciles against is the one before that run's own
// revision, so an exact replay recomputes identical bytes.
async function predecessorInventory(store, inventoryId, runSourceKey) {
  const history = (await store.read(inventoryId))?.history ?? []
  const runIndex = history.findIndex(record => record.sourceKey === runSourceKey)
  const predecessor = runIndex === -1 ? history.at(-1) : history[runIndex - 1]
  return predecessor?.snapshot ?? null
}

// The inventory advances only on a verified receipt; a conflicting receipt
// fails the source and leaves its inventory unsaved.
async function advanceInventory({ store, envelope, receipt, read, inventory, inventoryOf }) {
  if (receipt.conflict) {
    const failed = failedRead(read, receipt.conflict)
    return { read: failed, saved: [], inventoryPayload: inventoryOf(failed, null), inventoryRef: { id: inventory.id, revisionId: null } }
  }
  const inventoryPayload = inventoryOf(read, receipt.saved.ref)
  const saved = await saveSnapshot(store, { ...inventory, kind: 'qa-progress-inventory', payload: inventoryPayload }, envelope)
  return { read, saved: [savedOf('receipt', receipt.saved), savedOf('inventory', saved)], inventoryPayload, inventoryRef: saved.ref }
}

// PR detail reads (T13-01, amendment R1): any unavailable detail keeps the source partial.
async function pullRequestDetails({ definition, search, readers, store, envelope, now }) {
  if (definition.kind !== 'pull-request') return null
  return suggestPullRequests({ items: search.issues, store, envelope, readPull: readers.github?.pullDetail ?? null, now })
}

// T13-03: AI-close members become candidate records; a withheld (unsafe) read has no members and saves none.
async function aiCloseCandidates({ definition, read, store, envelope, now }) {
  if (definition.kind !== 'ai-close') return
  await saveAiCloseCandidates({ members: read.observed, store, envelope, now })
}

function withDetailGaps(read, details) {
  if (!details || details.gaps.length === 0) return read
  return { ...read, status: read.status === 'complete' ? 'partial' : read.status, gaps: [...read.gaps, ...details.gaps] }
}

// R10 Q1: the miss check's cursor is the start of its last successful run.
const runQueryBounds = (input, previous) => ({ periodStart: input.periodStart, cursor: previous?.lastSuccessful?.asOf ?? null })

async function collectSource({ definition: sourceDefinition, readers, store, context }) {
  const { runId, envelope, input } = context
  const inventoryKey = inventoryKeyOf(sourceDefinition)
  const inventory = { id: inventoryRecordId(inventoryKey), sourceKey: `inventory:${inventoryKey}:${runId}` }
  const previous = await predecessorInventory(store, inventory.id, inventory.sourceKey)
  const definition = withRunQuery(sourceDefinition, runQueryBounds(input, previous))
  const { search, histories } = await readSource({ definition, readers, previous, periodStart: input.periodStart, now: input.now })
  const settled = await settleEvents({ definition, search, histories, store, envelope, periodStart: input.periodStart })
  const { events, conflicts, unsafe, counts } = settled
  const details = await pullRequestDetails({ definition, search, readers, store, envelope, now: input.now })
  await aiCloseCandidates({ definition, read: settled.read, store, envelope, now: input.now })
  const read = withDetailGaps(settled.read, details)
  const receiptPayload = { ...sourceReceipt({ boundDefinition: boundDefinition(definition, input.principal), runId, asOf: input.now,
    overlapCursor: input.overlapCursor, search, histories, status: read.status, conflicts, events: counts, unsafe }),
  ...(details ? { details: details.details } : {}) }
  const receipt = await saveReceipt(store, { id: receiptRecordId(inventoryKey, runId), kind: 'qa-progress-source-receipt',
    sourceKey: `receipt:${inventoryKey}:${runId}`, payload: receiptPayload }, envelope)
  const inventoryOf = (sourceRead, receiptRef) => nextInventory({ previous, definition, read: sourceRead, asOf: input.now, receiptRef })
  return { definition, events, ...await advanceInventory({ store, envelope, receipt, read, inventory, inventoryOf }) }
}

export async function collect(input, { store, readers }) {
  assertCollectRequest(input)
  const runId = runIdOf(input)
  const context = { runId, input, envelope: { actor: input.actor, recordedAt: input.now } }
  let sources = []
  for (const definition of definitionsFor(input.sources)) {
    sources = [...sources, await collectSource({ definition, readers, store, context })]
  }
  // T13-10 (R13.2): AI-label issue records need both AI-label reads of the run, so they are saved after every source.
  await saveAiLabelIssues({ sources, store, envelope: context.envelope, now: input.now })
  return collectResult({ runId, input, sources, disposition: collectDisposition(sources) })
}
