import { definitionsFor } from '../sources/definitions.mjs'
import { inventoryKeyOf, inventoryRecordId } from '../ledger/ids.mjs'
import { renderCard } from '../status/card.mjs'
import { assertStatusRequest } from './requests.mjs'
import { freshnessOf } from './freshness.mjs'
import { withPullRequestFacts } from '../status/pull-requests.mjs'
import { readViews } from '../status/views.mjs'

const NOT_READ = { status: 'not-read', asOf: null, lastSuccessful: null, completeWatermark: null, currentMatches: null,
  members: [], gaps: [{ code: 'not-collected' }], claims: { wholePeriodZero: false } }

const inventoryRecordOf = (store, definition) => store.read(inventoryRecordId(inventoryKeyOf(definition)))
const freshnessFor = (payload, definition, input) =>
  freshnessOf(payload.lastSuccessful?.asOf ?? null, input.asOf, input.freshness?.[definition.sourceId])

async function pinnedReceipt(store, payload) {
  if (!payload.receipt) return null
  return (await store.read(payload.receipt.id, { revision: payload.receipt.revisionId }))?.snapshot ?? null
}

async function inventoryStatus(store, definition, input) {
  const record = await inventoryRecordOf(store, definition)
  const payload = record?.snapshot ?? NOT_READ
  return withPullRequestFacts(store, { sourceId: definition.sourceId, selection: definition.selection, ...payload,
    receipt: await pinnedReceipt(store, payload), inventoryId: record?.id ?? null, revisionId: record?.revisionId ?? null,
    revisions: record?.history.length ?? 0, freshness: freshnessFor(payload, definition, input) })
}

async function pinnedReceiptSummary(store, payload) {
  if (!payload.receipt) return null
  const { id, revisionId } = payload.receipt
  return { id, revisionId, status: (await pinnedReceipt(store, payload))?.status ?? null }
}

// The inventory revision in force at a cutoff: the last one recorded at or before it.
function revisionAt(record, cutoff) {
  const known = (record?.history ?? []).filter(revision => Date.parse(revision.recordedAt) <= Date.parse(cutoff))
  return known.at(-1) ?? null
}

// Report snapshots read each inventory, and its receipt, as of the cutoff; a later collect never changes them.
export async function inventoriesAt(store, input) {
  let inventories = []
  for (const definition of definitionsFor(input.sources)) {
    const revision = revisionAt(await inventoryRecordOf(store, definition), input.asOf)
    const payload = revision?.snapshot ?? NOT_READ
    inventories = [...inventories, { sourceId: definition.sourceId, selection: definition.selection, status: payload.status,
      revisionId: revision?.revisionId ?? null, receipt: await pinnedReceiptSummary(store, payload),
      freshness: freshnessFor(payload, definition, input) }]
  }
  return inventories
}

// Read-only: no source read, no store append.
export async function status(input, { store, fcStore = null }) {
  assertStatusRequest(input)
  let inventories = []
  for (const definition of definitionsFor(input.sources ?? [])) inventories = [...inventories, await inventoryStatus(store, definition, input)]
  return { apiVersion: 'qa-progress/v1', operation: 'status', exitCode: 0, asOf: input.asOf, inventories,
    ...(await readViews(store, { ...input, fcStore, inventories })),
    gaps: inventories.flatMap(item => item.gaps.map(gap => ({ sourceId: item.sourceId, ...item.selection, ...gap }))),
    card: renderCard(inventories) }
}
