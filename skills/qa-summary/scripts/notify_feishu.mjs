#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, basename } from 'node:path'
import { createFeishuClient, sendInteractiveCard } from '../../../lib/feishu/client.mjs'
import { buildFeishuQaSummaryPublishedCard } from '../../../lib/feishu/templates/qa-summary.mjs'
import { getFeishuConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'

export function buildNotificationPayload(featureKey, confluenceUrl, finalPath) {
  return buildFeishuQaSummaryPublishedCard({ featureKey, confluenceUrl, finalPath })
}

async function updateRunJson(runDir, update) {
  const runJsonPath = `${runDir}/run.json`
  let current = {}
  try {
    current = JSON.parse(await readFile(runJsonPath, 'utf8'))
  } catch {
    // run.json may not exist yet
  }
  const ts = new Date().toISOString()
  await writeFile(runJsonPath, `${JSON.stringify({ ...current, ...update, updated_at: ts }, null, 2)}\n`, 'utf8')
}

async function main() {
  const [runDir, finalPath, pageUrl = ''] = process.argv.slice(2)
  if (!runDir || !finalPath) {
    console.error('Usage: notify_feishu.mjs <run-dir> <final-path> [page-url]')
    process.exit(1)
  }
  const config = mergeConfig(process.env, loadDotenv())
  const { appId, appSecret, defaultChatId: chatId } = getFeishuConfig(config)
  const featureKey = basename(runDir)
  const absPath = resolve(finalPath)
  const client = createFeishuClient(appId, appSecret)
  const card = buildNotificationPayload(featureKey, pageUrl, absPath)
  try {
    await sendInteractiveCard(client, chatId, card)
    await updateRunJson(runDir, { notification_sent_at: new Date().toISOString(), notification_pending: null })
  } catch (err) {
    await updateRunJson(runDir, { notification_pending: { featureKey, pageUrl, error: err.message } })
    process.exit(1)
  }
}

const currentPath = fileURLToPath(import.meta.url)
const executedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (currentPath === executedPath) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
