import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sanitizeJobRunKey } from '../../../lib/jenkins-auth.mjs'
import { TABLE_HEADER, buildFailureRow, resolveAction } from '../../../lib/report-columns.mjs'
import { sanitizeForMarkdownTable } from '../../../lib/markdown-sanitizer.mjs'
import { validateMetadata, validateFinalFailures } from '../../../lib/schemas/index.mjs'

// Pure: check whether schema validation is enabled via env flag
function isSchemaValidationEnabled() {
  return process.env.QA_SKILLS_SCHEMA_VALIDATION === 'true'
}

// Pure: count jobs by status
function countByStatus(jobResults, status) {
  return jobResults.filter(j => j.status === status).length
}

// Pure: count verdict occurrences across all jobs' failures
function countVerdict(jobResults, verdict) {
  return jobResults.reduce((sum, job) => {
    const failures = job.failures ?? []
    return sum + failures.filter(f => f.verdict?.verdict === verdict).length
  }, 0)
}

// Pure: build the failures table rows for a job
function buildFailuresTable(failures) {
  if (!failures || failures.length === 0) return ''
  const rows = failures.map(buildFailureRow).join('\n')
  return `\n\n${TABLE_HEADER}\n${rows}`
}

// Pure: build the Failed Job Details section
function buildFailedSection(jobResults) {
  const failedJobs = jobResults.filter(j => j.status === 'failed')
  if (failedJobs.length === 0) return ''

  const details = failedJobs.map(job => {
    const failures = job.failures ?? []
    const [safeGroup, safeJobName, safeCiUrl, safeBuildUrl, safeBaseUrl] = sanitizeForMarkdownTable(
      job.group,
      job.jobName,
      job.ciUrl,
      job.buildUrl,
      job.baseUrl ?? '—'
    )
    return (
      `### ${safeGroup} / ${safeJobName}\n` +
      `- **CI:** ${safeCiUrl}\n` +
      `- **Build:** ${safeBuildUrl}\n` +
      `- **Base URL:** ${safeBaseUrl}` +
      buildFailuresTable(failures)
    )
  }).join('\n\n')

  return `\n## Failed Job Details\n${details}`
}

// Pure: build the Running Job Details section
function buildRunningSection(jobResults) {
  const runningJobs = jobResults.filter(j => j.status === 'running')
  if (runningJobs.length === 0) return ''

  const rows = runningJobs.map(job => {
    const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
      job.group,
      job.jobName,
      job.buildUrl
    )
    return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} | Build in progress — partial analysis |`
  }).join('\n')

  return (
    '\n## Running Job Details\n' +
    '| Group | Job | Build Link | Note |\n' +
    '|-------|-----|------------|------|\n' +
    rows
  )
}

// Pure: build the Aborted Job Details section
function buildAbortedSection(jobResults) {
  const abortedJobs = jobResults.filter(j => j.status === 'aborted')
  if (abortedJobs.length === 0) return ''

  const rows = abortedJobs.map(job => {
    const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
      job.group,
      job.jobName,
      job.buildUrl
    )
    return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} | Build aborted — may indicate infra flake |`
  }).join('\n')

  return (
    '\n## Aborted Job Details\n' +
    '| Group | Job | Build Link | Note |\n' +
    '|-------|-----|------------|------|\n' +
    rows
  )
}

// Pure: build the Not Found Jobs section
function buildNotFoundSection(jobResults, version) {
  const notFoundJobs = jobResults.filter(j => j.status === 'not_found')
  if (notFoundJobs.length === 0) return ''

  const rows = notFoundJobs.map(job => {
    const [safeGroup, safeJobName] = sanitizeForMarkdownTable(
      job.group,
      job.jobName
    )
    return `| ${safeGroup} | ${safeJobName} | No build found for version ${version} in last 50 builds |`
  }).join('\n')

  return (
    '\n## Not Found Jobs\n' +
    '| Group | Job | Note |\n' +
    '|-------|-----|------|\n' +
    rows
  )
}

