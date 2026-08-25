// PURE: implementer spawn manifest for the author stage.
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { fillImplementerTask } from './fillImplementerTask.mjs'

export const AUTHOR_SPAWN_MANIFEST = 'spawn_manifest_author.json'
export const AUTHOR_SPAWN_RECEIPT = 'author_spawn_receipt.json'

export function authorReceiptPath(runDir) {
  return join(runDir, AUTHOR_SPAWN_RECEIPT)
}

export function buildAuthorManifest({ worktreePath, runDir } = {}) {
  const outputFile = authorReceiptPath(runDir)
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'implementer',
        args: {
          task: fillImplementerTask({ worktreePath }),
          label: 'author-wdio',
          mode: 'run',
          runtime: 'subagent',
          output_file: outputFile,
          dispatch_receipt_path: dispatchReceiptPath(outputFile),
        },
      }),
    ],
  }
}
