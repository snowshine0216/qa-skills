// Pure: the gather record kept in run.json and the counts printed by `run`.
import { isJobLevelTcId } from '../../../../../lib/qa-review/index.mjs'

export const gatherRecord = (gathered) => ({
  selected: gathered.raws.filter((r) => r.parent === null).map((r) => ({ job: r.job, source: r.source, build: r.build.number })),
  children: gathered.children,
  // Gathered children's own builds: the render adds them to the summary's jobs.
  childBuilds: gathered.raws.filter((r) => r.parent !== null).map((r) => ({ job: r.job, source: r.source, parent: r.parent, build: r.build })),
  triggerFailures: gathered.triggerFailures,
  consoleErrors: gathered.raws.filter((r) => r.consoleError).map((r) => ({ job: r.job, build: r.build.number, error: r.consoleError })),
  // Spectre shots (L0.5): the render reads each shot's reason from here ("Spectre images missing");
  // savedFrom = the earlier run whose saved images were copied in (F1i).
  spectre: gathered.raws.flatMap((r) => (r.spectre ?? []).map((s) => ({
    caseId: s.caseId, job: r.job, build: r.build.number, tcId: s.tcId, name: s.name, url: s.url, images: s.images.length, reason: s.reason,
    ...(s.unconverted?.length > 0 ? { unconverted: s.unconverted } : {}),
    ...(s.savedFrom ? { savedFrom: s.savedFrom } : {}),
  }))),
})

const shotPrefix = (s) => `spectre: ${s.job} #${s.build} ${s.tcId} "${s.name}"`
const unconvertedLine = (s) =>
  `${shotPrefix(s)}: JPEG copies of ${s.unconverted.join(', ')} not made (sips unavailable or failed); the full-size images are embedded`

/** run.json warnings for Spectre shots that are missing images or their page JPEG copies. */
export const spectreWarnings = (shots = []) => shots.flatMap((s) => [
  ...(s.reason ? [`${shotPrefix(s)}: ${s.reason}`] : []),
  ...(s.unconverted?.length > 0 ? [unconvertedLine(s)] : []),
])

const isJobLevel = (c) => isJobLevelTcId(c.tcId, c.job)
const distinct = (items) => [...new Set(items)]

/** Counts for the one-line CLI output (and the live-check report). */
export const runReport = ({ snapshots, gathered, cases, invalid }) => {
  const tcCases = cases.filter((c) => !isJobLevel(c))
  return {
    jobs: snapshots.length,
    selectedJobs: gathered.raws.filter((r) => r.parent === null).length,
    gatheredChildren: gathered.raws.filter((r) => r.parent !== null).length,
    failedOrUnstableJobs: snapshots.filter((s) => s.state === 'failed' || s.state === 'unstable').length,
    distinctJobsWithTcCases: distinct(tcCases.map((c) => c.job)).length,
    cases: cases.length,
    tcCases: tcCases.length,
    jobLevelCases: cases.filter(isJobLevel).map((c) => ({ caseId: c.caseId, reason: c.title.unresolved ?? null })),
    consoleErrors: gathered.raws.filter((r) => r.consoleError).length,
    invalidCases: invalid.length,
  }
}

const tally = (keys) => keys.reduce((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {})

/** Rule outcome counts for the CLI line: decided by rule id, pending by prior, signal frequency. */
export const rulesReport = (cases, pending) => ({
  decidedByRule: tally(cases.filter((c) => c.decision).map((c) => c.decision.rulesFired[0])),
  pendingByPrior: tally(pending.map((p) => p.prior ?? (p.rulesFired.length > 1 ? 'disagree' : 'none'))),
  signals: tally(cases.flatMap((c) => c.signals.map((s) => s.id))),
})
