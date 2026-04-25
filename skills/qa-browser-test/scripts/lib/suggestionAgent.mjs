// Glue: wrap the shared buildSuggestionManifest with qa-browser-test run-dir paths,
// emit the SPAWN_MANIFEST marker on stdout so run.sh pauses for orchestrator dispatch.

import { join } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export function buildSuggesterPrompt({ runId, costReportRelPath, finalReportRelPath, lessonsRelPath, outputRelPath, skillName = 'qa-browser-test' }) {
  const manifest = buildSuggestionManifest({ skillName, runId, costReportRelPath, finalReportRelPath, lessonsRelPath, outputRelPath })
  const baseTask = manifest.requests[0].openclaw.args.task
  return `${baseTask}\n\n${USAGE_REPORTING_INSTRUCTION}\n`
}

export function buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir }) {
  if (!strategyTestRunDir) throw new Error('buildSuggestionSpawnRequest: strategyTestRunDir is required')
  const manifest = buildSuggestionManifest({
    runId,
    costReportRelPath: join(strategyTestRunDir, 'cost_report.json'),
    finalReportRelPath: 'final_report.md',
    lessonsRelPath: '',
    outputRelPath: 'improvement_suggestions.md',
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath: join(runDir, 'improvement_suggestions.md'),
  }
}

export async function runSuggestionGeneration({ runId, runDir, strategyTestRunDir }) {
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({ runId, runDir, strategyTestRunDir })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}
