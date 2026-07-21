import { readFile } from 'fs/promises'
import { getJiraConfig, loadDotenv, mergeConfig, requireConfig } from '../../../../lib/env.mjs'
import { jiraRequest } from '../../../../lib/jira/client.mjs'
import { markdownToAdf, buildCommentPayload, buildMentionNode } from '../../../../lib/jira/adf.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// Pure: build executive summary (first ~300 chars of first substantive paragraph after the header)
export function buildExecutiveSummary(rcaContent) {
  const lines = rcaContent.split('\n')
  let capturing = false
  const summaryLines = []
  for (const line of lines) {
    if (/^## 1\.\s+Incident Summary/i.test(line)) { capturing = true; continue }
    if (capturing && /^## /.test(line)) break
    if (capturing && line.trim()) summaryLines.push(line.trim())
    if (summaryLines.length >= 3) break
  }
  return summaryLines.join(' ').slice(0, 300)
}

// I/O: look up Jira account IDs for display names using the search API
async function resolveJiraUsers(config, displayNames) {
  const results = []
  for (const name of displayNames) {
    try {
      const data = await jiraRequest(config, 'GET', `/rest/api/3/user/search?query=${encodeURIComponent(name)}&maxResults=1`)
      const users = Array.isArray(data) ? data : (data.values ?? [])
      if (users.length > 0) {
        results.push({ id: users[0].accountId, text: users[0].displayName })
      }
    } catch {
      // Skip users that can't be resolved
    }
  }
  return results
}

// I/O: update Jira issue description with RCA content (ADF)
async function updateDescription(config, issueKey, rcaContent, timestamp) {
  const adf = markdownToAdf(rcaContent)
  const headerNode = {
    type: 'paragraph',
    content: [{ type: 'text', text: `[${timestamp}] RCA Generated for ${issueKey}`, marks: [{ type: 'strong' }] }],
  }
  const body = { version: 1, type: 'doc', content: [headerNode, ...adf.content] }
  await jiraRequest(config, 'PUT', `/rest/api/3/issue/${issueKey}`, { fields: { description: body } })
}

// I/O: add a comment with mentions to a Jira issue
async function addComment(config, issueKey, summaryText, mentions) {
  const adfBody = buildCommentPayload({ text: summaryText, mentions })
  await jiraRequest(config, 'POST', `/rest/api/3/issue/${issueKey}/comment`, { body: adfBody })
}

// I/O: main — publish RCA to Jira (description + comment)
async function main() {
  const [issueKey, rcaFile, managersFile, dryRunFlag] = process.argv.slice(2)
  const isDryRun = dryRunFlag === '--dry-run'

  if (!issueKey || !rcaFile) {
    console.error('Usage: publish-jira.mjs <issueKey> <rca.md> [managers.json] [--dry-run]')
    process.exit(1)
  }

  const rcaContent = await readFile(rcaFile, 'utf8')
  const summary = buildExecutiveSummary(rcaContent)
  const timestamp = new Date().toUTCString().replace(/:\d{2} GMT$/, ' UTC')
  const commentText = `RCA Executive Summary - ${issueKey}. ${summary} - RCA generated and Jira updated.`

  if (isDryRun) {
    console.log(`[dry-run] Would update Jira ${issueKey} description + comment`)
    console.log(`[dry-run] Comment text: ${commentText.slice(0, 120)}...`)
    process.exit(0)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const jiraConfig = getJiraConfig(config)

  // Resolve manager mentions
  let mentions = []
  if (managersFile) {
    try {
      const mapping = JSON.parse(await readFile(managersFile, 'utf8'))
      const managers = mapping.managers ?? []
      mentions = await resolveJiraUsers(jiraConfig, managers)
    } catch {
      // Non-fatal: proceed without mentions
    }
  }

  await updateDescription(jiraConfig, issueKey, rcaContent, timestamp)
  await addComment(jiraConfig, issueKey, commentText, mentions)
}

if (isMainModule(import.meta.url)) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
