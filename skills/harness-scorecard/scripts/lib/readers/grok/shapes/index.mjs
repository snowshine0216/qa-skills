// Review Bot summary JSON: detect the shape by key signature, then parse it. Pure.
// Order matters: more specific shapes first; counts-only is the last resort. An unknown shape
// is quarantined, never guessed.
import { countsOf, dateOf } from './common.mjs'
import { classificationsArray, classificationsBuckets, scriptProdFailures } from './part1.mjs'
import { countsOnly, failuresCls, itemsShape, notAssessedEntries, reBuckets } from './part2.mjs'
import { jenkinsView, viewFromFile } from './jenkinsView.mjs'

export const SHAPES = Object.freeze([jenkinsView, itemsShape, scriptProdFailures, classificationsArray, classificationsBuckets, failuresCls, reBuckets, countsOnly])

const HELPER_FILE = /^(parse_summary|parsed-summary)\.json$/
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export const detectShape = (json) => (isObject(json) ? SHAPES.find((s) => s.matches(json))?.id ?? null : null)

// File-name hint for the view when entries don't name one (ReportEditor reviews).
const defaultsFor = ({ fileName = '' } = {}) => (/reporteditor/i.test(fileName) ? { view: 'ReportEditor' } : {})

const helperResult = () => ({ ok: true, shape: 'console-parse-helper', skipped: true, date: null, counts: null, entries: [], warnings: [] })

export const parseSummary = (json, ctx = {}) => {
  if (HELPER_FILE.test(ctx.fileName ?? '')) return helperResult()
  const shape = isObject(json) ? SHAPES.find((s) => s.matches(json)) : null
  if (!shape) return { ok: false, reason: 'UNKNOWN_SUMMARY_SHAPE' }
  if (shape.id === 'jenkins-view') {
    return { ok: true, shape: shape.id, date: shape.date(json), view: viewFromFile(ctx), counts: shape.counts(json), entries: [], warnings: [{ reason: 'COUNTS_ONLY' }] }
  }
  const defaults = defaultsFor(ctx)
  const { entries, warnings } = shape.parse(json, defaults)
  const withNotAssessed = shape.id === 'counts-only' ? entries : [...entries, ...notAssessedEntries(json, defaults)]
  return { ok: true, shape: shape.id, date: dateOf(json), counts: countsOf(json), entries: withNotAssessed, warnings }
}
