// Pure: build the spawn manifest the orchestrator dispatches to qa-plan-comparator.
// No `model:` field — see CLAUDE.md "Spawn Subagent Pattern" (model lives in .agent.md).
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'

export function buildPlanComparatorManifest({ label, outputFile, prompt }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'qa-plan-comparator',
        args: {
          label: `plan-compare-${label}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'json',
        },
      }),
    ],
  }
}
