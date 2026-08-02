const selectedByName = (manifest) => new Map(
  (manifest?.selected ?? []).filter((row) => row?.decision === 'reuse' && row.name).map((row) => [row.name, row]),
)

const reuseEntry = (entry, selected) => {
  const inventory = selected.get(entry.name)
  if (!inventory) return { ...entry }
  return {
    ...entry,
    created: true,
    status: entry.status ?? 'created',
    source: 'inventory',
    reused_from_inventory: true,
    object_id: inventory.object_id ?? entry.object_id ?? null,
    folder_path: inventory.folder_path ?? entry.folder_path ?? null,
    verified_capabilities: [...(inventory.capability_evidence ?? [])],
  }
}

export function applyInventoryReuse(aggregate, manifest) {
  const selected = selectedByName(manifest)
  return {
    ...aggregate,
    standalone_files: (aggregate?.standalone_files ?? []).map((entry) => reuseEntry(entry, selected)),
    strategy_objects: (aggregate?.strategy_objects ?? []).map((entry) => reuseEntry(entry, selected)),
  }
}

export function reconcileInventoryReuseManifest(aggregate, manifest) {
  if (!manifest || manifest.status !== 'valid') return manifest
  const candidates = new Map((manifest.candidates ?? []).map((row) => [row.name, row]))
  const entries = [...(aggregate?.standalone_files ?? []), ...(aggregate?.strategy_objects ?? [])]
  const classifierSelected = entries
    .filter((entry) => entry.reused_from_inventory === true && candidates.has(entry.name))
    .map((entry) => ({ ...candidates.get(entry.name), decision: 'reuse', decision_source: 'classifier' }))
  const selected = new Map([...(manifest.selected ?? []), ...classifierSelected].map((row) => [row.name, row]))
  return {
    ...manifest,
    selected: [...selected.values()],
    rejected: (manifest.rejected ?? []).filter((row) => !selected.has(row.name)),
    fallback: selected.size > 0 ? null : manifest.fallback,
  }
}
