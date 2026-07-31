import { resolve } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../lib/canonical-json.mjs'

const snapshotRow = (row) => ({
  relPath: row.relPath,
  size: row.size,
  mtimeIso: row.mtimeIso,
  stageId: row.stageId,
  status: row.status,
  typeLabel: row.typeLabel,
})

export function snapshotDigest(classifiedRows) {
  const rows = (Array.isArray(classifiedRows) ? classifiedRows : [])
    .map(snapshotRow)
    .sort((a, b) => a.relPath.localeCompare(b.relPath))
  return sha256Bytes(canonicalLeanJson(rows))
}

export function outputFolderIdentity(outputFolderAbsPath) {
  return sha256Bytes(resolve(outputFolderAbsPath)).slice(0, 12)
}
