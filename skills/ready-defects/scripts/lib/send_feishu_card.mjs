#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { mergeConfig, loadDotenv, requireConfig } from '../../../../lib/env.mjs'
import { createFeishuClient, sendInteractiveCard } from '../../../../lib/feishu/client.mjs'
import { buildReadyDefectsCard } from '../../../../lib/feishu/templates/ready-defects-card.mjs'

const RUN_DIR = process.argv[2]
const CHAT_ID = process.argv[3]

if (!RUN_DIR || !CHAT_ID) {
  console.error('Usage: send_feishu_card.mjs <run_dir> <chat_id>')
  process.exit(1)
}

// Dynamically invoke build_feishu_summary — use array args to avoid shell injection
const summaryResult = spawnSync(
  'node',
  [join(import.meta.dirname, 'build_feishu_summary.mjs'), RUN_DIR, '--card'],
  { encoding: 'utf8' },
)
if (summaryResult.status !== 0) {
  console.error('Failed to build Feishu summary:', summaryResult.stderr)
  process.exit(1)
}
const summaryJson = summaryResult.stdout

const payload = JSON.parse(summaryJson)
const config = mergeConfig(process.env, loadDotenv())
const appId = requireConfig(config, 'FEISHU_APP_ID')
const appSecret = requireConfig(config, 'FEISHU_APP_SECRET')
const jiraBaseUrl = config.JIRA_BASE_URL ?? ''

const card = buildReadyDefectsCard({
  defects: payload.defects,
  priority: payload.priority,
  runKey: payload.runKey,
  reportPath: payload.reportPath,
  jiraBaseUrl,
})

const client = createFeishuClient(appId, appSecret)
await sendInteractiveCard(client, CHAT_ID, card)
console.log('Feishu card sent')
