#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

const isMain = isMainModule(import.meta.url)

// Pure: risk level sort order (lower = higher priority)
export const RISK_ORDER = { critical: 0, high: 1, medium: 2, low: 3, unknown: 4 }
export const riskRank = (level) => RISK_ORDER[(level ?? 'unknown').toLowerCase()] ?? 4

// Pure: extract a section from a markdown document by heading text
export const extractSection = (markdown, heading) => {
  const lines = markdown.split('\n')
  const headingPattern = new RegExp(`^#{1,3}\\s+.*${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
  let inSection = false
  let sectionLevel = 0
  const sectionLines = []

  for (const line of lines) {
    if (headingPattern.test(line)) {
      inSection = true
      sectionLevel = (line.match(/^(#+)/)?.[1] ?? '').length
      continue
    }
    if (inSection) {
      const levelMatch = line.match(/^(#+)\s/)
      if (levelMatch && levelMatch[1].length <= sectionLevel) break
      sectionLines.push(line)
    }
  }

  return sectionLines.join('\n').trim()
}

// Pure: format priority label with emoji
const priorityLabel = (p) => {
  const map = { Critical: '🔴', High: '🟠', Medium: '🟡', Low: '🟢' }
  return `${map[p] ?? '⚪'} ${p ?? 'Unknown'}`
}

// Pure: format risk level
const riskLabel = (r) => {
  const map = { critical: '🔴 CRITICAL', high: '🟠 HIGH', medium: '🟡 MEDIUM', low: '🟢 LOW' }
  return map[(r ?? '').toLowerCase()] ?? `⚪ ${r ?? 'unknown'}`
}

if (!isMain) {
  // module imported for testing — stop here
} else {

const RUN_DIR = process.argv[2]
const RUN_KEY = process.argv[3]
const REPO_ROOT = process.argv[4]

if (!RUN_DIR || !RUN_KEY || !REPO_ROOT) {
  console.error('Usage: build_aggregate_report.mjs <run_dir> <run_key> <repo_root>')
  process.exit(1)
}

const taskJson = JSON.parse(readFileSync(join(RUN_DIR, 'task.json'), 'utf8'))
const generatedAt = new Date().toISOString()

// Collect and sort defects by risk
const defects = Object.values(taskJson.defects ?? {})
  .filter((d) => d.analysis_status === 'completed' && d.testing_plan_path)
  .sort((a, b) => riskRank(a.risk_level) - riskRank(b.risk_level))

const failedDefects = Object.values(taskJson.defects ?? {})
  .filter((d) => d.analysis_status === 'failed')

const totalAnalyzed = defects.length
const totalFailed = failedDefects.length
const total = (taskJson.total_defects ?? 0)

// Build executive summary table
const summaryRows = defects.map((d) =>
  `| [${d.key}](${process.env.JIRA_BASE_URL ?? ''}/browse/${d.key}) | ${d.summary ?? ''} | ${priorityLabel(d.priority)} | ${riskLabel(d.risk_level)} | ${d.analysis_status === 'completed' ? '✅' : '❌'} |`
)

const executiveSummary = `
## Executive Summary

| Issue | Summary | Priority | Risk Level | Status |
|-------|---------|----------|------------|--------|
${summaryRows.join('\n')}

**Overall Highest Risk:** ${riskLabel(defects[0]?.risk_level ?? 'unknown')}
**Total Defects:** ${total} | **Analyzed:** ${totalAnalyzed} | **Failed:** ${totalFailed}
`.trim()

// Build per-defect sections
const defectSections = defects.map((d) => {
  let planContent = ''
  let fcSteps = ''
  let exploratory = ''
  let fcRiskSummary = ''

  if (d.testing_plan_path && existsSync(d.testing_plan_path)) {
    try {
      planContent = readFileSync(d.testing_plan_path, 'utf8')
      fcSteps = extractSection(planContent, 'Functional Coverage')
        || extractSection(planContent, 'Test Steps')
        || extractSection(planContent, 'Steps to Reproduce')
        || '_No functional coverage steps found in testing plan._'
      exploratory = extractSection(planContent, 'Exploratory Testing')
        || extractSection(planContent, 'Additional Testing')
        || '_No exploratory areas specified._'
    } catch {
      fcSteps = '_Could not read testing plan._'
      exploratory = '_Could not read testing plan._'
    }
  } else {
    fcSteps = '_Testing plan not available._'
    exploratory = '_Testing plan not available._'
  }

  if (d.handoff_path && existsSync(d.handoff_path)) {
    try {
      const handoff = JSON.parse(readFileSync(d.handoff_path, 'utf8'))
      const domains = (handoff.affected_domains ?? []).join(', ') || 'none'
      const fcCount = handoff.fc_steps_count ?? '?'
      fcRiskSummary = `- **Risk Level:** ${riskLabel(handoff.risk_level)}
- **FC Steps Count:** ${fcCount}
- **Exploratory Required:** ${handoff.exploratory_required ? 'Yes' : 'No'}
- **Affected Domains:** ${domains}`
    } catch {
      fcRiskSummary = `- **Risk Level:** ${riskLabel(d.risk_level)}`
    }
  } else {
    fcRiskSummary = `- **Risk Level:** ${riskLabel(d.risk_level)}`
  }

  return `
---

## ${d.key} — ${d.summary ?? ''}

> **Priority:** ${priorityLabel(d.priority)} | **Status:** ${d.status ?? ''} | **Risk:** ${riskLabel(d.risk_level)}

### What to Test (Exact Steps from Description)

${fcSteps}

### Additional Exploratory Areas

${exploratory}

### FC Risk Summary

${fcRiskSummary}
`.trim()
})

// Build appendix for failed defects
const appendix = failedDefects.length > 0
  ? `
---

## Appendix: Failed Analysis

| Issue | Summary | Reason |
|-------|---------|--------|
${failedDefects.map((d) => `| ${d.key} | ${d.summary ?? ''} | analysis failed — single-defects-analysis did not complete |`).join('\n')}
`.trim()
  : ''

// Assemble report
const report = `# Ready Defects — Testing Plan Aggregate

**Run Key:** ${RUN_KEY}
**Generated:** ${generatedAt}
**Query:** \`${taskJson.jql ?? ''}\`

${executiveSummary}

${defectSections.join('\n\n')}

${appendix}
`.trim()

process.stdout.write(report + '\n')

} // end isMain
