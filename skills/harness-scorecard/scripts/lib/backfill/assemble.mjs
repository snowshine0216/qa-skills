// The records the backfill would write (design-backfill.md T35). Pure. Per chosen run: a transcript run keeps the
// records its skill's own gather path priced, marked backfill-owned (context.backfill_from 'transcript', so a re-run
// recognises and rewrites them identically, and harness_version 'unknown', decision 6); a ledger run must have built
// at most one record, which gets the ledger cost (overlay.mjs). A run that built nothing is fine when a shared unit
// carries its cost; if it has its own priced amount that nothing carries, it is UNRECORDABLE. Each shared unit is
// one shared_session record in its host folder. Every record is validated here, before any write.
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { HARNESS_UNKNOWN, overlayLedgerCost } from './overlay.mjs'
import { buildSharedRecord } from './sharedRecord.mjs'

export const TRANSCRIPT_MARK = 'transcript'
// The last three come from the write plan (writeIo.mjs planProblems): a record that cannot be written stops them all.
export const BLOCKING_CODES = Object.freeze(['UNRECORDABLE', 'INVALID', 'MULTIPLE_RECORDS', 'PLAN_ROUNDS_SPLIT', 'BUILD_FAILED', 'LIVE_RECORD', 'OUTSIDE_OUTPUT', 'MISSING_FOLDER'])

/** problem → true when it stops the backfill (no write). */
export const isBlocking = (problem) => BLOCKING_CODES.includes(problem.code)

const NONE = Object.freeze({ records: [], problems: [] })
const ownUsd = (run) => (run?.attempts ?? []).reduce((a, b) => a + (Number.isFinite(b.usd) ? b.usd : 0), 0)

/** A transcript-priced record, marked as backfill-owned; its cost is left as the skill priced it. */
export const markTranscript = (record) => ({
  ...record, harness_version: HARNESS_UNKNOWN, context: { ...record.context, backfill_from: TRANSCRIPT_MARK, backfill_source: TRANSCRIPT_MARK },
})

const itemOf = (run, kind) => (record) => ({ skill: run.skill, runDir: run.runDir, kind, targetRunDir: run.runDir, record })
const problemOf = (run, code, detail = null) => ({ skill: run.skill, runDir: run.runDir, code, detail })

const transcriptRun = (run, built, ledgerRun) => {
  const items = built.records.map(markTranscript).map(itemOf(run, 'transcript'))
  return { items, problems: items.length === 0 && ownUsd(ledgerRun) > 0 ? [problemOf(run, 'UNRECORDABLE', 'transcript run built no record')] : [] }
}

const ledgerRun = (run, built) => {
  if (built.records.length > 1) return { items: [], problems: [problemOf(run, 'MULTIPLE_RECORDS', `${built.records.length} records for one ledger cost`)] }
  if (built.records.length === 1) return { items: [itemOf(run, 'ledger')(overlayLedgerCost(built.records[0], run))], problems: [] }
  return { items: [], problems: ownUsd(run) > 0 ? [problemOf(run, 'UNRECORDABLE', 'built no record for its own priced amount')] : [] }
}

const runPart = (run, built, ledgerOnly) => {
  const own = built.get(run.runDir) ?? NONE
  const part = run.source === 'transcript'
    ? transcriptRun(run, own, ledgerOnly.runs.find((r) => r.runDir === run.runDir))
    : ledgerRun(run, own)
  return { items: part.items, problems: [...own.problems.map((p) => problemOf(run, p.code, p.detail ?? null)), ...part.problems] }
}

const sharedItem = (unit) => ({ skill: unit.skill, runDir: unit.hostRunDir, kind: 'shared', targetRunDir: unit.hostRunDir, record: buildSharedRecord(unit) })

const invalidProblem = ({ item, errors }) => ({ skill: item.skill, runDir: item.runDir, code: 'INVALID', detail: `${item.record?.task_id}: ${errors.join('; ')}` })

/** { chosen, ledgerOnly (chooseCosts without transcripts), built: Map runDir → { records, problems }, skills } → { items, problems }. */
export const assembleItems = ({ chosen, ledgerOnly, built, skills = null }) => {
  const keep = (skill) => skills === null || skills.includes(skill)
  const parts = chosen.runs.filter((r) => keep(r.skill)).map((run) => runPart(run, built, ledgerOnly))
  const checked = [...parts.flatMap((p) => p.items), ...chosen.shared.filter((u) => keep(u.skill)).map(sharedItem)]
    .map((item) => ({ item, errors: validateTaskMetrics(item.record) }))
  return {
    items: checked.filter((c) => c.errors.length === 0).map((c) => c.item),
    problems: [...parts.flatMap((p) => p.problems), ...checked.filter((c) => c.errors.length > 0).map(invalidProblem)],
  }
}
