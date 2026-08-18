#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertAnalysisIdentity } from '../lib/analysisFixtureIdentity.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const CASE_IDS = Object.freeze(['BCVE-6124', 'BCFR-4963', 'BCVE-6862', 'BCED-5432'])
const codeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const repoRoot = resolveMainRepoRoot({ env: process.env })
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

const readArtifact = async path => {
  const bytes = await readFile(path)
  return { value: JSON.parse(bytes), sha256: digest(bytes) }
}

const utc = value => new Date(value).toISOString()
const reportFeatureKey = report => report.match(/^\*\*Feature Key:\*\*\s+([A-Z][A-Z0-9]*-\d+)\s*$/m)?.[1] ?? null
const appendixKeys = report => [...report.matchAll(/^\| \[([A-Z][A-Z0-9]*-\d+)\]\(/gm)].map(match => match[1])
const issueRow = issue => ({
  key: issue.key,
  issue_type: issue.fields?.issueType?.name ?? null,
  created: issue.fields?.created ?? null,
  created_utc: utc(issue.fields?.created),
  parent_key: issue.fields?.parent?.key ?? null,
})

const assertSameKeys = (caseId, issues, defectIndex) => {
  const issueKeys = issues.map(({ key }) => key).sort()
  const defectKeys = defectIndex.defects.map(({ key }) => key).sort()
  if (JSON.stringify(issueKeys) !== JSON.stringify(defectKeys)) {
    throw new Error(`${caseId}: jira_raw and defect_index keys differ`)
  }
}

const assertReportBinding = (caseId, issues, report) => {
  if (reportFeatureKey(report) !== caseId) throw new Error(`${caseId}: final report feature identity differs`)
  const issueKeys = issues.map(({ key }) => key).sort()
  const reportKeys = appendixKeys(report).sort()
  if (JSON.stringify(issueKeys) !== JSON.stringify(reportKeys)) {
    throw new Error(`${caseId}: final report appendix and dedicated defect keys differ`)
  }
}

async function buildFixture(caseId) {
  const runRoot = join(repoRoot, 'output', 'defects-analysis', caseId)
  const paths = {
    task: join(runRoot, 'task.json'),
    scope: join(runRoot, 'context', 'scope.json'),
    defect_index: join(runRoot, 'context', 'defect_index.json'),
    jira_raw: join(runRoot, 'context', 'jira_raw.json'),
  }
  const reportPath = join(runRoot, `${caseId}_REPORT_FINAL.md`)
  const [task, scope, defectIndex, jiraRaw, reportBytes] = await Promise.all([
    Object.values(paths).map(readArtifact),
    readFile(reportPath),
  ].flat())
  const report = reportBytes.toString('utf8')
  assertAnalysisIdentity({ caseId, task: task.value, scope: scope.value })
  const internalIssues = jiraRaw.value.issues.map(issueRow)
    .sort((left, right) => Date.parse(left.created) - Date.parse(right.created) || left.key.localeCompare(right.key))
  assertSameKeys(caseId, internalIssues, defectIndex.value)
  assertReportBinding(caseId, internalIssues, report)
  return {
    schema_version: 1,
    case_id: caseId,
    captured_at: task.value.updated_at,
    invocation: {
      raw_input: task.value.raw_input,
      route_kind: task.value.route_kind,
      feature_keys: task.value.feature_keys,
      overall_status: task.value.overall_status,
    },
    source_artifacts: Object.fromEntries(Object.entries(paths).map(([name, path], index) => [name, {
      path: path.slice(repoRoot.length + 1),
      sha256: [task, scope, defectIndex, jiraRaw][index].sha256,
    }])),
    final_report: {
      path: `skills/qa-plan-orchestrator/benchmarks/plan-quality/fixtures/defects/${caseId}_REPORT_FINAL.md`,
      sha256: digest(reportBytes),
      feature_key: reportFeatureKey(report),
      appendix_defect_keys: appendixKeys(report),
    },
    defect_count: defectIndex.value.defects.length,
    internal_issues: internalIssues,
  }
}

for (const caseId of CASE_IDS) {
  const outputPath = join(codeRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'plan-quality', 'fixtures', 'analysis', `${caseId}.json`)
  const fixture = await buildFixture(caseId)
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(fixture, null, 2)}\n`)
  console.log(`${caseId}: ${fixture.defect_count} issue(s) -> ${outputPath}`)
}
