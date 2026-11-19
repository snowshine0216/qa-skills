// schedule-log.jsonl lines → `areview-schedule` rows (SPEC-scheduler, clarified in T21) and
// schedule-settings.jsonl lines → `areview-schedule-settings` rows (T23, "Owner change 2026-11-19").
// Pure. One row per valid line; the row date is the slot's (or the change's) day in Asia/Shanghai (the
// profiles' time zone). The due slots depend on the as-of day and the settings history, so
// areview.on-schedule works them out at status time.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const shanghaiDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(iso))

const rowOf = (v, ref, readAt) => ({
  id: rowId('areview-schedule', v.profile, v.slot, v.session ?? 'gate', v.startedAt), lane: 'areview-schedule',
  date: shanghaiDay(v.slot), project: null, view: null, job: null, model: null,
  facts: {
    profile: v.profile, slot: v.slot, session: v.session, runId: v.runId, state: v.state,
    startedAt: v.startedAt, endedAt: v.endedAt, exitCode: v.exitCode, reason: v.reason ?? null,
  },
  source: { kind: 'areview-schedule', ref, hash: null, readAt },
})

/** Valid schedule-log lines [{ n, value }] of file `ref` → rows (a repeated line keeps its first). */
export const scheduleRows = (lines, ref, readAt) => [...lines
  .map((l) => rowOf(l.value, `${ref}#L${l.n}`, readAt))
  .reduce((byId, row) => (byId.has(row.id) ? byId : new Map(byId).set(row.id, row)), new Map()).values()]

// `line` keeps the file order, so two changes with the same changedAt resolve to the later line.
const settingsRowOf = (v, n, ref, readAt) => ({
  id: rowId('areview-schedule-settings', v.profile, v.changedAt, String(n)), lane: 'areview-schedule-settings',
  date: shanghaiDay(v.changedAt), project: null, view: null, job: null, model: null,
  facts: { profile: v.profile, enabled: v.enabled, days: [...v.days], at: v.at, changedAt: v.changedAt, by: v.by, line: n },
  source: { kind: 'areview-schedule-settings', ref: `${ref}#L${n}`, hash: null, readAt },
})

/** Valid schedule-settings lines [{ n, value }] of file `ref` → rows, one per line. */
export const scheduleSettingsRows = (lines, ref, readAt) => lines.map((l) => settingsRowOf(l.value, l.n, ref, readAt))
