import { readFile } from 'node:fs/promises'
import { getTeamsConfig, getFeishuConfig, mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { postAdaptiveCard } from '../../../../../lib/teams/client.mjs'
import { createFeishuClient, sendInteractiveCard } from '../../../../../lib/feishu/client.mjs'
import { buildQaPlanCard } from './buildQaPlanCard.mjs'
import { buildQaPlanFeishuCardFromRunDir, loadPromotedWarnFindings } from './buildQaPlanFeishuCard.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

// I/O: notify Teams about a completed QA plan; non-throwing when dryRun=true.
// Item 5.5: `pendingReview` is read ONCE by the caller (phase 7, from
// task.json) and passed through explicitly — this never re-derives it, and
// forwards it into buildQaPlanCard's own dedicated warning element.
export async function notifyTeams(issueKey, summaryFile, planUrl = '', dryRun = false, pendingReview = null, runDir = null) {
  let summaryContent = ''
  try {
    summaryContent = await readFile(summaryFile, 'utf8')
  } catch {
    summaryContent = `QA plan finalized for ${issueKey}.`
  }

  if (dryRun) {
    console.log(`[dry-run] Teams notification skipped for ${issueKey}`)
    return
  }

  const warnFindings = runDir ? await loadPromotedWarnFindings(runDir) : []
  const { webhookUrl } = getTeamsConfig(mergeConfig(process.env, loadDotenv()))
  const { body, actions, mentionEntities } = buildQaPlanCard({
    issueKey, summaryContent, planUrl: planUrl || '', pendingReview, warnFindings,
  })
  await postAdaptiveCard(webhookUrl, body, actions, mentionEntities)
}

// I/O: notify Feishu about a completed QA plan using an interactive card.
// Item 5.5: same pendingReview pass-through contract as notifyTeams above.
export async function notifyFeishu(issueKey, runDir, dryRun = false, pendingReview = null) {
  if (dryRun) {
    console.log(`[dry-run] Feishu notification skipped for ${issueKey}`)
    return
  }
  const { appId, appSecret, defaultChatId } = getFeishuConfig(mergeConfig(process.env, loadDotenv()))
  if (!defaultChatId) {
    throw new Error('FEISHU_CHAT_ID is not set — set it in your environment or .env file')
  }
  const card = await buildQaPlanFeishuCardFromRunDir(issueKey, runDir, pendingReview)
  const client = createFeishuClient(appId, appSecret)
  await sendInteractiveCard(client, defaultChatId, card)
}

// CLI entrypoint: node notify.mjs <issueKey> <summaryFile> [planUrl] [--dry-run]
if (isMainModule(import.meta.url)) {
  const [issueKey, summaryFile, maybePlanUrl, maybeFlag] = process.argv.slice(2)
  const dryRun = maybeFlag === '--dry-run' || maybePlanUrl === '--dry-run'
  const planUrl = maybePlanUrl !== '--dry-run' ? (maybePlanUrl || '') : ''
  if (!issueKey || !summaryFile) {
    console.error('Usage: node notify.mjs <issueKey> <summaryFile> [planUrl] [--dry-run]')
    process.exit(1)
  }
  notifyTeams(issueKey, summaryFile, planUrl, dryRun)
    .then(() => console.log(`Teams notification sent for ${issueKey}`))
    .catch((err) => { console.error(err.message); process.exit(1) })
}
