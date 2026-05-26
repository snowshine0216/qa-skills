// I/O at edge: read plan_comparison.json, render the markdown report, write it atomically.
// Exit codes: 0 = success; 2 = malformed input.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomicSync } from '../../../../lib/json-io.mjs'
import { buildPlanComparisonReport } from './buildPlanComparisonReport.mjs'

export function applyPlanComparisonToFs({ findingsPath, runDir, labelA, labelB }) {
  let raw
  try {
    raw = JSON.parse(readFileSync(findingsPath, 'utf8'))
  } catch (err) {
    console.error(`Plan comparison: cannot parse ${findingsPath}: ${err.message}`)
    process.exitCode = 2
    return null
  }
  const generatedAt = new Date().toISOString()
  const report = buildPlanComparisonReport(raw, { labelA, labelB, generatedAt })
  const reportPath = join(runDir, 'plan_vs_plan_report.md')
  writeFileAtomicSync(reportPath, report)

  const missingAll = Array.isArray(raw.missing_scenarios) ? raw.missing_scenarios : []
  return {
    reportPath,
    counts: {
      missing: missingAll.filter(m => m.verdict === 'missing').length,
      partially_covered: missingAll.filter(m => m.verdict === 'partially_covered').length,
      already_covered: Array.isArray(raw.already_covered) ? raw.already_covered.length : 0,
      skipped: Array.isArray(raw.skipped_in_reference) ? raw.skipped_in_reference.length : 0,
    },
  }
}
