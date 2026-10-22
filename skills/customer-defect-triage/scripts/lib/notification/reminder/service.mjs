import { createReminderSnapshot } from '../../snapshot/reminder.mjs'
import { createSnapshotStore } from '../../snapshot/store.mjs'
import { dueCycleAt, expiredCyclesAt, nextReminderAt } from './schedule.mjs'
import { createNotificationSettingsStore } from './settingsStore.mjs'
import { createReminderOccurrenceStore } from './occurrenceStore.mjs'
import { occurrenceId } from './occurrence.mjs'
import { buildCombinedReminderCard } from './combinedCard.mjs'
import { deliverReminder } from './delivery.mjs'

const QUEUES = ['no-progress', 'human-review']
const settingOf = (queue) => queue === 'no-progress' ? 'noProgressEnabled' : 'humanReviewEnabled'
const enabledFor = (settings, cycleAt, queue) => settings[settingOf(queue)]
  && (!settings.notBefore?.[settingOf(queue)] || cycleAt >= settings.notBefore[settingOf(queue)])
const final = (item) => ['delivered', 'cancelled', 'missed'].includes(item?.status)
const failure = (error) => ({ status: 'operational_error', reason: error.message })
const resultOf = (items, fallback) => ({ status: items[0]?.status ?? fallback,
  occurrence: items[0], occurrences: items })

const completedResult = (items, settings, cycleAt) => {
  const occurrences = items.map(({ item }) => item).filter(Boolean)
  const delivered = occurrences.find((item) => item.status === 'delivered')
  return { occurrences, occurrence: delivered ?? occurrences[0], status: delivered ? 'delivered'
    : QUEUES.some((queue) => enabledFor(settings, cycleAt, queue)) ? 'cancelled' : 'disabled' }
}

const reconcile = async ({ occurrenceStore, settings, cycleAt, now }) => {
  const state = await occurrenceStore.read()
  const items = []
  for (const queue of QUEUES) {
    const id = occurrenceId(cycleAt, queue)
    let item = state.occurrences.find((entry) => entry.id === id)
    if (!enabledFor(settings, cycleAt, queue)) {
      item ??= await occurrenceStore.ensure({ cycleAt, queue, now })
      item = await occurrenceStore.claim({ id, enabled: false, now })
    }
    items.push({ queue, item })
  }
  return items
}
const prepare = async ({ eligible, projection, snapshotStore, occurrenceStore, cycleAt, now }) => {
  const retained = await Promise.all(eligible.filter(({ item }) => item?.snapshotId)
    .map(async ({ item }) => snapshotStore.read(item.snapshotId)))
  if (retained.some((snapshot) => !snapshot)) throw new Error('reminder_snapshot_unavailable')
  const shared = retained.find((snapshot) => snapshot.humanReview)
  const needsSnapshot = eligible.some(({ item }) => !item?.snapshotId)
  const snapshot = shared ?? (needsSnapshot ? createReminderSnapshot({ projection }) : null)
  if (snapshot && !shared) await snapshotStore.write(snapshot)
  const sections = []
  for (const { queue, item } of eligible) {
    const original = item?.snapshotId
      ? retained.find((saved) => saved.id === item.snapshotId) : snapshot
    if (!original) throw new Error('reminder_snapshot_unavailable')
    const occurrence = await occurrenceStore.ensure({ cycleAt, queue, snapshotId: original.id, now })
    sections.push({ ...occurrence, snapshot: original })
  }
  return sections
}
const claimAndSend = async ({ sections, settingsStore, occurrenceStore, cycleAt, now, clock, ...options }) => {
  const claimedAt = clock()
  const claims = occurrenceStore.claimMany
    ? await occurrenceStore.claimMany(sections.map(({ id }) => ({ id, enabled: true, now: claimedAt })))
    : await Promise.all(sections.map(({ id }) => occurrenceStore.claim({ id, enabled: true, now: claimedAt })))
  if (!claims.length) return { status: 'busy' }
  const active = sections.filter(({ id }) => claims.some((claim) => claim.id === id && claim.status === 'sending'))
  if (!active.length) return resultOf(claims, 'idle')
  let remaining = active
  while (remaining.length) {
    let settings
    try { settings = await settingsStore.read() }
    catch (error) { return failClaims(occurrenceStore, remaining, error, clock()) }
    const disabled = remaining.filter((section) => !enabledFor(settings, cycleAt, section.queue))
    if (disabled.length) {
      for (const section of disabled) await occurrenceStore.cancelClaim(section.id, clock())
      remaining = remaining.filter((section) => enabledFor(settings, cycleAt, section.queue))
      // Cancellation awaited persistence: saved settings must be read again before transport.
      continue
    }
    let card
    try { card = buildCombinedReminderCard({ sections: remaining,
      operationalBaseUrl: options.operationalBaseUrl, nextAt: nextReminderAt(cycleAt) }) }
    catch (error) { return failClaims(occurrenceStore, remaining, error, clock()) }
    return deliverReminder({ ...options, sections: remaining, card, occurrenceStore, now, clock })
  }
  const cancelled = await Promise.all(active.map(({ id }) => findOccurrence(occurrenceStore, id)))
  return { status: 'disabled', occurrence: cancelled[0], occurrences: cancelled }
}
const failClaims = async (store, sections, error, now) => {
  for (const { id } of sections) await store.receipt(id,
    { status: 'failed', reason: error.message, sent: false, at: now })
  return failure(error)
}
const deliverBatches = async (options) => {
  const ids = [...new Set(options.sections.map((section) => section.snapshot.id))]
  const results = []
  for (const id of ids) results.push(await claimAndSend({ ...options,
    sections: options.sections.filter((section) => section.snapshot.id === id) }))
  const occurrences = results.flatMap((result) => result.occurrences ?? (result.occurrence ? [result.occurrence] : []))
  return { ...results.find((result) => result.status !== 'delivered') ?? results[0], occurrences }
}
const findOccurrence = async (store, id) => (await store.read()).occurrences.find((item) => item.id === id)

