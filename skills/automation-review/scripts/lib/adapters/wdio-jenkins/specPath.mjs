// One spec path spelling: repo-relative under the profile specRoot. Pure.
// Consoles spell the same spec three ways: `file:///specs/regression/…` (FAILED
// in chrome), `specs/regression/…` (Failed Detail) and a short form relative to
// the config directory (Failed Spec Files, e.g. `reportDerivedElements/X.spec.js`).
// The short form is resolved by whole-segment suffix against the known full paths.

const stripPrefixes = (raw, specRoot) =>
  String(raw ?? '')
    .trim()
    .replace(/^file:\/\//, '')
    .replace(/^\/+/, '')
    .replace(new RegExp(`^${specRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`), '')

/** @returns {string|null} `<specRoot>/specs/…` or null when the short form matches nothing. */
export const normalizeSpecPath = (raw, specRoot, knownFull = []) => {
  const path = stripPrefixes(raw, specRoot)
  if (!path) return null
  if (path.startsWith('specs/')) return `${specRoot}/${path}`
  const match = knownFull.map((k) => stripPrefixes(k, specRoot)).find((k) => k.endsWith(`/${path}`))
  return match ? `${specRoot}/${match}` : null
}
