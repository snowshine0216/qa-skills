// schedule-log.jsonl lines → `areview-schedule` rows (SPEC-scheduler, clarified in T21). Pure. One row
// per valid line; the row date is the slot's day in Asia/Shanghai (the profiles' time zone). The due
// slots themselves depend on the as-of day, so areview.on-schedule works them out at status time.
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
