// Pure: MSTR_PLATFORM_VERSION order. Versions compare numerically by dotted parts
// ('11.6.1200.0167' > '11.6.1200.0162', '11.10' > '11.9'); a missing part counts as 0.
// null, undefined and '' are not versions and never form a round (SPEC D2, assumption 3).

const NUMERIC = /^\d+$/

const comparePart = (a, b) => {
  if (NUMERIC.test(a) && NUMERIC.test(b)) return Math.sign(Number(a) - Number(b))
  if (a === b) return 0
  return a > b ? 1 : -1
}

/** -1, 0 or 1 for two version strings. */
export const compareVersions = (a, b) => {
  const left = String(a).split('.')
  const right = String(b).split('.')
  const length = Math.max(left.length, right.length)
  const parts = Array.from({ length }, (_, i) => comparePart(left[i] ?? '0', right[i] ?? '0'))
  return parts.find((c) => c !== 0) ?? 0
}

/** True for a non-blank version string. */
export const isPlatformVersion = (value) => typeof value === 'string' && value.trim() !== ''

/** The newest version in a list, ignoring non-versions; null when there is none. */
export const newestVersion = (values) =>
  values.filter(isPlatformVersion).reduce((best, v) => (best === null || compareVersions(v, best) > 0 ? v : best), null)
