// Pure: a qa-browser-test created-object result.json + run context -> an inventory object.
// No I/O, no mutation.

export function resultToInventoryObject(result, context) {
  if (!result || result.status !== 'created' || !result.object_name) return null
  const { objectType, folderPath, owner, project, runId, featureTags, objectId, openUrl, capabilities, capturedAt } = context
  const caps = capabilities ?? []
  const id = objectId ?? null
  const url = openUrl ?? null
  return {
    name: result.object_name,
    object_type: objectType ?? 'other',
    object_id: id,
    folder_path: folderPath ?? null,
    owner: owner ?? null,
    project: project ?? null,
    capabilities: caps,
    open_url: url,
    source: 'created',
    created_by_run: runId ?? null,
    feature_tags: featureTags ?? [],
    captured_at: capturedAt,
    last_seen_at: capturedAt,
    deep: Boolean(id || url || caps.length),
  }
}
