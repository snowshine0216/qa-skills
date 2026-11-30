// `notify-owners <RUN_DIR>... [--dry-run]` (V4.2-V4.5): one Teams card for the runs whose apply.json has
// awaiting_owner (an auto-mode pass left open). It never fails the run: a missing webhook or a post error is
// a warning and exit 0. Each run it considered gets <RUN_DIR>/notify.json, which stageFacts reads as
// owner_notified; a run whose notify.json already says notified: true is skipped (idempotent). DEFECT_VERIFY_TEAMS_NOTIFY=false turns the notice off (default on).
//   deps: env (TEAMS_WEBHOOK_URL, JIRA_BASE_URL), readJson(path) (throws if absent), writeJson(path, value), now(),
//         postTeams(url, payload), refreshMetrics(runDir) -> warning text (optional: rewrites the run's record)
import { join } from 'node:path'
import { parseRunDir } from './runDir.mjs'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { buildVerifyAwaitingOwnerCard } from '../../../../../lib/teams/templates/verify-awaiting-owner.mjs'

export const NOTIFY_FILE = 'notify.json'
const USAGE = 'Usage: verify.mjs notify-owners <RUN_DIR>... [--dry-run]'

const stringOr = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const result = (code, stdout, stderr = '') => ({ code, stdout, stderr })
const warning = (text) => `defect-verify warning: ${text}\n`
const describe = (e) => (e instanceof Error ? e.message : String(e))

const readOrNull = (path, deps) => {
  try {
    return deps.readJson(path)
  } catch {
    return null
  }
}

const ownerOf = (owner) => {
  const displayName = stringOr(owner?.displayName)
  return displayName ? { displayName, email: stringOr(owner?.email) } : null
}

/** One run → the card's defect entry, or null when its apply.json does not await the owner. */
export const awaitingDefectOf = (runDir, deps) => {
  const file = (name) => readOrNull(join(runDir, name), deps)
  if (file('apply.json')?.awaiting_owner !== true) return null
  const target = file('inclusion.json')?.target
  return {
    runDir, key: parseRunDir(runDir).key, summary: stringOr(file('ticket.json')?.summary) ?? '',
    owner: ownerOf(file('owner.json')), env: stringOr(target?.env), build: stringOr(target?.container),
  }
}

// A run whose notify.json already records a sent notice is not notified again (a failed one is retried).
const alreadyNotified = (defect, deps) => readOrNull(join(defect.runDir, NOTIFY_FILE), deps)?.notified === true
const skippedLine = (skipped) => (skipped.length ? `Already notified (skipped): ${skipped.map((d) => d.key).join(', ')}\n` : '')
const withPrefix = (res, prefix) => ({ ...res, stdout: prefix + res.stdout })

export const teamsNotifyEnabledOf = (env) => stringOr(env?.DEFECT_VERIFY_TEAMS_NOTIFY)?.toLowerCase() !== 'false'

const payloadOf = (defects, env) => {
  const jiraBaseUrl = (stringOr(env?.JIRA_BASE_URL) ?? '').replace(/\/+$/, '')
  const card = buildVerifyAwaitingOwnerCard({ defects, jiraBaseUrl })
  return buildAdaptiveCardPayload(card.body, card.actions, card.mentionEntities)
}

const postOutcome = async (url, payload, deps) => {
  if (!url) return { notified: false, reason: 'no TEAMS_WEBHOOK_URL', warn: warning('TEAMS_WEBHOOK_URL is not set; no Teams notice sent') }
  try {
    await deps.postTeams(url, payload)
    return { notified: true }
  } catch (e) {
    return { notified: false, reason: describe(e), warn: warning(`Teams notice not sent: ${describe(e)}`) }
  }
}

// Best effort per run: write notify.json, then refresh the run's metrics record so it carries owner_notified.
const recordRun = async (runDir, record, deps) => {
  try {
    deps.writeJson(join(runDir, NOTIFY_FILE), record)
  } catch (e) {
    return warning(`${NOTIFY_FILE} not written in ${runDir}: ${describe(e)}`)
  }
  return deps.refreshMetrics ? deps.refreshMetrics(runDir) : ''
}

const notify = async (defects, payload, deps) => {
  const { notified, reason, warn = '' } = await postOutcome(stringOr(deps.env?.TEAMS_WEBHOOK_URL), payload, deps)
  const record = { notified, channel: 'teams', at: deps.now().toISOString(), ...(reason ? { reason } : {}) }
  const warnings = await Promise.all(defects.map((d) => recordRun(d.runDir, record, deps)))
  const stdout = notified ? `Notified ${defects.length} awaiting-owner defect(s) on Teams: ${defects.map((d) => d.key).join(', ')}\n` : ''
  return result(0, stdout, warn + warnings.join(''))
}

export const runNotifyOwners = async (args, deps) => {
  const runDirs = args.filter((a) => a !== '--dry-run')
  if (runDirs.length === 0) return result(1, '', `notify-owners needs at least one RUN_DIR\n${USAGE}\n`)
  const bad = runDirs.find((d) => parseRunDir(d) === null)
  if (bad) return result(1, '', `not a defect-verify run folder: ${bad}\n${USAGE}\n`)
  if (!teamsNotifyEnabledOf(deps.env)) return result(0, 'Teams notice off (DEFECT_VERIFY_TEAMS_NOTIFY=false)\n')
  const awaiting = runDirs.map((d) => awaitingDefectOf(d, deps)).filter(Boolean)
  const skipped = skippedLine(awaiting.filter((d) => alreadyNotified(d, deps)))
  const defects = awaiting.filter((d) => !alreadyNotified(d, deps))
  if (defects.length === 0) return result(0, `${skipped}No run awaits its owner; no Teams notice.\n`)
  const payload = payloadOf(defects, deps.env)
  if (args.includes('--dry-run')) return result(0, JSON.stringify(payload, null, 2) + '\n', skipped)
  return withPrefix(await notify(defects, payload, deps), skipped)
}
