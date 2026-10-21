import { postAdaptiveCard } from '../../../../../../lib/teams/client.mjs'
import { createNoProgressSnapshot } from '../../snapshot/schema.mjs'
import { createSnapshotStore } from '../../snapshot/store.mjs'
import { dueCycleAt, expiredCyclesAt, nextReminderAt } from './schedule.mjs'
import { createNotificationSettingsStore } from './settingsStore.mjs'
import { createReminderOccurrenceStore } from './occurrenceStore.mjs'
import { buildNoProgressReminderCard } from './card.mjs'

const idOf = (cycleAt) => `no-progress:teams:${cycleAt}`
const enabledFor = (settings, cycleAt) => settings.noProgressEnabled
  && (!settings.notBefore?.noProgressEnabled || cycleAt >= settings.notBefore.noProgressEnabled)
const operationalFailure = (error) => ({ status: 'operational_error', reason: error.message })

const send = async ({ card, clients, env }) => {
  if (!env?.TEAMS_WEBHOOK_URL && !clients?.postAdaptiveCard) {
    throw Object.assign(new Error('teams_webhook_missing'), { type: 'MISSING_WEBHOOK' })
  }
  await (clients?.postAdaptiveCard ?? postAdaptiveCard)(
    env?.TEAMS_WEBHOOK_URL, card.body, card.actions, [],
  )
}

const deliveryReceipt = async ({ occurrenceStore, id, card, clients, env, now }) => {
  try {
    await send({ card, clients, env })
    return occurrenceStore.receipt(id, { status: 'success', reason: null, at: now,
      sent: true, payload: card.payload })
  } catch (error) {
    const uncertain = error?.type === 'SEND_FAILURE'
      || /timeout|ECONNRESET|network|429|502|503|504/i.test(error?.message ?? '')
    return occurrenceStore.receipt(id, { status: uncertain ? 'uncertain' : 'failed',
      reason: error?.type ?? error?.message ?? 'send_failed', at: now, sent: false,
      payload: card.payload })
  }
}

const latestOccurrence = async (occurrenceStore, cycleAt) => {
  const state = await occurrenceStore.read()
  return state.occurrences.find((item) => item.id === idOf(cycleAt)) ?? null
}

const cancelIfDisabled = async ({ occurrenceStore, cycleAt, now }) => {
  const current = await latestOccurrence(occurrenceStore, cycleAt)
  const occurrence = current ?? await occurrenceStore.ensure({ cycleAt, snapshotId: null, now })
  if (!['pending', 'failed', 'uncertain'].includes(occurrence.status)) return occurrence
  return occurrenceStore.claim({ id: occurrence.id, enabled: false, now })
}

const prepareSnapshot = async ({ projection, snapshotStore }) => {
  const snapshot = createNoProgressSnapshot({ projection, kind: 'reminder' })
  await snapshotStore.write(snapshot)
  return snapshot
}

const cardFor = async ({ current, cycleAt, projection, snapshotStore, baseUrl }) => {
  const snapshot = current?.snapshotId
    ? await snapshotStore.read(current.snapshotId)
    : await prepareSnapshot({ projection, snapshotStore })
  if (!snapshot) throw new Error('reminder_snapshot_unavailable')
  return { snapshot, card: buildNoProgressReminderCard({ snapshot,
    operationalBaseUrl: baseUrl, nextAt: nextReminderAt(cycleAt) }) }
}

const expireMissed = async ({ occurrenceStore, now }) => Promise.all(
  expiredCyclesAt(now).map((cycleAt) => occurrenceStore.miss(cycleAt, now)),
)

const deliverCurrent = async ({ current, card, cycleAt, occurrenceStore, settingsStore, clients, env, now }) => {
  try {
    const claim = await occurrenceStore.claim({ id: current.id, enabled: true, now })
    if (claim.status !== 'sending') return { status: claim.status, occurrence: claim }
    const settings = await settingsStore.read()
    if (!enabledFor(settings, cycleAt)) {
      return { status: 'disabled', occurrence: await occurrenceStore.cancelClaim(current.id, now) }
    }
    const receipt = await deliveryReceipt({ occurrenceStore, id: current.id, card, clients, env, now })
    return { status: receipt.status, occurrence: receipt }
  } catch (error) {
    try { await occurrenceStore.cancelClaim(current.id, now) } catch { /* preserve primary failure */ }
    return operationalFailure(error)
  }
}

export async function processNoProgressReminder({ outputDir, projection, now, reused = false,
  env = process.env, clients = {}, operationalBaseUrl,
  settingsStore = createNotificationSettingsStore({ outputDir }),
  occurrenceStore = createReminderOccurrenceStore({ outputDir }),
  snapshotStore = createSnapshotStore({ outputDir }) } = {}) {
  let settings
  try { settings = await settingsStore.read() }
  catch (error) { return operationalFailure(error) }

  const cycleAt = dueCycleAt(now)
  let missedCycles
  try { missedCycles = await expireMissed({ occurrenceStore, now }) }
  catch (error) { return operationalFailure(error) }
  if (!cycleAt) return { status: 'idle', missedCycles }
  if (!enabledFor(settings, cycleAt)) {
    try { return { status: 'disabled', occurrence: await cancelIfDisabled({ occurrenceStore, cycleAt, now }) } }
    catch (error) { return operationalFailure(error) }
  }
  if (reused || projection?.health?.status !== 'ok') return { status: 'deferred', reason: 'fresh_projection_required' }

  let current
  try { current = await latestOccurrence(occurrenceStore, cycleAt) }
  catch (error) { return operationalFailure(error) }
  if (['delivered', 'cancelled', 'missed'].includes(current?.status)) return { status: current.status, occurrence: current }

  let snapshot
  let card
  try {
    ({ snapshot, card } = await cardFor({ current, cycleAt, projection, snapshotStore,
      baseUrl: operationalBaseUrl ?? env.CUSTOMER_DEFECT_TRIAGE_BASE_URL }))
    current = await occurrenceStore.ensure({ cycleAt, snapshotId: snapshot.id, now })
  } catch (error) {
    return { status: 'deferred', reason: error.message }
  }

  return deliverCurrent({ current, card, cycleAt, occurrenceStore, settingsStore, clients, env, now })

}
