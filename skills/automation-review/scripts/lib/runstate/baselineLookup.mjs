// Baseline lookup for clearance (SPEC-outcomes "Baseline updated", T22b): for an areview IMAGE call
// whose pass is seen, GET /baselines/<key>.json for each Spectre shot, read-only through io.spectre
// (profile proxy, profile Spectre host, no redirects). Unknown is never guessed: a shot without row
// facts or a record that cannot be read keeps baselineTestId null (a warning), a call without shots
// or with a shot URL that is not a Spectre shot gets { updated: null, shots: [] }. Never throws.
import { baselineKeyOf, baselineShotOf, baselineUrlOf, baselineValueOf, shotRefOf } from '../outcomes/spectreBaseline.mjs'

const mapSeries = (items, fn) => items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

/** Does this call get a value.baseline? */
export const wantsBaseline = (call) => call.origin === 'areview' && call.class === 'IMAGE'

const readRecord = async (spectre, ref, key) => {
  if (!key || typeof spectre?.fetchPage !== 'function') return { record: null }
  try {
    return { record: JSON.parse(await spectre.fetchPage(baselineUrlOf(ref, key))) }
  } catch (error) {
    return { record: null, error: error.message }
  }
}

const shotBaseline = (spectre, call) => async ({ ref, facts }) => {
  const key = baselineKeyOf(ref, facts)
  const { record, error } = await readRecord(spectre, ref, key)
  const reason = !key ? 'no row facts on the saved run page' : error
  const warning = reason ? `clearance: baseline of ${call.id} shot ${ref.testId} not read (${reason})` : null
  return { shot: baselineShotOf(ref.testId, key, record), warning }
}

/** @returns {Promise<{ baseline, warnings }>} */
export const lookupBaseline = async (call, spectre) => {
  const refs = (call.shots ?? []).map((s) => ({ ref: shotRefOf(s.url), facts: s.facts ?? null }))
  if (refs.length === 0 || refs.some((r) => r.ref === null)) return { baseline: baselineValueOf([]), warnings: [] }
  const read = await mapSeries(refs, shotBaseline(spectre, call))
  return { baseline: baselineValueOf(read.map((r) => r.shot)), warnings: read.map((r) => r.warning).filter(Boolean) }
}
