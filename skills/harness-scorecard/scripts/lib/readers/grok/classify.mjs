// What a ~/Work/qa-runs file is, and its date when the file doesn't say. Pure.
// Paths are relative to the qa-runs root; archive members are `<archive>!<inner path>`.
const IGNORED_DIRS = /(^|\/)(evidence|node_modules|harness|spectre|shots|specs|allure|logs|consoles|post)(\/|$)/
const VERIFICATION_DIR = /(^|\/)(rfv[^/]*|[^/]*-rfv|[^/]*validation|[A-Z][A-Z0-9]+-\d+)(\/|!)/
const JENKINS_FILES = /^(libraryhome|customappwebtest|customapp|subscriptionwebtest|subscription|view)\.json$/i

const base = (path) => path.split(/[/!]/).pop()

export const classifyFile = (path) => {
  const name = base(path)
  if (/\.(tgz|tar\.gz)$/.test(name)) return 'archive'
  if (IGNORED_DIRS.test(path)) return 'ignore'
  if (/^(HAND-VALIDATE|VALIDATION-RESULTS)/.test(name)) return 'verification-report'
  // automation-review's publish copies (areview-<profile>-<date>[-<sha8>.prior].html): its runs are
  // read from their own folders (readers/areview), so the copy is skipped and counted, never parsed.
  if (/^areview-.+\.html$/.test(name)) return 'areview-publish-copy'
  // Consolidated Review Bot pages. "*.prior.html" is an older version the bot replaced that day.
  if (/-review-\d{4}-\d{2}-\d{2}\.prior\.html$/.test(name)) return 'superseded'
  if (/^(afternoon|reporteditor)-review-\d{4}-\d{2}-\d{2}(-ref)?\.html$/.test(name)) return 'review-html'
  // Review Bot summaries are always "*review*summary*.json" or handoff_summary.json. Any other
  // *summary*.json is a per-run WDIO / extract helper (counted, never quarantined).
  if (/summary.*\.json$/i.test(name)) return /review|^handoff_summary\.json$/i.test(name) ? 'summary' : 'helper'
  if (JENKINS_FILES.test(name)) return 'jenkins-view'
  if (/IMPLEMENT_SUMMARY\.md$/.test(name)) return 'implement'
  if (/PUSH_SUMMARY\.md$/.test(name)) return 'push'
  if (/^OWNER_SUMMARY\.md$/.test(name)) return 'owner-summary'
  if (/^handoff-.*\.md$/.test(name)) return 'handoff'
  if (/^(HAND|REPORT)[^/]*\.md$/.test(name)) return VERIFICATION_DIR.test(path) ? 'verification-report' : 'hand-report'
  return 'ignore'
}

const iso = (y, m, d) => `${y}-${m}-${d}`

// Date patterns for ONE path segment, most specific first. Two-part MMDD dates are in 2026.
const PATTERNS = [
  [/(?:^|\D)(20[23]\d)(\d{2})(\d{2})(?!\d)/, (m) => iso(m[1], m[2], m[3])],
  [/(?:^|\D)(20[23]\d)-(\d{2})-(\d{2})(?!\d)/, (m) => iso(m[1], m[2], m[3])],
  [/(?:^|-)(?:aft|r|wdio-?)(\d{2})(\d{2})(?!\d)/, (m) => iso('2026', m[1], m[2])],
]

const valid = (date) => !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date)

const segmentDate = (segment) => {
  for (const [pattern, toDate] of PATTERNS) {
    const match = segment.match(pattern)
    if (match && valid(toDate(match))) return toDate(match)
  }
  return null
}

// Innermost folder first, so an archive member's own folder beats the archive's name.
// Years are bounded to 2020–2039.
export const dateFromPath = (path) =>
  path.split(/[/!]/).filter((s) => s && s !== '.').reverse().map(segmentDate).find(Boolean) ?? null
