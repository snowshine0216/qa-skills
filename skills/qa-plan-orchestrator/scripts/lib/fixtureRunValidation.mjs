// Canonical source-run validation (Batch 4 extraction from generateFixture.mjs). Verifies a
// completed run directory is fit to become a fixture: phase 7 finished, eval-fixture
// provenance recorded, and (if present) related-issues context is free of Defect-issuetype
// noise the eval fixture is supposed to have excluded.
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const DEFECT_SECTION_RE = /\bopen defects?\b|\bdefects?\b|\bbugs?\b/i
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

async function fileExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

function isExcludedIssueBullet(line) {
  const match = line.match(/\bissuetype\s*:\s*([^|\n]+)/i)
  return match ? match[1].trim().toLowerCase() === 'defect' : false
}

function isExcludedIssueTableRow(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return false
  const cells = trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
  const lowerCells = cells.map((cell) => cell.toLowerCase())
  return cells.some((cell) => ISSUE_KEY_RE.test(cell)) && lowerCells.includes('defect')
}

function hasDefectIssueNoise(content) {
  let inDefectSection = false
  for (const line of content.split('\n')) {
    const sectionMatch = line.match(/^##\s+(.+)$/)
    if (sectionMatch) {
      inDefectSection = DEFECT_SECTION_RE.test(sectionMatch[1].trim())
      if (inDefectSection) return true
      continue
    }
    if (isExcludedIssueBullet(line) || isExcludedIssueTableRow(line)) return true
  }
  return false
}

export async function assertNonEmptyFile(path, label) {
  const content = await readFile(path, 'utf8').catch(() => null)
  if (content === null || content.trim() === '') {
    throw new Error(`${label} not found or empty: ${path}`)
  }
}

export async function assertCanonicalRunReady({ featureId, sourceRunDir }) {
  const taskPath = join(sourceRunDir, 'task.json')
  const runPath = join(sourceRunDir, 'run.json')
  const [task, run] = await Promise.all([readJson(taskPath), readJson(runPath)])

  if (task.current_phase !== 'phase_7_finalization' || task.overall_status !== 'completed' || !run.finalized_at) {
    throw new Error(`Canonical run is not complete: ${sourceRunDir}`)
  }

  const provenance = run.eval_fixture_provenance
  const excludedIssueTypes = Array.isArray(provenance?.excluded_issue_types) ? provenance.excluded_issue_types : []
  if (provenance?.eval_fixture_mode !== true || !excludedIssueTypes.includes('Defect')) {
    throw new Error(
      `Canonical run at ${sourceRunDir} is missing eval_fixture_provenance. ` +
      `Re-run: EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh ${featureId}`
    )
  }

  const relatedIssuesPath = join(sourceRunDir, 'context', `jira_related_issues_${featureId}.md`)
  if (!(await fileExists(relatedIssuesPath))) return
  const relatedIssuesContent = await readFile(relatedIssuesPath, 'utf8')
  if (!relatedIssuesContent.trim()) return
  if (hasDefectIssueNoise(relatedIssuesContent)) {
    throw new Error(
      `Canonical run at ${sourceRunDir} was not produced with EVAL_FIXTURE_MODE=1. ` +
      `Re-run: EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh ${featureId}`
    )
  }
}
