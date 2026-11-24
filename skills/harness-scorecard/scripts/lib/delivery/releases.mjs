// Tracked releases of the Feature delivery tab (SPEC-feature-delivery §3, §3.1). Pure.
// The tracked list = the config's defaultReleases, then each delivery-releases.jsonl line replayed in
// order (add appends when absent, remove drops). A release is frozen more than 90 days after its
// release date; one without a known release date never freezes.
const RELEASE_RE = /^[0-9]{2}\.[0-9]{1,2}(\.[0-9]+)?$/
const DAY_MS = 24 * 60 * 60 * 1000
export const FREEZE_DAYS = 90

export const isReleaseName = (value) => typeof value === 'string' && RELEASE_RE.test(value)

const isChange = (line) => line !== null && typeof line === 'object' && ['add', 'remove'].includes(line.action) && isReleaseName(line.release)

const apply = (list, { action, release }) => {
  if (action === 'remove') return list.filter((r) => r !== release)
  return list.includes(release) ? list : [...list, release]
}

export const trackedReleases = (defaults = [], lines = []) =>
  lines.filter(isChange).reduce(apply, [...new Set(defaults.filter(isReleaseName))])

// Version order, newest first: 27.1 > 26.12.1 > 26.12 > 26.10 > 26.9 (numbers, not text).
const parts = (release) => release.split('.').map(Number)
export const byNewestRelease = (a, b) => {
  const [x, y] = [parts(a), parts(b)]
  const at = [0, 1, 2].find((i) => (x[i] ?? -1) !== (y[i] ?? -1))
  return at === undefined ? 0 : (y[at] ?? -1) - (x[at] ?? -1)
}

// The newest well-formed release of a list, or null.
export const newestRelease = (list = []) => list.filter(isReleaseName).sort(byNewestRelease)[0] ?? null

const dayMs = (day) => (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN)

// releaseDate, asOf: YYYY-MM-DD.
export const frozen = (releaseDate, asOf) => {
  const release = dayMs(releaseDate)
  const today = dayMs(asOf)
  if (Number.isNaN(release) || Number.isNaN(today)) return false
  return today - release > FREEZE_DAYS * DAY_MS
}
