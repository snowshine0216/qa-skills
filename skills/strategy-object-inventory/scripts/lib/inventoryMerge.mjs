// Pure: fold incoming objects into an inventory. No I/O, no mutation.

export function mergeKey(obj) {
  return `${String(obj.folder_path ?? '').toLowerCase()}\u0000${String(obj.name ?? '').toLowerCase()}`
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
  const byKey = new Map((inventory.objects ?? []).map((o) => [mergeKey(o), o]))
  for (const row of incoming ?? []) {
    const key = mergeKey(row)
    const existing = byKey.get(key)
    byKey.set(key, existing ? foldOne(existing, row, scannedAt) : { ...row, last_seen_at: scannedAt })
  }
  return { ...inventory, last_scanned_at: scannedAt, objects: [...byKey.values()] }
}
