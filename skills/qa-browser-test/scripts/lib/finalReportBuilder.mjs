// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'
import { ERROR_CODES } from './errorCodes.mjs'

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir, costReportAvailable = true, findingsSection = '',
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
  const counts = `Total: ${summary.total}\nPass: ${summary.pass}\nFail: ${summary.fail}\nBlocked: ${summary.blocked}`
  const perScenarioRows = scenarioResults
    .map(r => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons || [])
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

  const phaseEventsPath = join(runDir, 'events.jsonl')
  const runUsagePath = join(runDir, 'run_usage.json')
  const strategyTestCostReport = join(strategyTestRunDir, 'cost_report.json')

  const costReportEntry = costReportAvailable
    ? `- \`${strategyTestCostReport}\` — strategy-test consolidated cost / finding report\n- \`${strategyTestRunDir}/cost_report.md\` — human-readable cost summary`
    : `- (cost_report.json unavailable — knowledge_save was skipped; use events.jsonl + run_usage.json only)`

  const costReportRef = costReportAvailable
    ? `- (see strategy-test cost report above for consolidated totals)`
    : `- (strategy-test cost report not available — use events.jsonl + run_usage.json as the authoritative total)`

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenarios/<scenario-id>/result.json\` (one per scenario) under ${runDir} — authoritative per-scenario data
- \`scenarios/<scenario-id>/screenshots/\` — referenceable screenshots
- \`objects/<name>/result.json\` — Stage 5 object outcomes (status, location, errors[])
- \`objects_to_create.json\` — entries carry status + errors[] mirrored from the result files
${costReportEntry}

## Cost-tracking inputs

Use these to populate the Cost Summary section:

- \`${phaseEventsPath}\` — phase-level cost events (one JSON line per phase completion)
- \`${runUsagePath}\` — aggregated run-level usage (token counts, cost totals)
- Per-stage candidate usage files (check each scenario dir for): \`test_progress.md\`, \`review_result.md\`
${costReportRef}

To compute cost totals, call \`collectUsageReportsWithFallback\` on the per-stage files, then call \`aggregateEvents\` on \`${phaseEventsPath}\` to reconcile phase-level costs. Prefer \`run_usage.json\` as the authoritative total when available.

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

Group failures by the canonical \`errors[].code\` value from each scenario's result.json.
The canonical error-code enum is: ${ERROR_CODES.join(', ')}.
Emit one sub-group per code that appears; within each sub-group list the affected scenarios.
If a scenario has no errors[] use code OTHER. Do NOT invent groupings outside this enum.

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

When describing product gaps, reference the canonical error code bucket (${ERROR_CODES.join(', ')}) for each finding so readers can trace back to the raw failures.

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Per-Object Outcomes

(For every object in objects_to_create.json with status partial or failed, list:
 the object name, status, the count of errors[], and a one-line summary of the most
 severe error. If all objects are status:created, emit "All Stage 5 objects created
 cleanly." instead.)

## Cost Summary

> Token counts are estimated from prompt + response character length (≈4 chars/token, Anthropic's published rule-of-thumb). USD cost is a back-of-envelope estimate using public per-model rates; treat all numbers as ±30%. Cache columns (cache_read, cache_creation) read 0 because they are not estimable from text — leave them blank or 0 in the table.

(total tokens used, total cost in USD broken down by phase. Render the per-phase table with columns: Stage | Attempt | Duration | Input tok | Output tok | Cache read | Cache creation | Total | **USD est.** | Source. Sources from run_usage.json + events.jsonl + strategy-test cost_report.json.)

## Per-scenario raw input (use as ground truth)

${perScenarioRows}
${findingsSection ? `\n## Findings captured\n\n${findingsSection}\n` : ''}
## Product Defects (report-only)

If \`product_defects_triage.json\` exists in ${runDir}, add a **Product Defects** section listing
each deduped defect: severity, title, observed vs expected, evidence pointers, occurrences.
These are **report-only** — do NOT file issues from this report; they are surfaced for visibility only.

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
