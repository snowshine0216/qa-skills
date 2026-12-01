// Pure: fold incoming objects into an inventory. No I/O, no mutation.
import { inventoryError } from './inventoryErrors.mjs'
import { gridProblems } from './gridLayout.mjs'

export function mergeKey(obj) {
  return `${String(obj.folder_path ?? '').toLowerCase()}\u0000${String(obj.name ?? '').toLowerCase()}`
}

// The write-boundary invariant every entry path (record / scan) must agree with the
// repair path on: a usable object has a non-empty string `name`. `rebuild`
// (inventoryRebuildInputs.mjs) already refuses to promote a shard entry whose object lacks one,
// and queryCore ranks purely by `.name`, so a nameless row reaching the store is already
// unqueryable garbage — it would only surface later, as a hard rebuild failure. Reject it here
// instead, at the one choke point every write path shares, so the write and repair paths can
// never disagree about what belongs in the store.
function assertUsableObject(obj) {
  const name = obj?.name
  if (typeof name === 'string' && name.trim().length > 0) return
  throw inventoryError('INVENTORY_OBJECT_INVALID', 'object must have a non-empty string name', { name })
}

// An optional grid layout must be well formed, or a consumer reading it would trust a wrong layout.
function assertUsableGrid(obj) {
  if (obj.grid === undefined) return
  const problems = gridProblems(obj.grid)
  if (problems.length === 0) return
  throw inventoryError('INVENTORY_OBJECT_INVALID', `${obj.name}: ${problems.join('; ')}`, { name: obj.name, problems })
}

function assertUsable(obj) {
  assertUsableObject(obj)
  assertUsableGrid(obj)
}

// True when `incoming` carries deep detail the existing row lacks.
function isDeeper(incoming, existing) {
  return Boolean((incoming.object_id && !existing.object_id) ||
    (incoming.open_url && !existing.open_url) ||
    ((incoming.capabilities?.length ?? 0) > (existing.capabilities?.length ?? 0)))
}

function foldOne(existing, incoming, scannedAt) {
  // Never let a scan clobber a created row's identity; refresh last_seen_at only.
  if (existing.source === 'created' && incoming.source === 'scanned') {
    const enriched = isDeeper(incoming, existing)
      ? { object_id: existing.object_id ?? incoming.object_id,
          open_url: existing.open_url ?? incoming.open_url,
          capabilities: existing.capabilities?.length ? existing.capabilities : incoming.capabilities }
      : {}
    return { ...existing, ...enriched, last_seen_at: scannedAt }
  }
  const deepFields = isDeeper(incoming, existing)
    ? { object_id: incoming.object_id, open_url: incoming.open_url, capabilities: incoming.capabilities, deep: true }
    : {}
  // Incoming wins on owner/type refresh, but captured_at stays as first-seen.
  return { ...existing, ...incoming, ...deepFields, captured_at: existing.captured_at, last_seen_at: scannedAt }
}

export function mergeObjects(inventory, incoming, opts) {
  const { scannedAt } = opts
  const rows = incoming ?? []
  // Validate the whole batch up front, before folding any of it, so a single unusable object
  // fails the entire call atomically rather than leaving a partial merge for the caller to stage.
  rows.forEach(assertUsable)
  const byKey = new Map((inventory.objects ?? []).map((o) => [mergeKey(o), o]))
  for (const row of rows) {
    const key = mergeKey(row)
    const existing = byKey.get(key)
    byKey.set(key, existing ? foldOne(existing, row, scannedAt) : { ...row, last_seen_at: scannedAt })
  }
  return { ...inventory, last_scanned_at: scannedAt, objects: [...byKey.values()] }
}
