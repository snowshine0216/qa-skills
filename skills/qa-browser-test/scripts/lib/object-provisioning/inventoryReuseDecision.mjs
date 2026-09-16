// Pure: the lower-cased `${object_type}:${name}` key every inventory join uses.
// Exported for the test-object manifest (testObjectManifest.mjs), which must
// match candidates by the exact same identity this module reconciles with.
export const entryIdentity = (row) => `${String(row?.object_type ?? '').trim().toLowerCase()}:${String(row?.name ?? '').trim().toLowerCase()}`
const identity = entryIdentity
const selectedByIdentity = (manifest) => new Map(
  (manifest?.selected ?? []).filter((row) => row?.decision === 'reuse' && row.name && row.object_type)
    .map((row) => [identity(row), row]),
)

const reuseEntry = (entry, selected) => {
  if (entry?.source === 'clone') return entry
  const inventory = selected.get(identity(entry))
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
  const selected = selectedByIdentity(manifest)
  return {
    ...aggregate,
    standalone_files: (aggregate?.standalone_files ?? []).map((entry) => reuseEntry(entry, selected)),
    strategy_objects: (aggregate?.strategy_objects ?? []).map((entry) => reuseEntry(entry, selected)),
  }
}

export function reconcileInventoryReuseManifest(aggregate, manifest) {
  if (!manifest || manifest.status !== 'valid') return manifest
  const candidates = new Map((manifest.candidates ?? []).filter((row) => row.name && row.object_type)
    .map((row) => [identity(row), row]))
  const entries = [...(aggregate?.standalone_files ?? []), ...(aggregate?.strategy_objects ?? [])]
  const selected = new Map(entries.flatMap((entry) => {
    if (entry?.source === 'clone') return []
    const key = identity(entry)
    const candidate = candidates.get(key)
    if (!candidate || (!candidate.reuse_eligible && entry.reused_from_inventory !== true)) return []
    const decisionSource = candidate.reuse_eligible ? 'required_aggregate' : 'classifier'
    return [[key, { ...candidate, decision: 'reuse', decision_source: decisionSource }]]
  }))
  return {
    ...manifest,
    selected: [...selected.values()],
    rejected: [...candidates.entries()].filter(([key]) => !selected.has(key)).map(([, row]) => ({
      ...row, decision: 'not_reused', reason: 'candidate is not a compatible required aggregate entry',
    })),
    fallback: selected.size > 0 ? null : manifest.fallback,
  }
}
