#!/usr/bin/env node

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'

const IMAGE_COMPARISON_AGENT = 'image-comparison-reviewer'

// Pure: build the LLM task prompt for a single job analysis
export function buildJobAnalysisPrompt(analysis) {
  const lines = [
    `Analyze this Jenkins CI job failure and classify it.`,
    ``,
    `Job: ${analysis.job}`,
    `Build: ${analysis.build}`,
    ``,
  ]

  if (analysis.consoleFailures?.length > 0) {
    lines.push('Console failures:')
    for (const f of analysis.consoleFailures) lines.push(`  - ${f}`)
    lines.push('')
  }

  if (analysis.imageComparison?.length > 0) {
    lines.push('Image comparison failures:')
    for (const ic of analysis.imageComparison) {
      lines.push(`  - Test: ${ic.testName}`)
      if (ic.pixelCount != null) lines.push(`    Pixels differ: ${ic.pixelCount}`)
      if (ic.consoleLines?.length > 0) lines.push(`    Console: ${ic.consoleLines[0]}`)
      lines.push(`    Pre-classified verdict: ${ic.verdict ?? 'unknown'} (${ic.reason ?? ''})`)
    }
    lines.push('')
  }

  if (analysis.imageArtifacts?.length > 0 && analysis.needsVisualInspection) {
    lines.push('Image artifacts available for visual inspection:')
    for (const a of analysis.imageArtifacts) {
      if (a.localPath) lines.push(`  - ${a.localPath} (${a.name})`)
    }
    lines.push('')
    lines.push('needsVisualInspection: true — please Read the image files above for visual analysis.')
    lines.push('')
  }

  lines.push(
    'Respond with ONLY a JSON object on a single line (no markdown, no explanation):',
    '{"verdict":"false_alarm|real_failure|update_baseline|unknown","reason":"one sentence explanation","image_description":"...","confidence":"high|medium|low"}'
  )

  return lines.join('\n')
}

// Pure: build spawn manifest from a list of analysis objects
export function buildManifest(runDir, analyses) {
  const requests = analyses.map((analysis, i) => {
    const label = `job${i + 1}`
    const jobSlug = analysis.job.replace(/\//g, '_')
    const outputFile = join(runDir, jobSlug, 'verdict.json')
    return buildDispatchRequest({
      ...(analysis.imageComparison?.length > 0 ? { agentName: IMAGE_COMPARISON_AGENT } : {}),
      args: {
        label,
        task: buildJobAnalysisPrompt(analysis),
        output_file: outputFile,
      },
    })
  })
  return { requests }
}

// I/O: read all analysis.json files from runDir subdirectories
function readAnalyses(runDir) {
  const analyses = []
  for (const entry of readdirSync(runDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const analysisPath = join(runDir, entry.name, 'analysis.json')
    try {
      const data = JSON.parse(readFileSync(analysisPath, 'utf8'))
      analyses.push(data)
    } catch {
      // Skip directories without analysis.json
    }
  }
  return analyses
}

if (isMainModule(import.meta.url)) {
  const runDir = process.argv[2]
  if (!runDir) {
    console.error('Usage: generate-manifest.mjs <runDir>')
    process.exit(1)
  }
  const analyses = readAnalyses(runDir)
  const manifest = buildManifest(runDir, analyses)
  process.stdout.write(JSON.stringify(manifest, null, 2))
}
