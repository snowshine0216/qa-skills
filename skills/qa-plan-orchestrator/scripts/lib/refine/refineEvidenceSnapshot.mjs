import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { getSourceFamilyArtifactPaths } from '../promptDrafting/sourceFamilyPolicy.mjs'

function snapshotFileName(relPath, ts) {
  const base = relPath.split('/').pop()
  const dot = base.lastIndexOf('.')
  const stem = dot >= 0 ? base.slice(0, dot) : base
  const ext = dot >= 0 ? base.slice(dot) : ''
  return `${stem}_pre-refine_${ts}${ext}`
}

export function refineSnapshotRelPaths(featureId, families) {
  return [
    ...families.flatMap((family) => getSourceFamilyArtifactPaths(family, featureId)),
    `context/evidence_state_${featureId}.json`,
    `context/phase1_key_inventory_${featureId}.json`,
  ]
}

async function copyIfExists(from, to) {
  if (!(await fileExists(from))) return
  await copyFile(from, to)
}

export async function copyRefineSnapshots(runDir, featureId, families, ts) {
  for (const rel of refineSnapshotRelPaths(featureId, families)) {
    await copyIfExists(join(runDir, rel), join(runDir, snapshotFileName(rel, ts)))
  }
}

export async function restoreRefineSnapshots(runDir, featureId, families, ts) {
  for (const rel of refineSnapshotRelPaths(featureId, families)) {
    const snap = join(runDir, snapshotFileName(rel, ts))
    if (!(await fileExists(snap))) continue
    await copyFile(snap, join(runDir, rel))
  }
}
