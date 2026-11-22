// schedule-log.jsonl lines → `areview-schedule` rows (SPEC-scheduler, clarified in T21). Pure. One row
// per valid line; the row date is the slot's day in Asia/Shanghai (the profiles' time zone). No metric
// reads them since areview.on-schedule was removed (SPEC-verify-areview-cost D4); they name the run
// and session letter a scheduled session log joins to (§4.4).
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
