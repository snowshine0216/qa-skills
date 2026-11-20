// Evidence-file rules for output/automation-review/ (SPEC-scorecard-areview §5, T22). Pure.
// Excluded, in any letter case (a case-insensitive disk would otherwise serve `Cases/`): every
// `cases/` folder (a raw case holds the account password), `hand/secrets/` and the qa-test handoff
// notes (`handoff/qa-test/*.md` carry the login). Served: the run's report.html (local viewers only:
// SPEC-report-render puts the spec password in its Login row), its markdown and images, and of the
// JSON only review-summary.json (validated public), run.json, the session stamps and a hand check's
// evidence folder `hand/<slug>/*.json` (step logs, setup log: SPEC-hand-check F1; hand/secrets/ stays
// excluded first). Everything else (gathered input, judgment, hand outputs, handoff packets, the
// registry) is not linked from the panel and is not served.
export const AREVIEW_ROOT = 'automation-review'

const RUN = String.raw`automation-review\/[^/]+\/[^/]+`
const REPORT = new RegExp(String.raw`^${RUN}\/report\.html$`)
const JSON_FILES = Object.freeze([
  new RegExp(String.raw`^${RUN}\/(?:review-summary|run)\.json$`),
  new RegExp(String.raw`^${RUN}\/receipts\/session-[^/]+\.json$`),
  new RegExp(String.raw`^${RUN}\/hand\/[^/]+\/[^/]+\.json$`),
])

const pairAt = (segments, first, second) => segments.some((s, i) => s === first && segments[i + 1] === second)

/** True for a path under output/automation-review/ that is never served, whatever its type. */
export const areviewExcluded = (relPath) => {
  const segments = relPath.toLowerCase().split('/')
  if (segments[0] !== AREVIEW_ROOT) return false
  const below = segments.slice(1)
  if (below.includes('cases') || pairAt(below, 'hand', 'secrets')) return true
  return pairAt(below, 'handoff', 'qa-test') && below.at(-1).endsWith('.md')
}

export const isAreviewReport = (relPath) => REPORT.test(relPath)

export const areviewJsonAllowed = (relPath) => JSON_FILES.some((re) => re.test(relPath))
