// I/O: persist spawn_manifest_author.json in the run dir.
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { AUTHOR_SPAWN_MANIFEST, buildAuthorManifest } from './buildAuthorManifest.mjs'

export function authorManifestPath(runDir) {
  return join(runDir, AUTHOR_SPAWN_MANIFEST)
}

export async function writeAuthorManifest({ worktreePath, runDir } = {}) {
  const manifest = buildAuthorManifest({ worktreePath, runDir })
  const path = authorManifestPath(runDir)
  await writeJsonAtomic(path, manifest)
  return { path, manifest }
}
