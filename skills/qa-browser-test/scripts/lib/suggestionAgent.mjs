// Glue: wrap the shared buildSuggestionManifest with qa-browser-test run-dir paths,
// emit the SPAWN_MANIFEST marker on stdout so run.sh pauses for orchestrator dispatch.

import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile, mkdir } from 'node:fs/promises'
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

// Pure: build a concise improvement-suggestion prompt that references the per-unit layout.
// Used when a full spawn manifest is not needed (e.g. inline agent calls or tests).
export function buildSuggestionPrompt({ runDir, costReportPath }) {
  return `You are the improvement-suggester for a qa-browser-test run.

## Inputs (read before writing suggestions)

- \`${costReportPath}\` — per-stage durations + token counts (JSON)
- \`${runDir}/final_report.md\` — human-readable run report
- \`${runDir}/objects_to_create.json\` — object manifest with status + errors[] per entry
- \`${runDir}/objects/<name>/result.json\` — Stage 5 per-object outcome files
- \`${runDir}/scenarios/<id>/result.json\` — per-scenario result files

## Required output

A numbered list of improvement suggestions (at most 10). Each entry is a level-2 heading
with Finding, Evidence, and Suggestion sub-fields.

- Prefer findings with a concrete metric.
- Flag any stage whose tokens_source is not_reported (category: prompt-quality).
`
}

export function buildSuggesterPrompt({ runId, costReportRelPath, finalReportRelPath, outputRelPath, skillName = 'qa-browser-test' }) {
  const manifest = buildSuggestionManifest({ skillName, runId, costReportRelPath, finalReportRelPath, outputRelPath })
  const baseTask = manifest.requests[0].openclaw.args.task
  return `${baseTask}\n\n${USAGE_REPORTING_INSTRUCTION}\n`
}

export function buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir, costReportAvailable = true }) {
  if (!strategyTestRunDir) throw new Error('buildSuggestionSpawnRequest: strategyTestRunDir is required')
  const manifest = buildSuggestionManifest({
    runId,
    costReportRelPath: costReportAvailable ? join(strategyTestRunDir, 'cost_report.json') : '(unavailable)',
    finalReportRelPath: 'final_report.md',
    outputRelPath: 'improvement_suggestions.md',
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath: join(runDir, 'improvement_suggestions.md'),
  }
}

export async function runSuggestionGeneration({ runId, runDir, strategyTestRunDir }) {
  const costReportPath = join(strategyTestRunDir, 'cost_report.json')
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir, costReportAvailable: existsSync(costReportPath) })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}
