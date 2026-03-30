#!/usr/bin/env node
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeConfig, loadDotenv, requireConfig } from '../../../../lib/env.mjs'
import { buildAuthHeader, buildRequestOptions } from '../../../../lib/jira/client.mjs'

const isMain = process.argv[1] === new URL(import.meta.url).pathname

// Pure: build paginated search options
export const buildSearchBody = (jql, startAt, maxResults) => ({
  jql,
  startAt,
  maxResults,
  fields: ['*all'],
})

// Pure: normalize one Jira issue to a flat object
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
  const baseUrl = requireConfig(config, 'JIRA_BASE_URL')
  const email = requireConfig(config, 'JIRA_EMAIL')
  const token = requireConfig(config, 'JIRA_API_TOKEN')

  const readyStateField = config.JIRA_READY_STATE_FIELD ?? 'Ready State'
  const readyStateValue = config.JIRA_READY_STATE_VALUE ?? 'Yes'

  if (!baseUrl || !email || !token) {
    console.error('Missing required Jira configuration')
    process.exit(1)
  }

  const jql = config.JIRA_READY_DEFECTS_JQL ??
    `type = Defect AND (assignee = currentUser() OR reporter = currentUser()) AND status != Done AND "${readyStateField}" = ${readyStateValue} ORDER BY updatedDate ASC`

  // I/O: fetch one page of issues
  const fetchPage = async (bUrl, auth, q, startAt, maxResults = 50) => {
    const opts = buildRequestOptions('POST', auth, buildSearchBody(q, startAt, maxResults))
    const res = await fetch(`${bUrl}/rest/api/3/issue/search`, opts)
    if (!res.ok) {
      const text = await res.text()
      throw Object.assign(new Error(`Jira search failed: ${text}`), { status: res.status })
    }
    return res.json()
  }

  // I/O: fetch all pages
  const fetchAllIssues = async (bUrl, em, tok, q) => {
    const auth = buildAuthHeader(em, tok)
    const allIssues = []
    let startAt = 0
    const maxResults = 50

    while (true) {
      const page = await fetchPage(bUrl, auth, q, startAt, maxResults)
      allIssues.push(...(page.issues ?? []))
      if (allIssues.length >= page.total || (page.issues ?? []).length === 0) break
      startAt += page.issues.length
    }

    return { issues: allIssues, total: allIssues.length }
  }

  const raw = await fetchAllIssues(baseUrl, email, token, jql)

  if (raw.total === 0) {
    console.error(`WARN: Jira returned 0 defects. JQL: ${jql}`)
    console.error(`WARN: Check that field "${readyStateField}" = "${readyStateValue}" is correct for your Jira instance.`)
  }

  const defectIndex = {
    fetched_at: new Date().toISOString(),
    jql,
    total: raw.total,
    defects: raw.issues.map(normalizeIssue),
  }

  const contextDir = join(RUN_DIR, 'context')
  writeFileSync(join(contextDir, 'jira_raw.json'), JSON.stringify(raw, null, 2))
  writeFileSync(join(contextDir, 'defect_index.json'), JSON.stringify(defectIndex, null, 2))

  console.log(`Fetched ${raw.total} defects`)
}
