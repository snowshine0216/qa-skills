// Pure: raw browser scan rows -> normalized inventory objects. No I/O.

const TYPE_MAP = {
  report: 'report', dashboard: 'dashboard', dossier: 'dossier', document: 'document',
  cube: 'cube', 'intelligent cube': 'cube', dataset: 'dataset', prompt: 'prompt',
  'personal view': 'personal_view', personal_view: 'personal_view', filter: 'filter',
  metric: 'metric', attribute: 'attribute', user: 'user', folder: 'folder',
}

const JIRA_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

export function normalizeObjectType(rawType) {
  const key = String(rawType ?? '').trim().toLowerCase()
  return TYPE_MAP[key] ?? 'other'
}

export function featureTagsFromFolder(folderPath) {
  const parts = String(folderPath ?? '').split('/').filter(Boolean)
  const leaf = parts[parts.length - 1] ?? ''
  return JIRA_KEY_RE.test(leaf) ? [leaf] : []
}

export function parseScanRows(rawRows, context) {
  const { project, scannedAt } = context
  return (rawRows ?? []).map((row) => {
    const deep = Boolean(row.object_id || row.open_url || (row.capabilities && row.capabilities.length))
    return {
      name: row.name,
      object_type: normalizeObjectType(row.type),
      object_id: row.object_id ?? null,
      folder_path: row.folder_path,
      owner: row.owner ?? null,
      project,
      capabilities: row.capabilities ?? [],
      open_url: row.open_url ?? null,
      source: 'scanned',
      created_by_run: null,
      feature_tags: featureTagsFromFolder(row.folder_path),
      captured_at: scannedAt,
      last_seen_at: scannedAt,
      deep,
    }
  })
}
