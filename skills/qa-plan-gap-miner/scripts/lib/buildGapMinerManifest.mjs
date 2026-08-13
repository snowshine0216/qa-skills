// Pure: build the spawn manifest the orchestrator dispatches to qa-gap-analyzer.
// AC-P1-1. Subagent reads its prompt + writes a single gap_findings.json to outputFile.
// No `model:` field — see CLAUDE.md "Spawn Subagent Pattern" (model lives in .agent.md).
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

export function buildGapMinerManifest({ issueKey, outputFile, prompt }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-gap-analyzer',
        args: {
          label: `gap-miner-${issueKey}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'json',
        },
      }),
    ],
  }
}
