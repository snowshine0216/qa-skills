// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'

export const USAGE_REPORTING_INSTRUCTION = `## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 \`## Usage\` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
\`\`\`

If a number is not available, record it as 0. Do not omit the section — the cost tracker relies on it to reconcile usage.`

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, lessonsLearnedPath, outputFile,
}) {
  const counts = `Total: ${summary.total}\nPass: ${summary.pass}\nFail: ${summary.fail}\nBlocked: ${summary.blocked}`
  const perScenarioRows = scenarioResults
    .map(r => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons_out || [])
        .map(l => typeof l === 'string' ? `    - ${l}` : `    - ${l.summary || ''}`)
        .join('\n')
      return [
        `### ${r.scenario_id} — ${r.status.toUpperCase()} (${r.steps_pass}/${r.steps_total} steps)`,
        r.knowledge_required ? `  - Knowledge required: ${r.knowledge_required}` : '',
        obsList ? `  - Observations:\n${obsList}` : '',
        lessons ? `  - Lessons:\n${lessons}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk under ${runDir})

- \`task.json\` — workflow state including the per-scenario status array
- \`run.json\` — run metadata (start time, spawn history)
- \`lessons_learned.md\` — read this if you need richer narrative: ${lessonsLearnedPath}
- \`scenario_result_scenario-NN.json\` (one per scenario) — authoritative per-scenario data
- \`screenshots/<scenario-id>/\` — referenceable screenshots

## Required output (write to ${outputFile} via the Write tool)

A single markdown document with this structure:

\`\`\`
# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>

## Pass / Fail / Blocked Matrix
| # | Scenario | Priority | Status | Steps | Notes |
|---|----------|----------|--------|-------|-------|
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

## Aggregated Product Findings
(group lessons_out across scenarios into 3-7 top-level findings; deduplicate)

## Lessons for Future Runs
(operational lessons that should land in the wiki — see also strategy-knowledge)

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)
\`\`\`

## Per-scenario raw input (use as ground truth)

${perScenarioRows}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one (e.g. "iframe locale isolation" was the cause of multiple fails).
- Cite screenshot paths as relative paths (\`screenshots/<scenario-id>/<file>.png\`).
- Keep section bodies concise (~3-6 lines each); the appendix is the per-scenario detail block.
- Do not hallucinate metadata — read the inputs.

${USAGE_REPORTING_INSTRUCTION}
`
}

export function buildFinalReportManifest(runDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-run-summarizer',
          args: {
            label: 'final-report',
            task: prompt,
            output_file: join(runDir, 'final_report.md'),
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
