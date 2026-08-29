import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { buildQaPlanFeishuCard, describeArtifact, isPrimarySourceArtifact } from './qaPlanFeishuCardBuilder.mjs'
import { extractPromotedWarnFindings } from './promotedWarnFindings.mjs'

// Re-exported for backward compatibility — the pure card builder now lives
// in qaPlanFeishuCardBuilder.mjs (module decomposition batch 1b).
export { buildQaPlanFeishuCard }

// I/O: extract feature title from jira_issue artifact; falls back to featureId
export async function extractFeatureTitle(runDir, featureId) {
  const filePath = join(runDir, 'context', `jira_issue_${featureId}.md`)
  try {
    const content = await readFile(filePath, 'utf8')
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue
      if (trimmed.startsWith('# ')) return trimmed.slice(2).trim()
      const summaryMatch = trimmed.match(/^Summary:\s*(.+)/)
      if (summaryMatch) return summaryMatch[1].trim()
    }
  } catch {
    // file missing or unreadable
  }
  return featureId
}

// I/O: extract parent key from jira_related_issues artifact; returns null if not found
export async function extractParentKey(runDir, featureId) {
  const filePath = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
  try {
    const content = await readFile(filePath, 'utf8')
    const parentMatch = content.match(/\bParent[:\s]+([A-Z]+-\d+)/)
    if (parentMatch) return parentMatch[1]
  } catch {
    // file missing or unreadable
  }
  return null
}

// I/O: list primary source artifacts in context/ and map each to { path, description }
export async function extractArtifacts(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  try {
    const files = await readdir(contextDir)
    return files
      .filter((f) => isPrimarySourceArtifact(f) && (f.endsWith('.md') || f.endsWith('.json')))
      .sort()
      .map((f) => ({
        path: `context/${f}`,
        description: describeArtifact(f),
      }))
  } catch {
    return []
  }
}

// I/O: parse qa_plan_final.md to extract top-level coverage areas with highest priority
export async function extractCoverageAreas(runDir) {
  const filePath = join(runDir, 'qa_plan_final.md')
  try {
    const content = await readFile(filePath, 'utf8')
    const lines = content.split('\n')
    const areas = []
    let currentArea = null
    let currentPriority = 'P2'

    for (const line of lines) {
      // Top-level list item (single leading dash/bullet, no indentation)
      const topLevelMatch = line.match(/^[-*]\s+(.+)/)
      if (topLevelMatch) {
        if (currentArea) areas.push({ area: currentArea, priority: currentPriority })
        currentArea = topLevelMatch[1].replace(/<[^>]+>/g, '').trim()
        currentPriority = 'P2'
        continue
      }
      // Priority tag in any line under current area
      if (currentArea) {
        const p0 = line.match(/<P0>/)
        const p1 = line.match(/<P1>/)
        if (p0 && currentPriority !== 'P0') currentPriority = 'P0'
        else if (p1 && currentPriority === 'P2') currentPriority = 'P1'
      }
    }
    if (currentArea) areas.push({ area: currentArea, priority: currentPriority })
    return areas
  } catch {
    return []
  }
}

// I/O: read final_plan_summary to extract total scenario count
export async function extractScenarioCount(runDir, featureId) {
  const filePath = join(runDir, 'context', `final_plan_summary_${featureId}.md`)
  try {
    const content = await readFile(filePath, 'utf8')
    const match = content.match(/Total Scenarios[^\d]*(\d+)/)
    if (match) return parseInt(match[1], 10)
  } catch {
    // file missing or unreadable
  }
  return 0
}

async function readPlanText(runDir) {
  try {
    return await readFile(join(runDir, 'qa_plan_final.md'), 'utf8')
  } catch {
    return ''
  }
}

async function readRunGenerator(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  if (task?.generator) return task.generator
  const run = await readJson(join(runDir, 'run.json'), {})
  return run?.generator ?? null
}

export async function loadPromotedWarnFindings(runDir) {
  const planText = await readPlanText(runDir)
  const generator = await readRunGenerator(runDir)
  return extractPromotedWarnFindings({ planText, generator })
}

// I/O: orchestrate extraction and build full card for a completed run.
// Item 5.5: `pendingReview` is passed through unchanged — the caller (phase 7
// / notify.mjs) reads it once from task.json and threads it explicitly, this
// never re-derives it.
export async function buildQaPlanFeishuCardFromRunDir(issueKey, runDir, pendingReview = null) {
  const [featureTitle, parentKey, artifacts, coverageAreas, scenarioCount, warnFindings] = await Promise.all([
    extractFeatureTitle(runDir, issueKey),
    extractParentKey(runDir, issueKey),
    extractArtifacts(runDir, issueKey),
    extractCoverageAreas(runDir),
    extractScenarioCount(runDir, issueKey),
    loadPromotedWarnFindings(runDir),
  ])

  const topLevelCount = coverageAreas.length

  return buildQaPlanFeishuCard({
    issueKey,
    featureTitle,
    parentKey,
    artifacts,
    coverageAreas,
    scenarioCount,
    topLevelCount,
    phasesTotal: 7,
    pendingReview,
    warnFindings,
  })
}
