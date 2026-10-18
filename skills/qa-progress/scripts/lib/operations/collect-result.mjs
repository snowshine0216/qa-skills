import { renderCard } from '../status/card.mjs'

const countOutcomes = (sources, outcome) => sources.flatMap(source => source.events)
  .filter(event => event.outcome === outcome).length

export function collectDisposition(sources) {
  const statuses = sources.map(source => source.read.status)
  if (statuses.every(status => status === 'complete')) return 'complete'
  if (statuses.every(status => ['denied', 'failed', 'unavailable'].includes(status))) return 'failed'
  return 'partial'
}

const inventoryView = source => ({ sourceId: source.definition.sourceId, selection: source.definition.selection,
  ...source.inventoryPayload, inventoryId: source.inventory.ref.id, revisionId: source.inventory.ref.revisionId })

const savedOf = (type, saved) => ({ type, ...saved.ref, replay: saved.replay })

// A failed disposition exits 3 so no scheduler can read it as success; a
// partial one exits 0 with its gaps visible.
export function collectResult({ runId, input, sources, disposition }) {
  const inventories = sources.map(inventoryView)
  return { apiVersion: 'qa-progress/v1', operation: 'collect', runId, exitCode: disposition === 'failed' ? 3 : 0,
    disposition, asOf: input.now, inventories,
    events: { accepted: countOutcomes(sources, 'accepted'), replayed: countOutcomes(sources, 'replayed'),
      conflicts: sources.flatMap(source => source.events.filter(event => event.outcome === 'conflict'))
        .map(({ sourceKey, code }) => ({ sourceKey, code })) },
    saved: sources.flatMap(source => [savedOf('receipt', source.receipt), savedOf('inventory', source.inventory)]),
    gaps: inventories.flatMap(item => item.gaps.map(gap => ({ sourceId: item.sourceId, ...item.selection, ...gap }))),
    effects: { externalWrites: 0, repairs: 0, fixConfirmations: 0, ci: 0, rca: 0, labels: 0, deliveries: 0 },
    card: renderCard(inventories),
    nextActions: disposition === 'complete' ? [] : ['Resolve the listed source gaps, then re-run collect; the last successful snapshot stays current.'] }
}
