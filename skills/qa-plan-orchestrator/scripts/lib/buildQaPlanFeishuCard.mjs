import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { buildCapabilityPendingReviewNoticeText } from './capabilityPendingReviewNotice.mjs'

const ARTIFACT_DESCRIPTIONS = {
  jira_issue: 'Full Jira detail + child issues',
  jira_related_issues: 'Linked parent and child issues',
  confluence_design: 'Confluence design specification',
  github_diff: 'GitHub code diff',
  github_traceability: 'GitHub traceability map',
  figma_metadata: 'Figma design metadata',
  deep_research_tavily: 'Tavily deep research synthesis',
  deep_research_confluence: 'Confluence deep research synthesis',
  supporting_issue_summary: 'Supporting issue context summary',
  supporting_issue_relation_map: 'Supporting issue relation map',
  knowledge_pack_summary: 'Knowledge pack summary',
  knowledge_pack_retrieval: 'Knowledge pack retrieval results',
  coverage_ledger: 'Coverage ledger candidates',
  final_plan_summary: 'Final QA plan summary',
}

// Pure: build artifact description from filename
function describeArtifact(filename) {
  const name = filename.replace(/\.md$/, '').replace(/\.json$/, '')
  for (const [prefix, description] of Object.entries(ARTIFACT_DESCRIPTIONS)) {
    if (name.startsWith(prefix)) return description
  }
  return name
}

// Pure: determine if a context file is a primary source artifact
function isPrimarySourceArtifact(filename) {
  const primaryPrefixes = [
    'jira_issue_',
    'jira_related_issues_',
    'confluence_design_',
    'github_diff_',
    'github_traceability_',
    'figma_metadata_',
    'deep_research_',
  ]
  return primaryPrefixes.some((prefix) => filename.startsWith(prefix))
}

// Item 5.5: a dedicated warning `div` element — never dependent on the
// footer note or any other element happening to mention it.
function buildPendingReviewElements(pendingReview, issueKey) {
  if (!pendingReview) return []
  return [
    { tag: 'hr' },
    { tag: 'div', text: { tag: 'lark_md', content: `⚠️ **Pending Capability Review**: ${buildCapabilityPendingReviewNoticeText(pendingReview, issueKey)}` } },
  ]
}

// Pure: build the Feishu interactive card JSON
export function buildQaPlanFeishuCard({
  issueKey,
  featureTitle,
  parentKey,
  artifacts,
  coverageAreas,
  scenarioCount,
  topLevelCount,
  phasesTotal = 7,
  pendingReview = null,
}) {
  const artifactRows = artifacts.map(({ path, description }) => ({
    tag: 'div',
    fields: [
      { is_short: true, text: { tag: 'lark_md', content: path } },
      { is_short: true, text: { tag: 'lark_md', content: description } },
    ],
  }))

  const coverageRows = coverageAreas.map(({ area, priority }) => ({
    tag: 'div',
    fields: [
      { is_short: true, text: { tag: 'lark_md', content: area } },
      { is_short: true, text: { tag: 'lark_md', content: priority } },
    ],
  }))

  return {
    header: {
      title: { tag: 'plain_text', content: `QA Plan Complete — ${issueKey}` },
      template: 'green',
    },
    elements: [
      { tag: 'div', text: { tag: 'lark_md', content: `✅ All ${phasesTotal} phases done. Here's the summary:` } },
      { tag: 'hr' },
      { tag: 'div', fields: [
        { is_short: false, text: { tag: 'lark_md', content: `**Feature**: ${featureTitle}` } },
      ]},
      { tag: 'div', fields: [
        { is_short: true, text: { tag: 'lark_md', content: `**Jira**: ${issueKey}` } },
        { is_short: true, text: { tag: 'lark_md', content: `**Parent**: ${parentKey || '—'}` } },
      ]},
      { tag: 'hr' },
      { tag: 'div', text: { tag: 'lark_md', content: `📁 **Artifacts saved**:` } },
      { tag: 'div', fields: [
        { is_short: true, text: { tag: 'lark_md', content: '**File**' } },
        { is_short: true, text: { tag: 'lark_md', content: '**Description**' } },
      ]},
      ...artifactRows,
      { tag: 'hr' },
      { tag: 'div', text: { tag: 'lark_md', content: `📋 **QA Plan Coverage**:` } },
      { tag: 'div', fields: [
        { is_short: true, text: { tag: 'lark_md', content: '**Area**' } },
        { is_short: true, text: { tag: 'lark_md', content: '**Priority**' } },
      ]},
      ...coverageRows,
      ...buildPendingReviewElements(pendingReview, issueKey),
      { tag: 'note', elements: [{ tag: 'plain_text', content: `~${scenarioCount} scenarios across ${topLevelCount} top-level categories` }] },
    ],
  }
}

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

// I/O: orchestrate extraction and build full card for a completed run.
// Item 5.5: `pendingReview` is passed through unchanged — the caller (phase 7
// / notify.mjs) reads it once from task.json and threads it explicitly, this
// never re-derives it.
export async function buildQaPlanFeishuCardFromRunDir(issueKey, runDir, pendingReview = null) {
  const [featureTitle, parentKey, artifacts, coverageAreas, scenarioCount] = await Promise.all([
    extractFeatureTitle(runDir, issueKey),
    extractParentKey(runDir, issueKey),
    extractArtifacts(runDir, issueKey),
    extractCoverageAreas(runDir),
    extractScenarioCount(runDir, issueKey),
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
  })
}
