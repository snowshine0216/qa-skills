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

export function plannerAgentLabel(round = 1) {
  const value = Number(round)
  const n = Number.isFinite(value) && value > 0 ? Math.trunc(value) : 1
  return `analyze-wdio-r${n}`
}

export function buildPlannerManifest({ runDir, taskText, outputFile, round = 1 } = {}) {
  const dest = outputFile || contractDraftPath(runDir)
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-wdio-planner',
        args: {
          task: taskText,
          label: plannerAgentLabel(round),
          mode: 'run',
          runtime: 'subagent',
          output_file: dest,
          dispatch_receipt_path: dispatchReceiptPath(dest),
        },
      }),
    ],
  }
}
