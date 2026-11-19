// run.json → plain run facts and `areview-run` rows (SPEC-review-run "Run folder and state", T21).
// Pure. Only plain values leave: the state, the created / re-rendered instants from history and the
// phases with a lowercase name and ISO times (run.json errors and other free text never do). A run is
// complete at `re-rendered` (the last state); nothing is guessed: a missing time stays null.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { isIsoUtc } from '../usage/values.mjs'

const COMPLETE = 're-rendered'
const PHASE_NAME = /^[a-z][a-z-]{0,31}$/

const timeOf = (entry) => (isIsoUtc(entry?.at) ? entry.at : null)
const list = (v) => (Array.isArray(v) ? v : [])

const phaseOf = (p) => (PHASE_NAME.test(p?.name ?? '') && isIsoUtc(p.startedAt) && isIsoUtc(p.endedAt)
  ? [{ name: p.name, startedAt: p.startedAt, endedAt: p.endedAt }] : [])

/** A parsed run.json → { state, complete, startedAt, endedAt, phases }. */
export const runFacts = (value) => {
  const history = list(value?.history)
  const complete = value?.state === COMPLETE
  return {
    state: typeof value?.state === 'string' ? value.state : null,
    complete,
    startedAt: timeOf(history.find((h) => h?.state === 'created')),
    endedAt: complete ? timeOf(history.findLast((h) => h?.state === COMPLETE)) : null,
    phases: list(value?.phases).flatMap(phaseOf),
  }
}

const rowOf = (run, readAt) => ({
  id: rowId('areview-run', run.profile, run.runId.slice(run.profile.length + 1)), lane: 'areview-run',
  date: run.run.reviewDate, project: null, view: null, job: null, model: null,
  facts: { runId: run.runId, profile: run.profile, ...run.runFile.facts },
  source: { kind: 'areview-run', ref: run.runFile.ref, hash: run.runFile.hash ?? null, readAt },
})

/** Runs whose run.json records a state and its created instant → one row each (nothing to time otherwise). */
export const runRows = (runs, readAt) => runs.filter((r) => r.runFile?.facts.state && r.runFile.facts.startedAt).map((r) => rowOf(r, readAt))
