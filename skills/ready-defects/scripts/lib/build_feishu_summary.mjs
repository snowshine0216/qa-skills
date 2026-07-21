#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

const isMain = isMainModule(import.meta.url)

// Pure: compute risk distribution
export const computeRiskCounts = (defects) => {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 }
  for (const d of Object.values(defects)) {
    const level = (d.risk_level ?? 'unknown').toLowerCase()
    counts[level] = (counts[level] ?? 0) + 1
  }
  return counts
}

// Pure: find the highest risk level present
export const topRisk = (counts) => {
  for (const level of ['critical', 'high', 'medium', 'low']) {
    if (counts[level] > 0) return level
  }
  return 'unknown'
}

// Pure: build plain text summary
export const buildTextSummary = (task, reportPath) => {
  const runKey = task.run_key ?? ''
  const total = task.total_defects ?? 0
  const completed = task.completed_defects ?? 0
  const failed = (task.failed_defects ?? []).length
  const skipped = total - completed - failed
  const riskCounts = computeRiskCounts(task.defects ?? {})
  const top = topRisk(riskCounts)

  const riskLine = [
    riskCounts.critical > 0 ? `${riskCounts.critical} CRITICAL` : null,
    riskCounts.high > 0 ? `${riskCounts.high} HIGH` : null,
    riskCounts.medium > 0 ? `${riskCounts.medium} MEDIUM` : null,
    riskCounts.low > 0 ? `${riskCounts.low} LOW` : null,
  ].filter(Boolean).join(', ') || 'none'

  return [
    `📋 Ready Defect Analysis [${runKey}]`,
    `Defects: ${completed} analyzed | ${skipped > 0 ? `${skipped} cached | ` : ''}${failed > 0 ? `${failed} failed | ` : ''}${total} total`,
    `Risk: ${riskLine}`,
    `Top risk: ${top.toUpperCase()}`,
    `Report: ${reportPath ?? ''}`,
  ].join('\n')
}

if (isMain) {
  const RUN_DIR = process.argv[2]
  const MODE = process.argv[3] // --text or --card

  if (!RUN_DIR) {
    console.error('Usage: build_feishu_summary.mjs <run_dir> [--text|--card]')
    process.exit(1)
  }

  const taskJson = JSON.parse(readFileSync(join(RUN_DIR, 'task.json'), 'utf8'))
  const reportPath = join(RUN_DIR, `${taskJson.run_key}_AGGREGATE_REPORT.md`)

  if (MODE === '--text' || !MODE) {
    process.stdout.write(buildTextSummary(taskJson, reportPath) + '\n')
    process.exit(0)
  }

  if (MODE === '--card') {
    const defects = Object.values(taskJson.defects ?? {})
      .filter((d) => d.analysis_status === 'completed')
      .map((d) => ({ issueKey: d.key, summary: d.summary, status: d.status }))

    const riskCounts = computeRiskCounts(taskJson.defects ?? {})
    const top = topRisk(riskCounts)
    const priorityMap = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', unknown: 'Medium' }

    process.stdout.write(JSON.stringify({
      defects,
      priority: priorityMap[top] ?? 'Medium',
      runKey: taskJson.run_key,
      reportPath,
    }) + '\n')
    process.exit(0)
  }

  console.error(`Unknown mode: ${MODE}`)
  process.exit(1)
}
