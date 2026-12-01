// Pure release planning: read CHANGELOG "## Unreleased", decide the semver bump,
// and rewrite the changelog. No I/O; lib/release/cutRelease.mjs does the effects.
//
// Bump rule (owner decision 2026-12-01):
//   ### Breaking (with a bullet)                 → major
//   ### Added / ### Changed / ### Removed bullet → minor
//   anything else with a bullet (### Fixed …)    → patch
//   empty Unreleased                             → no release
// MIN_VERSION is never touched here; the owner raises it by hand (ADR 0062).

const UNRELEASED = /^## Unreleased[ \t]*$/m
const MINOR_HEADINGS = new Set(['added', 'changed', 'removed'])

const splitAtUnreleased = (changelog) => {
  const m = UNRELEASED.exec(changelog)
  if (!m) return null
  const start = m.index + m[0].length
  const rest = changelog.slice(start)
  const next = rest.search(/^## /m)
  const end = next < 0 ? changelog.length : start + next
  return { before: changelog.slice(0, m.index), body: changelog.slice(start, end), after: changelog.slice(end) }
}

export const unreleasedSection = (changelog) => {
  const parts = splitAtUnreleased(changelog)
  return parts ? parts.body.trim() : null
}

// Headings that have at least one bullet under them, lower-cased.
const headingsWithBullets = (section) =>
  section.split('\n').reduce(({ current, found }, line) => {
    const h = line.match(/^###\s+(.+?)\s*$/)
    if (h) return { current: h[1].toLowerCase(), found }
    if (/^\s*[-*]\s+\S/.test(line)) return { current, found: [...found, current ?? ''] }
    return { current, found }
  }, { current: null, found: [] }).found

export const bumpKind = (section) => {
  const headings = headingsWithBullets(section)
  if (headings.length === 0) return 'none'
  if (headings.includes('breaking')) return 'major'
  if (headings.some((h) => MINOR_HEADINGS.has(h))) return 'minor'
  return 'patch'
}

export const nextVersion = (version, kind) => {
  const parts = String(version).trim().replace(/^v/, '').split('.')
  if (parts.length < 2 || parts.some((p) => !/^\d+$/.test(p))) throw new Error(`VERSION is not numeric: ${version}`)
  const [major, minor, patch = 0] = parts.map(Number)
  if (kind === 'major') return `${major + 1}.0.0`
  if (kind === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

export const cutChangelog = (changelog, version, date) => {
  const { before, body, after } = splitAtUnreleased(changelog)
  return `${before}## Unreleased\n\n## v${version} — ${date}\n\n${body.trim()}\n\n${after}`
}

export const planRelease = ({ version, changelog, date, existingTags = [] }) => {
  const section = unreleasedSection(changelog)
  if (section === null) return { kind: 'error', reason: 'CHANGELOG.md has no "## Unreleased" heading' }
  const bump = bumpKind(section)
  if (bump === 'none') return { kind: 'skip', reason: 'CHANGELOG "## Unreleased" is empty' }
  const from = String(version).trim()
  const to = nextVersion(from, bump)
  const tag = `v${to}`
  if (existingTags.includes(tag)) return { kind: 'error', reason: `tag ${tag} already exists` }
  return { kind: 'release', bump, from, to, tag, changelog: cutChangelog(changelog, to, date), notes: section }
}
