// `schedule due --profile <p> [--force]` (T24, SPEC-scheduler "Headless sessions"): the gate
// scheduled.sh asks before it starts a scheduled session. Read-only: the settings in effect, the
// profile's newest run.json files and the clock. Output: the gate verdict (due.mjs), the slot a log
// line serves (logSlot), when a run last reached rendered, the unfinished run of the current slot
// to resume (open, with phase 'review' for session A or 'hand' for session B only) and the newest run
// (latest). A run of the slot waiting for its hand check makes the gate due ('hand-pending') while the
// schedule is enabled and the slot's 24 h window is open (pilot 2026-11-19).
// fileReady (SPEC-actions F4): session C's work list on every fire, due or not: the approved tickets of the
// profile's runs of the last 30 days when handoff.jira is configured (file/readyIo.mjs), newest run first.
// fixReady (SPEC-actions F5): session D's, likewise: the approved fixes of an approved-draft profile, oldest
// approval first, one per TC, at most handoff.fix.maxPerRun (fix/readyIo.mjs).
// fileHeld (Checkpoint F O1): approved filings the newest run carrying the TC holds back (reclassified), listed so
// the owner sees them. The recent runs are read once for all three (Checkpoint F O3).
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { due } from '../schedule/due.mjs'
import { handPendingRun, lastRenderedAt, logSlot, openRun, runFacts } from '../schedule/gateRuns.mjs'
import { runFoldersNewestFirst } from './knownCandidates.mjs'
import { recentIndicatedRuns } from '../actions/recentRunsIo.mjs'
import { jiraConfigured } from '../handoff/policy.mjs'
import { fileHeldIn, fileReadyIn } from '../file/readyIo.mjs'
import { fixReadyIn, isApprovedDraft } from '../fix/readyIo.mjs'
import { roundVerdict } from './roundGateIo.mjs'

const RUN_LIMIT = 20
const WINDOW_MS = 24 * 60 * 60 * 1000

/** The run a due session continues: an unfinished review (phase review) or a pending hand check (phase hand). */
const openOf = (facts, slot) => {
  const review = openRun(facts, slot)
  if (review) return { ...review, phase: 'review' }
  const hand = handPendingRun(facts, slot)
  return hand ? { ...hand, phase: 'hand' } : null
}

const handRetry = (gate, settings, facts, slot, nowMs) =>
  !gate.due && gate.reason === 'not-due' && settings.enabled && slot !== null && nowMs - Date.parse(slot) < WINDOW_MS && handPendingRun(facts, slot) !== null

/** The newest runs of a profile as runFacts, newest first (folders without a readable run.json skipped). */
export const profileRunFacts = async (dataRoot, profile) => {
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, profile)
  const folders = runFoldersNewestFirst(await listNames(dir)).slice(0, RUN_LIMIT)
  const runs = await Promise.all(folders.map(async (f) => ({ runDir: join(dir, f), run: await readJsonOrNull(join(dir, f, 'run.json')) })))
  return runs.filter((r) => r.run?.apiVersion === 'automation-review/v1').map((r) => runFacts(r.run, r.runDir))
}

// The recent runs, read once, only when a work list can use them.
const recentOf = (c, d, now) => {
  if (!jiraConfigured(c.profile) && !isApprovedDraft(c.profile)) return null
  return (d.readRecent ?? recentIndicatedRuns)({ dataRoot: c.dataRoot, profile: c.profile, now })
}

// The round gate (SPEC D2): only a plain due fire (not forced, no run to resume, no hand check waiting) reads the round.
// A pending round before schedule.roundDeadline, or one with nothing new, is not due: round-pending / round-already-reviewed.
const roundGateFor = async (c, d, args, { gate, retry, nowMs }) => {
  if (args.force || retry || !gate.due) return null
  return roundVerdict(c, d, { slot: gate.slot, now: nowMs })
}

/** c: { profile, dataRoot, settings } (schedule.mjs context); d: { now, readRecent?, readRound? }. */
export const scheduleDue = async (c, d, args) => {
  const now = d.now()
  const recent = await recentOf(c, d, now)
  const facts = await profileRunFacts(c.dataRoot, c.profile.id)
  const lastRendered = lastRenderedAt(facts)
  const gate = due({ settings: c.settings, timeZone: c.profile.timeZone, lastRendered, now: now.getTime(), force: args.force })
  const slotForLog = logSlot(c.settings, c.profile.timeZone, now.getTime())
  const retry = handRetry(gate, c.settings, facts, slotForLog, now.getTime())
  const open = gate.due || retry ? openOf(facts, gate.slot ?? slotForLog) : null
  // A run to resume is not held back by the round: only a fresh start asks it.
  const round = open ? null : await roundGateFor(c, d, args, { gate, retry, nowMs: now.getTime() })
  const held = round !== null && !round.proceed
  const isDue = (gate.due || retry) && !held
  return {
    exitCode: 0, command: 'schedule due', profile: c.profile.id, timeZone: c.profile.timeZone, settings: c.settings,
    due: isDue, reason: held ? round.reason : retry ? 'hand-pending' : gate.reason, slot: gate.slot, logSlot: slotForLog, lastRendered,
    open: isDue ? open : null, latest: facts[0] ?? null, ...(round ? { round } : {}),
    fileReady: fileReadyIn(recent, c.profile), fileHeld: fileHeldIn(recent, c.profile), fixReady: fixReadyIn(recent, c.profile),
  }
}
