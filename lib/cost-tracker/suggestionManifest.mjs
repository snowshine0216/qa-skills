// Pure: build a spawn manifest for the improvement-suggester agent.
// The agent reads the admitted QBT cost snapshot + final_report.md and
// writes improvement_suggestions.md in the canonical schema (see design spec).

import { buildDispatchRequest } from '../dispatchEnvelope.mjs'

function primaryInputLines({ costReportRelPath, runUsageRelPath, finalReportRelPath }) {
  return [
    `- \`${costReportRelPath}\` — QBT admitted cost snapshot (primary; durations, tokens, occupied_intervals)`,
    runUsageRelPath
      ? `- \`${runUsageRelPath}\` — canonical run usage ledger (measured vs estimated vs N/A)`
      : '',
    `- \`${finalReportRelPath}\` — human-readable run report`,
  ].filter(Boolean).join('\n')
}

function nestedInputLine(nestedCostReportRelPath) {
  if (!nestedCostReportRelPath) return ''
  return `- \`${nestedCostReportRelPath}\` — nested strategy-test / knowledge-session cost (secondary; not billed browser time)`
}

function rankingRules() {
  return `## Ranking rules

- At most 10 suggestions.
- Prefer findings with a concrete metric (stage X took N ms; stage Y missed usage).
- Each suggestion MUST distinguish **Observation** (measured in the snapshot), **Inference**, and **Unknown**.
- Do not mark token/dollar savings \`significant\` unless the snapshot has measured (not estimated) usage AND the runtime/model provenance is attested. Character-count estimates are not billed tokens.
- Occupied-interval union is an orchestrator envelope, not billed browser time.
- Do not treat N/A or skipped-object-creation rows as \`not_reported\` prompt-quality failures.
- Do not claim cache hits/misses from hardcoded zeros.`
}

export function buildSuggestionManifest({
  skillName = 'qa-browser-test', runId, costReportRelPath, runUsageRelPath,
  finalReportRelPath, outputRelPath, nestedCostReportRelPath,
}) {
  const nested = nestedInputLine(nestedCostReportRelPath)
  const task = `You are the improvement-suggester for ${skillName} run ${runId}.

## Inputs (read these before writing)

${primaryInputLines({ costReportRelPath, runUsageRelPath, finalReportRelPath })}
${nested}

## Required output (write to ${outputRelPath})

A numbered list of improvement suggestions. Each entry is a level-2 heading:

\`\`\`
## 1. <short, imperative title>

<!-- suggestion-meta
category: <performance|reliability|prompt-quality|knowledge|infra>
severity: <minor|significant>
suggested_issue_title: <GitHub issue title, max 70 chars>
-->

**Finding:** <what the data shows>
**Evidence:** <cite specific cost_report rows / log lines>
**Suggestion:** <concrete action the team could take>
**Observation / Inference / Unknown:** <one of these, with the snapshot fact that supports it>
\`\`\`

${rankingRules()}

## Usage reporting

At the very end of your output, append your own \`## Usage\` block with token counts.`
  return {
    requests: [
      buildDispatchRequest({
        agentName: 'improvement-suggester',
        args: {
          label: 'improvement-suggester',
          task,
          output_file: outputRelPath,
          output_format: 'markdown',
        },
      }),
    ],
  }
}
