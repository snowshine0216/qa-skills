// I/O: persist spawn_manifest_author.json and the prompt sidecar under work/.
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { promptSidecarPath } from '../../../../../lib/run-trace/llm.mjs'
import {
  authorManifestPath,
  authorPromptPath,
  authorReceiptPath,
} from './artifactPaths.mjs'
import { buildAuthorManifest } from './buildAuthorManifest.mjs'

export { authorManifestPath, authorPromptPath }

async function writeProtocolPrompt(outputFile, taskText) {
  try {
    await writeFileAtomic(promptSidecarPath(outputFile), taskText)
    return { written: true, reason: null }
  } catch (error) {
    return { written: false, reason: `${error.name}: ${error.message}` }
  }
}

export async function writeAuthorManifest({
  worktreePath, runDir, feature, contract, qaPlanPath,
} = {}) {
  const manifest = buildAuthorManifest({
    worktreePath, runDir, feature, contract, qaPlanPath,
  })
  const path = authorManifestPath(runDir)
  await writeJsonAtomic(path, manifest)
  const taskText = dispatchOf(manifest.requests[0]).args.task
  await writeFileAtomic(authorPromptPath(runDir), taskText)
  const protocol = await writeProtocolPrompt(authorReceiptPath(runDir), taskText)
  return {
    path,
    manifest,
    promptWritten: protocol.written,
    promptReason: protocol.reason,
  }
}
