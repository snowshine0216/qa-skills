// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir, costReportAvailable = true,
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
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

  const costReportLines = costReportAvailable
    ? `- \`${strategyTestRunDir}/cost_report.json\` — strategy-test consolidated cost / finding report\n- \`${strategyTestRunDir}/cost_report.md\` — human-readable cost summary`
    : `- (cost_report.json unavailable — knowledge_save was skipped)`

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenario_result_scenario-NN.json\` (one per scenario) under ${runDir} — authoritative per-scenario data
- \`screenshots/<scenario-id>/\` under ${runDir} — referenceable screenshots
${costReportLines}

## Required output (write to ${outputFile} via the Write tool)

# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>

## Pass / Fail / Blocked Matrix
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Per-scenario raw input (use as ground truth)

${perScenarioRows}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one.
- Cite screenshot paths as relative paths.
- Keep section bodies concise (~3-6 lines each).
- Do not hallucinate metadata — read the inputs.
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
