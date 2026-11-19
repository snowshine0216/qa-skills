// The scheduler gate (SPEC-scheduler "Owner change 2026-11-19"). Pure.
// Slots are the enabled weekdays at settings.at in the profile time zone. Due when enabled, the latest
// slot at or before now is under SLOT_WINDOW_HOURS old (sleep catch-up), and no run reached rendered
// (lastRendered: the instant of the last run at rendered or later, or null) at or after that slot.
// reason: 'disabled' | 'not-due' | 'due' | 'forced'; force overrides disabled and not-due.
import { SLOT_WINDOW_HOURS } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { latestSlotAtOrBefore } from '../../../../../lib/schedule/slots.mjs'

const WINDOW_MS = SLOT_WINDOW_HOURS * 3600 * 1000
const msOf = (t) => (typeof t === 'number' ? t : Date.parse(t))

const isOpen = (slot, nowMs, lastRendered) =>
  slot !== null && nowMs - Date.parse(slot) < WINDOW_MS && (lastRendered === null || msOf(lastRendered) < Date.parse(slot))

/** @returns {{ due: boolean, reason: 'disabled' | 'not-due' | 'due' | 'forced', slot: string | null }} */
export const due = ({ settings, timeZone, lastRendered = null, now, force = false }) => {
  const nowMs = msOf(now)
  const slot = settings.enabled ? latestSlotAtOrBefore(settings, timeZone, nowMs) : null
  if (force) return { due: true, reason: 'forced', slot }
  if (!settings.enabled) return { due: false, reason: 'disabled', slot: null }
  return isOpen(slot, nowMs, lastRendered) ? { due: true, reason: 'due', slot } : { due: false, reason: 'not-due', slot }
}
