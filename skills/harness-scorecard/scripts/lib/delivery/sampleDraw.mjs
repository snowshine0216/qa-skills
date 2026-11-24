// "Check a sample" (SPEC-feature-delivery §5.3, §13 answer 3, T7). Pure. The owner checks attributions by
// sampling: up to SAMPLE_SIZE features at random from those with ≥ 1 attribution (R2 or customer), and
// every attribution of the drawn features. The draw is seeded (mulberry32 over a 32-bit seed the server
// generates and stores), so the same seed over the same attributions gives the same sample.
// A (defect, feature) pair both R2 and customer attribute is one attribution, kept as R2 (it is asked once).
import { customerAttributions, r2Regressions } from '../metrics/delivery/attributed.mjs'

export const SAMPLE_SIZE = 5
const R2 = 'regression.after-delivery'
const CUSTOMER = 'customer.by-feature'

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const byPair = (a, b) => byKey(a.featureKey, b.featureKey) || byKey(a.defectKey, b.defectKey)
const pairOf = (a) => `${a.featureKey}\u0000${a.defectKey}`
const firstPerPair = (list) => [...new Map([...list].reverse().map((a) => [pairOf(a), a])).values()]

// → [{ defectKey, featureKey, metric, method, reason }], by feature then defect.
export const releaseAttributions = (rows, release) => {
  const r2 = [...r2Regressions(rows, release).values()].flat()
    .map((a) => ({ defectKey: a.key, featureKey: a.featureKey, metric: R2, method: a.method, reason: a.reason }))
  const customer = customerAttributions(rows, release).filter((c) => c.attribution.featureKey)
    .map(({ defect, attribution: a }) => ({ defectKey: defect.key, featureKey: a.featureKey, metric: CUSTOMER, method: a.method, reason: a.reason }))
  return firstPerPair([...r2, ...customer]).sort(byPair)
}

// mulberry32: one step from a 32-bit state → { value in [0, 1), state }.
const step = (state) => {
  const next = (state + 0x6d2b79f5) >>> 0
  const a = Math.imul(next ^ (next >>> 15), next | 1)
  const b = a ^ (a + Math.imul(a ^ (a >>> 7), a | 61))
  return { value: ((b ^ (b >>> 14)) >>> 0) / 4294967296, state: next }
}

const randoms = (seed, count) => Array.from({ length: count }).reduce(
  (acc) => { const s = step(acc.state); return { state: s.state, values: [...acc.values, s.value] } },
  { state: seed >>> 0, values: [] },
).values

// Draw without replacement: each random picks one of the keys still left.
const pick = (keys, seed, size) => randoms(seed, Math.min(size, keys.length)).reduce((acc, r) => {
  const i = Math.floor(r * acc.left.length)
  return { left: acc.left.filter((_, j) => j !== i), drawn: [...acc.drawn, acc.left[i]] }
}, { left: keys, drawn: [] }).drawn

// attributions: releaseAttributions; seed: a 32-bit unsigned integer → { features, attributions }.
export const drawSample = ({ attributions, seed, size = SAMPLE_SIZE }) => {
  const keys = [...new Set(attributions.map((a) => a.featureKey))].sort(byKey)
  const drawn = new Set(pick(keys, seed, size))
  return {
    features: [...drawn].sort(byKey),
    attributions: firstPerPair(attributions.filter((a) => drawn.has(a.featureKey))).sort(byPair),
  }
}

export const isSeed = (value) => Number.isSafeInteger(value) && value >= 0 && value < 4294967296

// The stored line of delivery-samples.jsonl.
export const sampleLine = ({ release, seed, draw, at }) => ({
  at, release, seed, features: draw.features,
  attributions: draw.attributions.map(({ defectKey, featureKey, metric, method, reason }) => ({ defectKey, featureKey, metric, method, reason })),
})
