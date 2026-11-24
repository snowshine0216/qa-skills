// Stored samples → delivery-sample rows (SPEC-feature-delivery §5.3, T7). Pure. loadLedger derives them
// on read from <data dir>/delivery-samples.jsonl (they are never stored in the ledger) and applies the
// corrections over them like any row. One row per sampled attribution, id
//   delivery-sample:<release>:<sample at>:<defect>:<feature>
// so the owner's answer (facts.attributionCheck = right | wrong | cant-tell) is a correction on exactly
// that pair of that sample: answers from different samples never collide.
import { rowId } from '../../../../../lib/scorecard-ledger/rowId.mjs'
import { isReleaseName } from './releases.mjs'

export const SAMPLE_LANE = 'delivery-sample'
export const ATTRIBUTION_CHECK_FIELD = 'facts.attributionCheck'
export const CHECK_ANSWERS = Object.freeze(['right', 'wrong', 'cant-tell'])

const isText = (value) => typeof value === 'string' && value.trim() !== ''
const isInstant = (value) => isText(value) && /T/.test(value) && !Number.isNaN(Date.parse(value))
const isLine = (l) => l !== null && typeof l === 'object' && isInstant(l.at) && isReleaseName(l.release) && Array.isArray(l.attributions)
const isAttribution = (a) => a !== null && typeof a === 'object' && isText(a.defectKey) && isText(a.featureKey) && isText(a.method)

export const sampleRowId = (release, at, defectKey, featureKey) => rowId(SAMPLE_LANE, release, at, defectKey, featureKey)

const rowOf = (line) => (a) => ({
  id: sampleRowId(line.release, line.at, a.defectKey, a.featureKey), lane: SAMPLE_LANE, date: line.at.slice(0, 10),
  project: a.featureKey.split('-')[0], view: null, job: null, model: null,
  facts: { release: line.release, sampleAt: line.at, seed: line.seed ?? null, defectKey: a.defectKey, featureKey: a.featureKey, metric: a.metric ?? null, method: a.method, reason: a.reason ?? null },
  source: { kind: SAMPLE_LANE, ref: `delivery-samples.jsonl:${line.release}:${line.at}`, hash: null, readAt: line.at },
})

// lines: the parsed delivery-samples.jsonl lines; a malformed line or attribution is skipped.
export const sampleRows = (lines) => lines.filter(isLine).flatMap((line) => line.attributions.filter(isAttribution).map(rowOf(line)))

const ofRelease = (rows, release) => rows.filter((r) => r.lane === SAMPLE_LANE && r.facts?.release === release)

export const latestSampleAt = (rows, release) => ofRelease(rows, release).map((r) => r.facts.sampleAt).sort().at(-1) ?? null

// The rows of the release's newest sample (corrected rows carry the answers).
export const latestSampleRows = (rows, release) => {
  const at = latestSampleAt(rows, release)
  return ofRelease(rows, release).filter((r) => r.facts.sampleAt === at)
}

export const isAnswered = (row) => CHECK_ANSWERS.includes(row.facts?.attributionCheck)

export const hasUnanswered = (rows, release) => latestSampleRows(rows, release).some((r) => !isAnswered(r))

export const sampleReleases = (rows) => [...new Set(rows.filter((r) => r.lane === SAMPLE_LANE).map((r) => r.facts?.release))]
