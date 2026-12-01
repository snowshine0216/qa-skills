// Pure: decide which inventory row a fetched report definition updates, and build that row with its new grid.
// Match order: the row with the definition's object id, then (folder_path, name). With no match, a folder and a
// name create a new report row. No I/O, no mutation.
import { inventoryError } from './inventoryErrors.mjs'
import { mergeKey } from './inventoryMerge.mjs'
import { gridFromReportDefinition, reportIdOf } from './reportContent.mjs'

function findRow(objects, { id, name, folder }) {
  const byId = id ? objects.find((row) => row.object_id === id) : undefined
  if (byId) return byId
  if (!name || !folder) return undefined
  const key = mergeKey({ folder_path: folder, name })
  return objects.find((row) => mergeKey(row) === key)
}

function newRow({ id, name, folder, grid }) {
  return { name, object_type: 'report', object_id: id, folder_path: folder, capabilities: [], source: 'created', grid }
}

export function contentRow(inventory, { definition, name, folder, recordedAt }) {
  const id = reportIdOf(definition)
  const grid = gridFromReportDefinition(definition, { recordedAt })
  const existing = findRow(inventory.objects ?? [], { id, name, folder })
  if (existing) return { row: { ...existing, object_id: existing.object_id ?? id, grid }, created: false }
  if (name && folder) return { row: newRow({ id, name, folder, grid }), created: true }
  throw inventoryError('INVENTORY_OBJECT_NOT_FOUND', `no inventory row for report ${id ?? '(no id)'}; pass --name and --folder to create one`, { id })
}
