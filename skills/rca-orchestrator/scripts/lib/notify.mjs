import { readFile } from 'fs/promises'
import { getFeishuConfig, loadDotenv, mergeConfig, requireConfig } from '../../../../lib/env.mjs'
import { createFeishuClient, sendMessage } from '../../../../lib/feishu/client.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// Pure: build notification text from summary content + run metadata
export function buildNotificationText(summaryContent, runDate, dryRun) {
  const prefix = dryRun ? '[dry-run] ' : ''
  return `${prefix}RCA Daily Summary — ${runDate}\n\n${summaryContent}`
}

// I/O: main — read summary, send to Feishu (or log if dry-run)
async function main() {
  const [summaryFile, runDate, dryRunFlag] = process.argv.slice(2)
  const isDryRun = dryRunFlag === '--dry-run'

  if (!summaryFile || !runDate) {
    console.error('Usage: notify.mjs <summary.md> <YYYY-MM-DD> [--dry-run]')
    process.exit(1)
  }

  const summaryContent = await readFile(summaryFile, 'utf8')
  const text = buildNotificationText(summaryContent, runDate, isDryRun)

  if (isDryRun) {
    console.log('[dry-run] Would send Feishu notification:')
    console.log(text)
    return
  }

  const config = mergeConfig(process.env, loadDotenv())
  const feishuConfig = getFeishuConfig(config)
  const chatId = requireConfig(config, 'FEISHU_CHAT_ID')
  const client = createFeishuClient(feishuConfig.appId, feishuConfig.appSecret)
  await sendMessage(client, chatId, text)
}

if (isMainModule(import.meta.url)) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
