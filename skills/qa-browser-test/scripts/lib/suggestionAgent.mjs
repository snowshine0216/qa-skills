// Glue: wrap the shared buildSuggestionManifest with qa-browser-test run-dir paths,
// emit the SPAWN_MANIFEST marker on stdout so run.sh pauses for orchestrator dispatch.

import { join } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { buildSuggestionManifest } from '../../../../lib/cost-tracker/suggestionManifest.mjs'

export function buildSuggestionSpawnRequest({ runId, runDir }) {
  const manifest = buildSuggestionManifest({
    runId,
    runDir,
    costReportRelPath: 'cost_report.json',
    finalReportRelPath: 'final_report.md',
    lessonsRelPath: 'lessons_learned.md',
    outputRelPath: 'improvement_suggestions.md',
  })
  return {
    manifest,
    manifestPath: join(runDir, 'spawn_manifest_suggestion.json'),
    outputPath: join(runDir, 'improvement_suggestions.md'),
  }
}

export async function runSuggestionGeneration({ runId, runDir }) {
  const { manifest, manifestPath } = buildSuggestionSpawnRequest({ runId, runDir })
  await mkdir(runDir, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}
