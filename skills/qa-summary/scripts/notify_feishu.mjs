#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, basename, join } from 'node:path'
import { createFeishuClient, sendInteractiveCard } from '../../../lib/feishu/client.mjs'
import { buildFeishuQaSummaryPublishedCard } from '../../../lib/feishu/templates/qa-summary.mjs'
import { getFeishuConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { resolveQaSummaryRepoRoot } from './lib/repo-paths/resolveQaSummaryRepoRoot.mjs'

export function buildNotificationPayload(featureKey, confluenceUrl, finalPath) {
  return buildFeishuQaSummaryPublishedCard({ featureKey, confluenceUrl, finalPath })
}

// Bug fix (dotenv cwd bug): phase6.mjs spawns this script with cwd=<run-dir>
// (output/qa-summary/<KEY>), so the bare loadDotenv('.env') call in main() used to
// resolve against the run dir, never the repo root — silently missing repo-root
// FEISHU_* creds and falling through straight to the ~/.qa-skills/.env global
// fallback. Resolve the repo-root .env explicitly via the same repo-root marker
// logic phase0/phase2 already use, while preserving loadDotenv's existing
// cwd-relative and ~/.qa-skills/.env fallbacks for callers outside a run dir.
export function resolveNotifyFeishuDotenvPath(runDir) {
  const repoRoot = resolveQaSummaryRepoRoot(runDir)
  return repoRoot ? join(repoRoot, '.env') : '.env'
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
  const config = mergeConfig(process.env, loadDotenv(resolveNotifyFeishuDotenvPath(runDir)))
  const { appId, appSecret, defaultChatId } = getFeishuConfig(config)
  // Bug fix (NOTIFICATION_TARGET ignored): phase6.mjs resolves NOTIFICATION_TARGET /
  // task.notification_target into a chat id and now forwards it via this env var.
  // Prefer it over the FEISHU_CHAT_ID default so a per-run target actually takes effect.
  const chatId = process.env.NOTIFICATION_TARGET_CHAT_ID || defaultChatId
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
