// Follow objects_to_create result_path JSON into strategy_objects entries so
// resolveUses can copy live oids/open_url. Pure merge; I/O only at enrich.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const APP_PROJECT_ID = /\/app\/([0-9a-fA-F]{32})\//

function projectIdFromOpenUrl(openUrl) {
  const match = APP_PROJECT_ID.exec(String(openUrl ?? ''))
  return match ? match[1] : null
}

function isResultRecord(record) {
  return record !== null && typeof record === 'object' && !Array.isArray(record)
}

export function mergeObjectRecord({ entry, record } = {}) {
  const source = entry ?? {}
  const role = source.when_to_use ?? null
  if (!isResultRecord(record)) {
    return { ...source, role, identity_source: 'manifest_only' }
  }
  const open_url = record.open_url ?? source.open_url
  return {
    ...source,
    object_id: record.object_id ?? source.object_id,
    open_url,
    folder_path: record.folder_path ?? source.folder_path,
    source_oid: record.source_oid ?? source.source_oid,
    project_id: projectIdFromOpenUrl(open_url),
    role,
    identity_source: 'object_result',
  }
}

async function readResultRecord({ runDir, resultPath }) {
  if (typeof resultPath !== 'string' || resultPath.length === 0) return null
  try {
    const parsed = JSON.parse(await readFile(join(runDir, resultPath), 'utf8'))
    return isResultRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export async function enrichObjectsManifest({ runDir, objects } = {}) {
  const entries = Array.isArray(objects?.strategy_objects) ? objects.strategy_objects : []
  const strategy_objects = await Promise.all(entries.map(async (entry) => {
    const record = await readResultRecord({ runDir, resultPath: entry?.result_path })
    return mergeObjectRecord({ entry, record })
  }))
  return { ...objects, strategy_objects }
}
