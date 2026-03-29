import { readFile } from 'node:fs/promises'
import { getTeamsConfig, mergeConfig, loadDotenv } from '../../../../lib/env.mjs'
import { postAdaptiveCard } from '../../../../lib/teams/client.mjs'
import { buildQaPlanCard } from './buildQaPlanCard.mjs'

// I/O: notify Teams about a completed QA plan; non-throwing when dryRun=true
export async function notifyTeams(issueKey, summaryFile, planUrl = '', dryRun = false) {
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

  const { webhookUrl } = getTeamsConfig(mergeConfig(process.env, loadDotenv()))
  const { body, actions, mentionEntities } = buildQaPlanCard({ issueKey, summaryContent, planUrl: planUrl || '' })
  await postAdaptiveCard(webhookUrl, body, actions, mentionEntities)
}

// CLI entrypoint: node notify.mjs <issueKey> <summaryFile> [planUrl] [--dry-run]
if (import.meta.url === `file://${process.argv[1]}`) {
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
