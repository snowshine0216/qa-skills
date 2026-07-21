#!/usr/bin/env node

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeConfig, loadDotenv, getFeishuConfig } from '../../../lib/env.mjs'
import { createFeishuClient, sendInteractiveCard } from '../../../lib/feishu/client.mjs'
import { postAdaptiveCard } from '../../../lib/teams/client.mjs'
import { buildFeishuJenkinsReportCard } from '../../../lib/feishu/templates/jenkins-report.mjs'
import { buildTeamsJenkinsReportCard } from '../../../lib/teams/templates/jenkins-report.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

// Pure: parse a verdict JSON file (LLM output), returning { verdict, reason }
// Handles both raw JSON and JSON embedded in markdown code blocks
export function parseVerdictFile(content) {
  const text = content.trim()
  // Strip markdown code fences if present
  const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')
  try {
    const parsed = JSON.parse(stripped)
    return {
      verdict: parsed.verdict ?? 'unknown',
      reason: parsed.reason ?? '',
    }
  } catch {
    // If LLM returned prose, try to extract verdict keyword
    const verdictMatch = text.match(/\b(false_alarm|real_failure|unknown)\b/i)
    return {
      verdict: verdictMatch ? verdictMatch[1].toLowerCase() : 'unknown',
      reason: text.slice(0, 200),
    }
  }
}

// Pure: aggregate per-job verdicts into report categories
export function aggregateVerdicts(jobResults) {
  const realFailures = []
  const falseAlarms = []
  const unknowns = []

  for (const job of jobResults) {
    const entry = { name: job.name, url: job.url, reason: job.reason }
    if (job.verdict === 'real_failure') realFailures.push(entry)
    else if (job.verdict === 'false_alarm') falseAlarms.push(entry)
    else unknowns.push(entry)
  }

  return { realFailures, falseAlarms, unknowns }
}

// I/O: read per-job results from runDir subdirectories
function readJobResults(runDir) {
  const results = []
  for (const entry of readdirSync(runDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const jobDir = join(runDir, entry.name)

    // Try verdict.json first (LLM output), fall back to analysis.json verdict
    let verdict = 'unknown'
    let reason = ''
    let name = entry.name.replace(/_/g, '/')
    let url = null

    const verdictPath = join(jobDir, 'verdict.json')
    const analysisPath = join(jobDir, 'analysis.json')

    try {
      const raw = readFileSync(verdictPath, 'utf8')
      const parsed = parseVerdictFile(raw)
      verdict = parsed.verdict
      reason = parsed.reason
    } catch {
      // verdict.json missing — fall back to analysis.json
    }

    try {
      const analysis = JSON.parse(readFileSync(analysisPath, 'utf8'))
      name = analysis.job ?? name
      // Only use analysis verdict if no verdict.json was found
      if (verdict === 'unknown' && !fileExists(verdictPath)) {
        verdict = analysis.verdict ?? 'unknown'
        reason = analysis.reason ?? ''
      }
      // Build job URL from analysis if available
      if (analysis.build && analysis.job) {
        url = analysis.url ?? null
      }
    } catch {
      // analysis.json missing — use directory name
    }

    results.push({ name, url, verdict, reason })
  }
  return results
}

function fileExists(path) {
  try { readFileSync(path); return true } catch { return false }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.runDir) {
    console.error('Usage: generate-report.mjs <runDir> [--view <view>] [--ci <label>]')
    process.exit(1)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const runAt = new Date().toISOString()

  const jobResults = readJobResults(args.runDir)
  const { realFailures, falseAlarms, unknowns } = aggregateVerdicts(jobResults)

  const reportData = {
    runAt,
    view: args.view ?? null,
    ci: args.ci ?? null,
    totalChecked: jobResults.length,
    realFailures,
    falseAlarms,
    unknowns,
  }

  writeFileSync(join(args.runDir, 'report.json'), JSON.stringify(reportData, null, 2))

  const summary = `Jenkins report: ${jobResults.length} checked, ${realFailures.length} real failures, ${falseAlarms.length} false alarms, ${unknowns.length} unknown`
  console.log(summary)
  console.log(`Report written to: ${join(args.runDir, 'report.json')}`)

  // Send Feishu notification
  const feishuChatId = process.env.FEISHU_CHAT_ID
  if (feishuChatId) {
    try {
      const { appId, appSecret } = getFeishuConfig(config)
      const client = createFeishuClient(appId, appSecret)
      const card = buildFeishuJenkinsReportCard(reportData)
      await sendInteractiveCard(client, feishuChatId, card)
      console.log('[generate-report] Feishu notification sent.')
    } catch (err) {
      console.error(`[generate-report] Feishu notification failed: ${err.message}`)
    }
  }

  // Send Teams notification
  const teamsWebhookUrl = process.env.TEAMS_WEBHOOK_URL
  if (teamsWebhookUrl) {
    try {
      const card = buildTeamsJenkinsReportCard(reportData)
      await postAdaptiveCard(teamsWebhookUrl, card.body, card.actions, card.mentionEntities)
      console.log('[generate-report] Teams notification sent.')
    } catch (err) {
      console.error(`[generate-report] Teams notification failed: ${err.message}`)
    }
  }
}

function parseArgs(argv) {
  const result = { runDir: null, view: null, ci: null }
  let i = 0
  while (i < argv.length) {
    if (argv[i] === '--view') { result.view = argv[++i] }
    else if (argv[i] === '--ci') { result.ci = argv[++i] }
    else if (!result.runDir && !argv[i].startsWith('--')) { result.runDir = argv[i] }
    i++
  }
  return result
}

if (isMainModule(import.meta.url)) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
