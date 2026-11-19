// Render self-check (SPEC-report-render "Self-check"), written into summary.quality.
// A failure stops the render. Pure.
//   Placeholders: escaped angle placeholders or {{…}} outside <pre> (raw console text
//     in <pre> legitimately holds `at <Jasmine>`)
//   Coverage: every failed / unstable job has a card; the page pills equal the counts and
//     the counts invariant holds
//   Resolution: casesFullyResolved, possibleProdFullyResolved, unresolvedByField
//   Visual: visualCases (screenshot-mismatch cases) and visualCasesWithShots (all three
//     images, embedded or dropped by the page cap with a note); numbers only, a Spectre
//     outage must not block the page (each missing set is noted on its card)
import { CASE_FIELD_PATHS, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { caseClass } from './cards.mjs'
import { caseIndex } from './counts.mjs'
import { visualStats } from './shotPlan.mjs'

const PRE = /<pre\b[^>]*>[\s\S]*?<\/pre>/gi
const PLACEHOLDERS = [/&lt;[a-z][\w-]*&gt;/gi, /\{\{[\s\S]*?\}\}/g]

export const countPlaceholders = (html) => {
  const outside = html.replace(PRE, '')
  return PLACEHOLDERS.reduce((n, re) => n + (outside.match(re)?.length ?? 0), 0)
}

const needsCard = (job) => ['failed', 'unstable'].includes(job.state)

export const uncoveredJobs = (jobs, cards) => {
  const carded = new Set(cards.map((c) => c.job))
  return jobs.filter((j) => needsCard(j) && !carded.has(j.job)).map((j) => j.job)
}

const PILLS = Object.freeze([['Overall', 'overall'], ['Passed', 'passed'], ['Failed', 'failed'], ['Unstable', 'unstable'], ['Not assessed', 'notAssessed']])

const pillValue = (html, label) => {
  const m = new RegExp(`<div class="pill">${label} <b>(\\d+)</b>`).exec(html)
  return m ? Number(m[1]) : null
}

export const countsMismatch = (html, counts, cases) => {
  const pills = PILLS.flatMap(([label, key]) => {
    const shown = pillValue(html, label)
    return shown === counts[key] ? [] : [`counts: page shows ${label} ${shown}, summary has ${counts[key]}`]
  })
  const sum = counts.passed + counts.failed + counts.unstable + counts.notAssessed + counts.running
  const distinct = caseIndex(cases).tc.size
  return [
    ...pills,
    ...(sum === counts.overall ? [] : [`counts: overall ${counts.overall} ≠ sum of buckets ${sum}`]),
    ...(distinct === counts.failed + counts.unstable ? [] : [`counts: ${distinct} jobs with TC cases ≠ failed + unstable (${counts.failed + counts.unstable})`]),
  ]
}

const at = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj)
const unresolvedPaths = (kase) => CASE_FIELD_PATHS.filter((path) => !isResolved(at(kase, path)))

export const resolution = (cases) => {
  const missing = cases.map((kase) => ({ kase, paths: unresolvedPaths(kase) }))
  const full = missing.filter((m) => m.paths.length === 0)
  const unresolvedByField = missing.flatMap((m) => m.paths).reduce((acc, p) => ({ ...acc, [p]: (acc[p] ?? 0) + 1 }), {})
  return {
    casesTotal: cases.length,
    casesFullyResolved: full.length,
    possibleProdFullyResolved: full.filter((m) => caseClass(m.kase) === 'POSSIBLE PROD').length,
    unresolvedByField,
  }
}

/** @returns {{ ok, quality, errors }} */
export const selfCheck = ({ html, jobs, cards, counts, cases, shots = new Map() }) => {
  const placeholders = countPlaceholders(html)
  const uncovered = uncoveredJobs(jobs, cards)
  const mismatch = countsMismatch(html, counts, cases)
  const quality = { placeholders, ...resolution(cases), ...visualStats(cases, shots), uncoveredJobs: uncovered, countsMismatch: mismatch }
  const errors = [
    ...(placeholders > 0 ? [`self-check: ${placeholders} placeholder(s) outside <pre>`] : []),
    ...uncovered.map((job) => `self-check: failed/unstable job ${job} has no card`),
    ...mismatch.map((m) => `self-check: ${m}`),
  ]
  return { ok: errors.length === 0, quality, errors }
}
