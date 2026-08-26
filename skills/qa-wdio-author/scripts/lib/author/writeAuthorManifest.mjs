// I/O: persist spawn_manifest_author.json and the prompt sidecar under work/.
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { authorManifestPath, authorPromptPath } from './artifactPaths.mjs'
import { buildAuthorManifest } from './buildAuthorManifest.mjs'

export { authorManifestPath, authorPromptPath }

export async function writeAuthorManifest({
  worktreePath, runDir, feature, contract, qaPlanPath,
} = {}) {
  const manifest = buildAuthorManifest({
    worktreePath, runDir, feature, contract, qaPlanPath,
  })
  const path = authorManifestPath(runDir)
  await writeJsonAtomic(path, manifest)
  await writeFileAtomic(authorPromptPath(runDir), dispatchOf(manifest.requests[0]).args.task)
  return { path, manifest }
}
