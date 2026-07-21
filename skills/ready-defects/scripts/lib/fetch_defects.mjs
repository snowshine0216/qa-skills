#!/usr/bin/env node
import { writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { mergeConfig, loadDotenv } from '../../../../lib/env.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const isMain = isMainModule(import.meta.url)

// Pure: locate search-jira.sh relative to this file
export const searchJiraScript = () =>
  resolve(__dirname, '../../../../skills/jira-cli/scripts/search-jira.sh')

// Pure: normalize one Jira issue (jira CLI --raw format) to a flat object
export const normalizeIssue = (issue) => ({
  key: issue.key,
  summary: issue.fields?.summary ?? '',
  status: issue.fields?.status?.name ?? '',
  priority: issue.fields?.priority?.name ?? 'Medium',
  assignee: issue.fields?.assignee?.emailAddress ?? issue.fields?.assignee?.displayName ?? '',
  reporter: issue.fields?.reporter?.emailAddress ?? issue.fields?.reporter?.displayName ?? '',
  description: JSON.stringify(issue.fields?.description ?? ''),
  updated: issue.fields?.updated ?? '',
  created: issue.fields?.created ?? '',
  components: (issue.fields?.components ?? []).map((c) => c.name),
  labels: issue.fields?.labels ?? [],
})

if (isMain) {
  const RUN_DIR = process.argv[2]
  if (!RUN_DIR) {
    console.error('Usage: fetch_defects.mjs <run_dir>')
    process.exit(1)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const readyStateField = config.JIRA_READY_STATE_FIELD ?? 'Ready State'
  const readyStateValue = config.JIRA_READY_STATE_VALUE ?? 'Yes'
  const project = config.JIRA_PROJECT ?? 'BCIN'

  // Strip ORDER BY — jira CLI handles ordering separately and the project-wrapping
  // in search-jira.sh would break if ORDER BY appears inside the wrapped JQL.
  const baseJql = config.JIRA_READY_DEFECTS_JQL ??
    `type = Defect AND (assignee = currentUser() OR reporter = currentUser()) AND status != Done AND "${readyStateField}" = ${readyStateValue}`

  // I/O: shell out to search-jira.sh which uses the jira CLI (avoids REST 404/405 issues)
  const scriptPath = searchJiraScript()
  const cmd = `bash "${scriptPath}" --jql ${JSON.stringify(baseJql)} --project ${project} --raw`
  const rawOutput = execSync(cmd, { encoding: 'utf8' })
  const issues = JSON.parse(rawOutput)

  if (!Array.isArray(issues) || issues.length === 0) {
    console.error(`WARN: Jira returned 0 defects. JQL: ${baseJql}`)
    console.error(`WARN: Check that field "${readyStateField}" = "${readyStateValue}" is correct for your Jira instance.`)
  }

  const raw = { issues: issues ?? [], total: (issues ?? []).length }

  const defectIndex = {
    fetched_at: new Date().toISOString(),
    jql: baseJql,
    total: raw.total,
    defects: raw.issues.map(normalizeIssue),
  }

  const contextDir = join(RUN_DIR, 'context')
  writeFileSync(join(contextDir, 'jira_raw.json'), JSON.stringify(raw, null, 2))
  writeFileSync(join(contextDir, 'defect_index.json'), JSON.stringify(defectIndex, null, 2))

  console.log(`Fetched ${raw.total} defects`)
}
