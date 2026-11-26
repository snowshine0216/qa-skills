// `pending` (#1268), pure: which manifest a run awaits outputs for, when it was dispatched, and
// the status of each request's output_file.
//   awaitingManifest  run.json → { stage, file (run-relative), batch?, recorded } or null. The file
//                     names come from the modules that write them (judge, judge repair, synth, synth
//                     repair; hand batches and their retry rounds: hand/batch.mjs). recorded = the
//                     dispatch time run.json keeps for that manifest (judgment.preparedAt,
//                     judgment.repair.preparedAt, synthesis.preparedAt, synthesis.repair.preparedAt,
//                     hand.startedAt for batch 1), or null: a hand batch n > 1 (every batch manifest is
//                     written at `hand`) and a hand retry round record none.
//   dispatchTime      the recorded time, else the manifest file's mtime; the source is reported.
//   outputStatus      missing (no file) · written-since-dispatch (mtime >= dispatch) · stale (older:
//                     e.g. an invalid first output still in place in a repair or retry round).
//   requestView       label, caseId / cluster as the request has them, output_file, status, writtenAt;
//                     a judge request whose output is missing or stale also names its frozen input
//                     (bytes, images), so a missing output can be set against the prompt size.
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { batchInfo, batchManifestFile, retryManifestFile } from '../hand/batch.mjs'
import { MANIFEST_FILE } from '../judgment/manifest.mjs'
import { REPAIR_MANIFEST_FILE } from '../judgment/repair.mjs'
import { SYNTH_MANIFEST_FILE } from '../judgment/synth.mjs'
import { SYNTH_REPAIR_MANIFEST_FILE } from '../judgment/synthRepair.mjs'

export const MTIME_SOURCE = 'manifest mtime'
const WRITTEN = 'written-since-dispatch'
const JUDGE_STAGES = new Set(['judge', 'judge-repair'])

const recordedAt = (at, field) => (typeof at === 'string' ? { at, source: `run.json ${field}` } : null)

const judgeManifest = (run) => (run.state === 'awaiting-repair'
  ? { stage: 'judge-repair', file: REPAIR_MANIFEST_FILE, recorded: recordedAt(run.judgment?.repair?.preparedAt, 'judgment.repair.preparedAt') }
  : { stage: 'judge', file: MANIFEST_FILE, recorded: recordedAt(run.judgment?.preparedAt, 'judgment.preparedAt') })

const synthManifest = ({ synthesis }) => (synthesis?.repair
  ? { stage: 'synth-repair', file: SYNTH_REPAIR_MANIFEST_FILE, recorded: recordedAt(synthesis.repair.preparedAt, 'synthesis.repair.preparedAt') }
  : { stage: 'synth', file: SYNTH_MANIFEST_FILE, recorded: recordedAt(synthesis?.preparedAt, 'synthesis.preparedAt') })

const handManifest = ({ hand }) => {
  if (!hand || hand.manifest === null) return null
  const batch = batchInfo(hand)
  if (hand.retry) return { stage: 'hand-retry', file: retryManifestFile(batch.index), batch, recorded: null }
  const recorded = batch.index === 1 ? recordedAt(hand.startedAt, 'hand.startedAt') : null
  return { stage: 'hand', file: batchManifestFile(batch.index), batch, recorded }
}

const BY_STATE = Object.freeze({
  'awaiting-judgment': judgeManifest,
  'awaiting-repair': judgeManifest,
  'awaiting-synthesis': synthManifest,
  'awaiting-hand': handManifest,
})

/** The manifest the run awaits outputs for, or null when it awaits none. */
export const awaitingManifest = (run) => BY_STATE[run.state]?.(run) ?? null

/** @returns {{ at: string, ms: number, source: string }} */
export const dispatchTime = (recorded, manifestMtimeMs) => {
  const ms = recorded ? Date.parse(recorded.at) : Number.NaN
  if (Number.isFinite(ms)) return { at: recorded.at, ms, source: recorded.source }
  return { at: new Date(manifestMtimeMs).toISOString(), ms: manifestMtimeMs, source: MTIME_SOURCE }
}

/** @param {number|null} mtimeMs the output file's mtime, null when there is no file */
export const outputStatus = (mtimeMs, dispatchMs) => {
  if (mtimeMs === null) return 'missing'
  return mtimeMs >= dispatchMs ? WRITTEN : 'stale'
}

/** The images a judge input references, or null when it has no images list. */
export const imageCount = (input) => (Array.isArray(input?.images) ? input.images.length : null)

/** A judge request (round 1 or repair) whose output is not there yet: its input facts are wanted. */
export const wantsInputFacts = (stage, status) => JUDGE_STAGES.has(stage) && status !== WRITTEN

const idsOf = (request) => ({
  ...(typeof request.caseId === 'string' ? { caseId: request.caseId } : {}),
  ...(typeof request.cluster === 'string' ? { cluster: request.cluster } : {}),
})

/** The output_file the agent writes (dispatch.args.output_file), or null. */
export const outputFileOf = (request) => dispatchOf(request).args?.output_file ?? null

/**
 * @param {{ request, mtimeMs: number|null, dispatchMs: number, input?: { file, bytes, images } }} args
 *   input: given by the caller only for a judge request whose output is missing or stale
 */
export const requestView = ({ request, mtimeMs, dispatchMs, input }) => {
  const status = outputStatus(mtimeMs, dispatchMs)
  return {
    label: dispatchOf(request).args?.label ?? null,
    ...idsOf(request),
    output_file: outputFileOf(request),
    status,
    ...(mtimeMs === null ? {} : { writtenAt: new Date(mtimeMs).toISOString() }),
    ...(input && status !== WRITTEN ? { input } : {}),
  }
}

const count = (views, status) => views.filter((v) => v.status === status).length

export const pendingSummary = (views) => {
  const missing = count(views, 'missing')
  const stale = count(views, 'stale')
  return { total: views.length, missing, written: count(views, WRITTEN), stale, ready: missing + stale === 0 }
}
