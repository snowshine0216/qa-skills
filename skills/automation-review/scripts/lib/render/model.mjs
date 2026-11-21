// Render input → the page/summary model: jobs, counts, cards, view links, environment.
// Pure. input = { profile, run (run.json), snapshots (snapshot.json), cases, pending (rules.json),
// expiredKnown (rules.json known.expired), qe, times, synthesis? (run.json synthesis), handNotices? (re-render after hand-resume),
// actionInputs? (actions/inputsIo.mjs: approvals, outcomes, results, repro), runFolder? (relative to the data root) }.
// Prose {{login}} is filled here (login.mjs); each case gets its action `indicators` (SPEC-actions F3).
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { withIndicators } from '../actions/indicators.mjs'
import { buildCards } from './cards.mjs'
import { withLoginFilled } from './login.mjs'
import { countJobs, summaryJobs } from './counts.mjs'
import { spectreNotices } from './spectreNotices.mjs'
import { notAssessedJobs } from './summaryTable.mjs'

const distinct = (values) => [...new Set(values)].toSorted()
const resolvedValues = (cases, pick) => distinct(cases.map(pick).filter(isResolved).map((f) => f.value))

export const environmentOf = (cases) => ({
  libraryVersions: resolvedValues(cases, (c) => c.server.libraryVersion),
  iServerVersions: resolvedValues(cases, (c) => c.server.iServerVersion),
  testRepoCommits: resolvedValues(cases, (c) => c.testRepo.commit),
})

// Jenkins root from any job URL (`…/job/<name>/` → `…/`).
const jenkinsRoot = (snapshots) => {
  const url = snapshots.map((s) => s.url).find((u) => typeof u === 'string' && /\/job\//.test(u))
  return url ? url.slice(0, url.indexOf('/job/') + 1) : null
}

export const viewUrls = (sources, snapshots) => {
  const root = jenkinsRoot(snapshots)
  return Object.fromEntries(sources.map((s) => [s.name, root ? `${root}view/${encodeURIComponent(s.name)}/` : null]))
}

// synthesis = run.json `synthesis` (status ok | unavailable); none = a run without synthesis.
const synthesisFields = (synthesis) => ({
  patternNotes: synthesis?.status === 'ok' ? synthesis.patternNotes : [],
  patternUnavailable: synthesis?.status === 'unavailable' ? synthesis.error : null,
  headline: synthesis?.status === 'ok' ? synthesis.headline : null,
})

export const pageTitle = (profile, run) => `${profile.title} automation review — ${run.reviewDate} (${run.timeZone})`

// The page's cases: the {{login}} token in judge prose filled with the case's user / password.
export const buildModel = (input) => {
  const { profile, run, snapshots } = input
  const cases = withIndicators(input.cases.map(withLoginFilled), input.actionInputs ?? {}, profile)
  const views = profile.sources.map((s) => s.name)
  const jobs = summaryJobs(snapshots, run.gather?.childBuilds ?? [])
  const cards = buildCards(cases, views, input.pending ?? [])
  return {
    title: pageTitle(profile, run),
    qe: input.qe || null,
    profile,
    run,
    views,
    viewUrls: viewUrls(profile.sources, snapshots),
    jobs,
    counts: countJobs(jobs, cases),
    cards,
    notAssessedJobs: notAssessedJobs(jobs, cards, cases),
    expiredKnown: input.expiredKnown ?? [],
    handNotices: input.handNotices ?? [],
    runFolder: input.runFolder ?? null,
    actionWarnings: input.actionInputs?.warnings ?? [],
    spectreNotices: spectreNotices(run.gather?.spectre ?? []),
    children: run.gather?.children ?? [],
    cases,
    environment: environmentOf(cases),
    ...synthesisFields(input.synthesis),
    times: input.times,
  }
}
