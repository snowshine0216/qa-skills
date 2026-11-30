// `notify-owners <RUN_DIR>... [--dry-run]` (V4.2-V4.5): one Teams card for the runs whose apply.json has
// awaiting_owner (an auto-mode pass left open), split into several when one would exceed the Teams payload limit
// (--dry-run then prints a JSON array of payloads). It never fails the run: a missing webhook or a post error is
// a warning and exit 0. Each run it considered gets <RUN_DIR>/notify.json, which stageFacts reads as
// owner_notified; a run whose notify.json already says notified: true is skipped (idempotent). the notice is off unless DEFECT_VERIFY_TEAMS_NOTIFY=true (default off).
//   deps: env (TEAMS_WEBHOOK_URL, JIRA_BASE_URL), readJson(path) (throws if absent), writeJson(path, value), now(),
//         postTeams(url, payload), refreshMetrics(runDir) -> warning text (optional: rewrites the run's record)
import { join } from 'node:path'
import { parseRunDir } from './runDir.mjs'
import { cardsOf } from './notifyCards.mjs'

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

export const teamsNotifyEnabledOf = (env) => stringOr(env?.DEFECT_VERIFY_TEAMS_NOTIFY)?.toLowerCase() === 'true'

const postOutcome = async (url, card, deps) => {
  if (card.tooLarge) return { notified: false, reason: 'card too large', warn: warning(`Teams notice not sent: card too large for ${card.defects.map((d) => d.key).join(', ')}`) }
  const payload = card.payload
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

// One card: post it, then record its outcome in each of its runs.
const notifyCard = async (card, deps) => {
  const { notified, reason, warn = '' } = await postOutcome(stringOr(deps.env?.TEAMS_WEBHOOK_URL), card, deps)
  const record = { notified, channel: 'teams', at: deps.now().toISOString(), ...(reason ? { reason } : {}) }
  const warnings = await Promise.all(card.defects.map((d) => recordRun(d.runDir, record, deps)))
  return { notified, keys: card.defects.map((d) => d.key), stderr: warn + warnings.join('') }
}

const notifiedLine = (outcomes) => {
  const sent = outcomes.filter((o) => o.notified)
  const keys = sent.flatMap((o) => o.keys)
  if (keys.length === 0) return ''
  const cards = sent.length > 1 ? ` in ${sent.length} cards` : ''
  return `Notified ${keys.length} awaiting-owner defect(s) on Teams${cards}: ${keys.join(', ')}\n`
}

// Cards post one after another, in order; a card that fails leaves the others to post.
const notify = async (cards, deps) => {
  const outcomes = await cards.reduce(async (acc, card) => [...(await acc), await notifyCard(card, deps)], Promise.resolve([]))
  return result(0, notifiedLine(outcomes), outcomes.map((o) => o.stderr).join(''))
}

const dryRunText = (cards) => JSON.stringify(cards.length === 1 ? cards[0].payload : cards.map((c) => c.payload), null, 2) + '\n'

export const runNotifyOwners = async (args, deps) => {
  const runDirs = args.filter((a) => a !== '--dry-run')
  if (runDirs.length === 0) return result(1, '', `notify-owners needs at least one RUN_DIR\n${USAGE}\n`)
  const bad = runDirs.find((d) => parseRunDir(d) === null)
  if (bad) return result(1, '', `not a defect-verify run folder: ${bad}\n${USAGE}\n`)
  if (!teamsNotifyEnabledOf(deps.env)) return result(0, 'Teams notice off (set DEFECT_VERIFY_TEAMS_NOTIFY=true to turn it on)\n')
  const awaiting = runDirs.map((d) => awaitingDefectOf(d, deps)).filter(Boolean)
  const skipped = skippedLine(awaiting.filter((d) => alreadyNotified(d, deps)))
  const defects = awaiting.filter((d) => !alreadyNotified(d, deps))
  if (defects.length === 0) return result(0, `${skipped}No run awaits its owner; no Teams notice.\n`)
  const cards = cardsOf(defects, deps.env)
  if (args.includes('--dry-run')) return result(0, dryRunText(cards), skipped)
  return withPrefix(await notify(cards, deps), skipped)
}
