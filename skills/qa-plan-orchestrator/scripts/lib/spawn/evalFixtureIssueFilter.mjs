// Eval-fixture Jira-issue-type filter — moved out of runPhase.mjs (batch-8,
// spawn/CLI domain seam). Used by spawnPhase1Agents (via
// rewritePhase1JiraRelatedIssuesArtifact, below) to strip excluded issue
// types (e.g. Defect, under EVAL_FIXTURE_MODE=1) from the phase-1 Jira
// related-issues artifact before phase1 finishes. applyEvalFixtureIssueFilter
// is part of runPhase.mjs's public export surface — re-exported there
// (facade).
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { parseExcludedIssueTypes } from '../workflowState/runtimeInputNormalization.mjs'

const DEFECT_SECTION_RE = /\bopen defects?\b|\bdefects?\b|\bbugs?\b/i
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

function buildExcludedIssueTypeSet(env = process.env) {
  const configured = parseExcludedIssueTypes(env.EVAL_EXCLUDE_ISSUE_TYPES)
  const excluded = configured.length > 0
    ? configured
    : (String(env.EVAL_FIXTURE_MODE || '').trim() === '1' ? ['Defect'] : [])
  return new Set(excluded.map((issueType) => issueType.toLowerCase()))
}

function isExcludedIssueBullet(line, excludedIssueTypes) {
  const match = line.match(/\bissuetype\s*:\s*([^|\n]+)/i)
  if (!match) return false
  return excludedIssueTypes.has(match[1].trim().toLowerCase())
}

function isExcludedIssueTableRow(line, excludedIssueTypes) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return false
  const cells = trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
  const lowerCells = cells.map((cell) => cell.toLowerCase())
  const hasIssueKey = cells.some((cell) => ISSUE_KEY_RE.test(cell))
  return hasIssueKey && lowerCells.some((cell) => excludedIssueTypes.has(cell))
}

export function applyEvalFixtureIssueFilter(content, env = process.env) {
  const excludedIssueTypes = buildExcludedIssueTypeSet(env)
  if (String(env.EVAL_FIXTURE_MODE || '').trim() !== '1' || !excludedIssueTypes.has('defect')) {
    return content
  }

  let skipSection = false
  return content
    .split('\n')
    .filter((line) => {
      const sectionMatch = line.match(/^##\s+(.+)$/)
      if (sectionMatch) {
        skipSection = DEFECT_SECTION_RE.test(sectionMatch[1].trim())
        return !skipSection
      }
      if (skipSection) return false
      if (isExcludedIssueBullet(line, excludedIssueTypes)) return false
      if (isExcludedIssueTableRow(line, excludedIssueTypes)) return false
      return true
    })
    .join('\n')
}

export async function rewritePhase1JiraRelatedIssuesArtifact(featureId, runDir, env = process.env) {
  const jiraRelatedPath = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
  if (!(await fileExists(jiraRelatedPath))) return
  const originalContent = await readFile(jiraRelatedPath, 'utf8')
  const filteredContent = applyEvalFixtureIssueFilter(originalContent, env)
  if (filteredContent === originalContent) return
  await writeFile(jiraRelatedPath, filteredContent, 'utf8')
}
