// Glue: wrap the shared buildSuggestionManifest with qa-browser-test run-dir paths,
// emit the SPAWN_MANIFEST marker on stdout so run.sh pauses for orchestrator dispatch.

import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile, mkdir } from 'node:fs/promises'
import { buildSuggestionManifest } from '../../../../../lib/cost-tracker/suggestionManifest.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

// Pure: build a concise improvement-suggestion prompt that references the per-unit layout.
// Used when a full spawn manifest is not needed (e.g. inline agent calls or tests).
export function buildSuggestionPrompt({ runDir, costReportPath }) {
  return `You are the improvement-suggester for a qa-browser-test run.

## Inputs (read before writing suggestions)

- \`${costReportPath}\` — QBT admitted cost snapshot (primary)
- \`${runDir}/run_usage.json\` — canonical run usage ledger
- \`${runDir}/final_report.md\` — admission-filtered human-readable run report; do not re-read mutable per-unit result files

## Required output

A numbered list of improvement suggestions (at most 10). Each entry is a level-2 heading
with Finding, Evidence, and Suggestion sub-fields. Distinguish Observation, Inference, and Unknown.

- Prefer findings with a concrete metric.
- Do not treat N/A or skipped-object-creation rows as not_reported prompt-quality failures.
`
}

export function buildSuggesterPrompt({ runId, costReportRelPath, finalReportRelPath, outputRelPath, skillName = 'qa-browser-test' }) {
  const manifest = buildSuggestionManifest({ skillName, runId, costReportRelPath, finalReportRelPath, outputRelPath })
  const baseTask = dispatchOf(manifest.requests[0]).args.task
  return `${baseTask}\n\n${USAGE_REPORTING_INSTRUCTION}\n`
}

export function buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir, costReportAvailable = true }) {
  if (!strategyTestRunDir) throw new Error('buildSuggestionSpawnRequest: strategyTestRunDir is required')
  const finalReportPath = join(runDir, 'final_report.md')
  const outputPath = join(runDir, 'improvement_suggestions.md')
  const manifest = buildSuggestionManifest({
    runId,
    costReportRelPath: costReportAvailable ? join(runDir, 'cost_report.json') : '(unavailable)',
    runUsageRelPath: join(runDir, 'run_usage.json'),
    finalReportRelPath: finalReportPath,
    outputRelPath: outputPath,
    nestedCostReportRelPath: join(strategyTestRunDir, 'cost_report.json'),
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath,
  }
}

export async function runSuggestionGeneration({ runId, runDir, strategyTestRunDir }) {
  const costReportPath = join(runDir, 'cost_report.json')
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({
    runId, runDir, strategyTestRunDir, costReportAvailable: existsSync(costReportPath),
  })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath }
}