export async function processNoProgressReminder({ outputDir, projection, now, clock = () => now, reused = false,
  env = process.env, clients = {}, operationalBaseUrl,
  settingsStore = createNotificationSettingsStore({ outputDir }),
  occurrenceStore = createReminderOccurrenceStore({ outputDir }),
  snapshotStore = createSnapshotStore({ outputDir }) } = {}) {
  try {
    const eligibilityNow = clock()
    const settings = await settingsStore.read()
    const missedCycles = []
    for (const cycle of expiredCyclesAt(eligibilityNow)) for (const queue of QUEUES) {
      missedCycles.push(await occurrenceStore.miss(cycle, eligibilityNow, queue))
    }
    const cycleAt = dueCycleAt(eligibilityNow)
    if (!cycleAt) return { status: 'idle', missedCycles }
    const items = await reconcile({ occurrenceStore, settings, cycleAt, now: eligibilityNow })
    const eligible = items.filter(({ queue, item }) => enabledFor(settings, cycleAt, queue) && !final(item))
    if (!eligible.length) return completedResult(items, settings, cycleAt)
    if (reused || projection?.health?.status !== 'ok') return { status: 'deferred', reason: 'fresh_projection_required' }
    // Validate the current publication even when the original immutable snapshot is retained for retry.
    let sections
    try {
      createReminderSnapshot({ projection })
      sections = await prepare({ eligible, projection, snapshotStore, occurrenceStore,
        cycleAt, now: eligibilityNow })
    } catch (error) { return { status: 'deferred', reason: error.message } }
    return await deliverBatches({ sections, settingsStore, occurrenceStore, cycleAt,
      now: eligibilityNow, clock, clients, env,
      operationalBaseUrl: operationalBaseUrl ?? env.CUSTOMER_DEFECT_TRIAGE_BASE_URL })
  } catch (error) { return failure(error) }
}
