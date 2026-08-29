// PURE: classify patch paths as unit-test suppressors vs implementation source.
const UNIT_FILE = /(?:\.(?:test|spec)|_test|_spec)\.[^/]+$|(?:Test|Tests)\.(?:cpp|java)$/i
const UNIT_DIR = /(?:^|\/)(?:__tests__|unit|unittests)(?:\/|$)/i
const E2E_DIR = /(?:^|\/)(?:wdio|playwright|cypress|e2e|integration)(?:\/|$)/i
const SOURCE_EXT = /\.(?:c|cc|cpp|cxx|h|hpp|java|js|jsx|mjs|cjs|ts|tsx|py)$/i
const EXCLUDED_EXT = /\.(?:fdb|md|css|scss|sass|less|png|jpe?g|gif|svg|webp|ico|snap)$/i
const LOCKFILE = /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock)$/i
const LOCALE_JSON = /(?:^|\/)(?:locale|locales|i18n|l10n|lang)(?:\/[^/]+)?[^/]*\.json$|(?:^|\/)[^/]*strings[^/]*\.json$/i
function normalize(path) {
  return String(path ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
}

function diffGitMatches(text) {
  return [...String(text ?? '').matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)]
}

function isE2ePath(path) {
  return E2E_DIR.test(path)
}

export function isUnitTestPath(path) {
  const value = normalize(path)
  if (!value || isE2ePath(value)) return false
  return UNIT_FILE.test(value) || UNIT_DIR.test(value)
}

export function isImplementationSourcePath(path) {
  const value = normalize(path)
  if (!value) return false
  if (isUnitTestPath(value) || isE2ePath(value)) return false
  if (EXCLUDED_EXT.test(value) || LOCKFILE.test(value) || LOCALE_JSON.test(value)) return false
  if (value.endsWith('.json') || value.endsWith('.fdb')) return false
  return SOURCE_EXT.test(value)
}

export function extractFileDiffs(patchText) {
  const text = String(patchText ?? '')
  const matches = diffGitMatches(text)
  return matches.map((match, index) => {
    const path = match[2] !== '/dev/null' ? match[2] : match[1]
    const end = index + 1 < matches.length ? matches[index + 1].index : text.length
    return { path, text: text.slice(match.index, end) }
  }).filter((file) => file.path && file.path !== '/dev/null')
}

export function extractDiffGitPaths(patchText) {
  return extractFileDiffs(patchText).map((file) => file.path)
}
