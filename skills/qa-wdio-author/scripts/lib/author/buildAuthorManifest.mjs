// PURE: implementer spawn manifest for the author stage.
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { contractPath, sourceInventoryPath } from '../contract/paths.mjs'
import { bindMapDest } from '../bind/confirmBind.mjs'
import {
  AUTHOR_SPAWN_MANIFEST,
  AUTHOR_SPAWN_RECEIPT,
  authorCoverageReceiptPath,
  authorReceiptPath,
} from './artifactPaths.mjs'
import { fillImplementerTask } from './fillImplementerTask.mjs'
import { reuseEvidencePath } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'

export { AUTHOR_SPAWN_MANIFEST, AUTHOR_SPAWN_RECEIPT, authorReceiptPath }

export function buildAuthorManifest({
  worktreePath, runDir, feature, contract, qaPlanPath,
} = {}) {
  const outputFile = authorReceiptPath(runDir)
  const taskText = fillImplementerTask({
    worktreePath,
    feature,
    contract,
    qaPlanPath,
    inventoryPath: sourceInventoryPath(runDir),
    reuseEvidencePath: reuseEvidencePath(runDir),
    contractPath: contractPath(runDir),
    receiptPath: outputFile,
    coverageReceiptPath: authorCoverageReceiptPath(runDir),
    bindMapPath: bindMapDest(runDir),
  })
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'implementer',
        args: {
          task: taskText,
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
