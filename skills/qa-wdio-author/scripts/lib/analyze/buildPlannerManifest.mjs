import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { contractDraftPath } from '../contract/paths.mjs'

export const PLANNER_SPAWN_MANIFEST = 'spawn_manifest_analyze.json'

export function plannerManifestPath(runDir) {
  return join(runDir, PLANNER_SPAWN_MANIFEST)
}

export function plannerPromptSidecarPath(outputFile) {
  return `${outputFile}.prompt.txt`
}

export function buildPlannerManifest({ runDir, taskText, outputFile } = {}) {
  const dest = outputFile || contractDraftPath(runDir)
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-wdio-planner',
        args: {
          task: taskText,
          label: 'analyze-wdio',
          mode: 'run',
          runtime: 'subagent',
          output_file: dest,
          dispatch_receipt_path: dispatchReceiptPath(dest),
        },
      }),
    ],
  }
}
