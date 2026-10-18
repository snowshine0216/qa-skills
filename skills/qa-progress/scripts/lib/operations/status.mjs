import { definitionsFor } from '../sources/definitions.mjs'
import { inventoryKeyOf, inventoryRecordId } from '../ledger/ids.mjs'
import { renderCard } from '../status/card.mjs'
import { assertStatusRequest } from './requests.mjs'
import { freshnessOf } from './freshness.mjs'
import { withPullRequestFacts } from '../status/pull-requests.mjs'
import { readViews } from '../status/views.mjs'

const NOT_READ = { status: 'not-read', asOf: null, lastSuccessful: null, completeWatermark: null, currentMatches: null,
  members: [], gaps: [{ code: 'not-collected' }], claims: { wholePeriodZero: false } }

async function inventoryStatus(store, definition, input) {
  const record = await store.read(inventoryRecordId(inventoryKeyOf(definition)))
  const payload = record?.snapshot ?? NOT_READ
  const receipt = payload.receipt ? (await store.read(payload.receipt.id, { revision: payload.receipt.revisionId }))?.snapshot : null
  return withPullRequestFacts(store, { sourceId: definition.sourceId, selection: definition.selection, ...payload, receipt: receipt ?? null,
    inventoryId: record?.id ?? null, revisionId: record?.revisionId ?? null, revisions: record?.history.length ?? 0,
    freshness: freshnessOf(payload.lastSuccessful?.asOf ?? null, input.asOf, input.freshness?.[definition.sourceId]) })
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
