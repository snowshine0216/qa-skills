// skills/qa-artifact-map/scripts/lib/buildSummarizerManifest.mjs
//
// Pure: build the spawn manifest the orchestrator dispatches to
// qa-artifact-map-summarizer. Modeled directly on
// skills/qa-plan-gap-miner/scripts/lib/buildGapMinerManifest.mjs. No `model:`
// field — see CLAUDE.md "Spawn Subagent Pattern" (model lives in .agent.md).
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

export function buildSummarizerManifest({ issueKey, outputFile, prompt }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-artifact-map-summarizer',
        args: {
          label: `artifact-map-summary-${issueKey}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'json',
        },
      }),
    ],
  }
}
