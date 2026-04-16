#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, basename } from 'node:path'
import { postAdaptiveCard } from '../../../lib/teams/client.mjs'
import { buildDefectsReportCard } from '../../../lib/teams/templates/defects-report.mjs'
import { getTeamsConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'

// Pure: build the notification payload from run metadata
export function buildNotificationPayload(runKey, reportPath, featureTitle) {
  return buildDefectsReportCard({ runKey, reportPath, featureTitle })
}

// I/O: update run.json with notification outcome
async function updateRunJson(runDir, update) {
  const runJsonPath = `${runDir}/run.json`
  let current = {}
  try {
    current = JSON.parse(await readFile(runJsonPath, 'utf8'))
  } catch {
    // run.json may not exist yet
  }
  const ts = new Date().toISOString()
  const updated = { ...current, ...update, updated_at: ts }
  await writeFile(runJsonPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8')
}

// I/O: send Teams notification for a completed defects analysis run
async function main() {
  const [runDir, reportPath] = process.argv.slice(2)
  if (!runDir || !reportPath) {
    console.error('Usage: notify_teams.mjs <run-dir> <final-report-path>')
    process.exit(1)
  }

  let runKey = basename(runDir)
  try {
    const taskJson = JSON.parse(await readFile(`${runDir}/task.json`, 'utf8'))
    runKey = taskJson.run_key ?? runKey
  } catch {
    // task.json may not have run_key
  }

  const absReportPath = resolve(reportPath)

  if (process.env.TEAMS_NOTIFY_SHOULD_FAIL === '1') {
    const payload = buildNotificationPayload(runKey, absReportPath, undefined)
    await updateRunJson(runDir, { notification_pending: { payload } })
    process.exit(1)
  }

  if (process.env.TEAMS_NOTIFY_SHOULD_FAIL === '0') {
    await updateRunJson(runDir, { notification_pending: null })
    process.exit(0)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const teamsConfig = getTeamsConfig(config)
  const { body, actions, mentionEntities } = buildNotificationPayload(runKey, absReportPath, undefined)

  try {
    await postAdaptiveCard(teamsConfig.webhookUrl, body, actions, mentionEntities, {
      maxRetries: teamsConfig.maxRetries,
    })
    await updateRunJson(runDir, { notification_pending: null })
  } catch (err) {
    const payload = buildNotificationPayload(runKey, absReportPath, undefined)
    await updateRunJson(runDir, { notification_pending: { payload } })
    console.error(`Teams notification failed: ${err.message}`)
    process.exit(1)
  }
}

const currentPath = realpathSync(fileURLToPath(import.meta.url))
const executedPath = (() => {
  try { return process.argv[1] ? realpathSync(resolve(process.argv[1])) : '' }
  catch { return resolve(process.argv[1] || '') }
})()
if (currentPath === executedPath) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