// Pure: build the Passed Job Details section
function buildPassedSection(jobResults) {
  const passedJobs = jobResults.filter(j => j.status === 'passed')
  if (passedJobs.length === 0) return ''

  const rows = passedJobs.map(job => {
    const [safeGroup, safeJobName, safeBuildUrl] = sanitizeForMarkdownTable(
      job.group,
      job.jobName,
      job.buildUrl
    )
    return `| ${safeGroup} | ${safeJobName} | ${safeBuildUrl} |`
  }).join('\n')

  return (
    '\n## Passed Job Details\n' +
    '| Group | Job | Build Link |\n' +
    '|-------|-----|------------|\n' +
    rows
  )
}

// Pure: build the consolidated markdown report
export function buildConsolidatedReport(jobResults, version, timestamp) {
  const total = jobResults.length
  const passed = countByStatus(jobResults, 'passed')
  const failed = countByStatus(jobResults, 'failed')
  const running = countByStatus(jobResults, 'running')
  const aborted = countByStatus(jobResults, 'aborted')
  const notFound = countByStatus(jobResults, 'not_found')
  const scriptFixes = countScriptFixes(jobResults)
  const updateBaselines = countVerdict(jobResults, 'update_baseline')

  const statsTable =
    '## Overall Statistics\n' +
    '| Metric        | Count |\n' +
    '|---------------|-------|\n' +
    `| Total Jobs    | ${total} |\n` +
    `| Passed        | ${passed} |\n` +
    `| Failed        | ${failed} |\n` +
    `| Running       | ${running} |\n` +
    `| Aborted       | ${aborted} |\n` +
    `| Not Found     | ${notFound} |\n` +
    `| Script Fixes  | ${scriptFixes} |\n` +
    `| Update Baselines | ${updateBaselines} |`

  const sections = [
    `# CI Batch Report — v${version} — ${timestamp}`,
    statsTable,
    buildFailedSection(jobResults),
    buildRunningSection(jobResults),
    buildAbortedSection(jobResults),
    buildNotFoundSection(jobResults, version),
    buildPassedSection(jobResults),
  ].filter(Boolean)

  return sections.join('\n\n').trimEnd() + '\n'
}

// Effect: load metadata.json from output directory relative to repo root
export function loadMetadata(repoRoot, jobName, buildNumber) {
  const runKey = sanitizeJobRunKey(jobName, buildNumber)
  const filePath = join(repoRoot, `output/analyze-job-report/${runKey}/metadata.json`)
  try {
    const raw = readFileSync(filePath, 'utf8')
    if (!raw.trim()) return {}
    const parsed = JSON.parse(raw)
    if (isSchemaValidationEnabled()) validateMetadata(parsed)
    return parsed
  } catch (err) {
    if (err.code === 'ENOENT') return {}
    console.warn(`[ci-batch-report] Could not parse ${filePath}: ${err.message}`)
    return {}
  }
}

// Pure: count script-fix failures across failed/running job results
export function countScriptFixes(jobResults) {
  return jobResults.reduce((sum, job) => {
    if (job.status !== 'failed' && job.status !== 'running') return sum
    const failures = job.failures ?? []
    return sum + failures.filter(f => resolveAction(f) === 'fix script').length
  }, 0)
}

// Effect: load final-failures.json from output directory relative to repo root
export function loadFinalFailures(repoRoot, jobName, buildNumber) {
  const runKey = sanitizeJobRunKey(jobName, buildNumber)
  const filePath = join(repoRoot, `output/analyze-job-report/${runKey}/final-failures.json`)
  try {
    const raw = readFileSync(filePath, 'utf8')
    if (!raw.trim()) return []
    const parsed = JSON.parse(raw)
    if (isSchemaValidationEnabled()) validateFinalFailures(parsed)
    return parsed
  } catch (err) {
    if (err.code === 'ENOENT') return []
    console.warn(`[ci-batch-report] Could not parse ${filePath}: ${err.message}`)
    return []
  }
}
