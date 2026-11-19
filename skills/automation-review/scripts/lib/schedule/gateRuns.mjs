// What the scheduler gate needs from a profile's runs (T24, SPEC-scheduler "Headless sessions"). Pure.
//   runFacts       run.json → { runId, runDir, state, createdAt, renderedAt } (renderedAt: the first
//                  time the run reached rendered or a later state, from its history; null if never)
//   lastRenderedAt the latest renderedAt over the runs (the gate's lastRendered), or null
//   openRun        the newest unfinished run created at or after the slot: the scheduled session
//                  resumes it instead of starting a new run (a run still at `created` never gathered,
//                  so it is not resumable: a new run starts)
//   logSlot        the slot a schedule-log line serves: the latest weekday slot at or before the
//                  instant, from the days and time in effect even while disabled (a skip still names it)
import { SLOT_MET_STATES } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { latestSlotAtOrBefore } from '../../../../../lib/schedule/slots.mjs'
import { STATES } from '../runstate/state.mjs'

const RESUMABLE = Object.freeze(STATES.slice(STATES.indexOf('gathered'), STATES.indexOf('rendered')))

export const runFacts = (run, runDir) => ({
  runId: run.runId, runDir, state: run.state,
  createdAt: run.history?.[0]?.at ?? null,
  renderedAt: run.history?.find((h) => SLOT_MET_STATES.includes(h.state))?.at ?? null,
})

export const lastRenderedAt = (facts) =>
  facts.map((f) => f.renderedAt).filter(Boolean).toSorted((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null

/** facts: newest first. */
export const openRun = (facts, slot) => {
  if (slot === null) return null
  return facts.find((f) => RESUMABLE.includes(f.state) && f.createdAt !== null && Date.parse(f.createdAt) >= Date.parse(slot)) ?? null
}

export const logSlot = (settings, timeZone, at) => latestSlotAtOrBefore({ ...settings, enabled: true }, timeZone, at)
