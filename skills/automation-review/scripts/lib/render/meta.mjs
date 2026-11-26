// Page header pieces: meta line (ending with the synthesizer's headline, escaped), resolution
// line, per-view heading and tally. Pure; values only, plus that one authored headline.
import { caseIndex, jobBucket } from './counts.mjs'
import { esc, hostSet, link } from './escape.mjs'
import { roundHeaderParts, roundLines } from './roundMeta.mjs'
import { resolution } from './selfCheck.mjs'

const jenkinsHosts = (model) => hostSet(model.jobs.map((j) => j.url))

const versionsPart = ({ libraryVersions: libs, iServerVersions: isvs }) => {
  const lib = libs.length > 0 ? [`Library <b>${esc(libs.join(', '))}</b>`] : []
  const isv = isvs.length > 0 ? [`iServer <b>${esc(isvs.join(', '))}</b>`] : []
  return lib.length + isv.length > 0 ? [[...lib, ...isv].join(' / ')] : []
}

const commitsPart = (commits, branch) =>
  commits.length > 0 ? [`web-dossier ${commits.map((c) => `<code>${esc(c.slice(0, 12))}</code>`).join(', ')} (${esc(branch)})`] : []

const runningText = (job) =>
  `${job.job} #${job.lastBuild?.number ?? '?'} (${job.assessedBuild ? `reviewed #${job.assessedBuild.number}` : 'no completed build'})`

const runningPart = (jobs) => {
  const running = jobs.filter((j) => j.state === 'running')
  return running.length > 0 ? [`running now: ${esc(running.map(runningText).join(', '))}`] : []
}

export const renderMeta = (model) => {
  const hosts = jenkinsHosts(model)
  const views = model.views.map((v) => link(model.viewUrls[v], v, hosts)).join(' · ')
  const parts = [
    ...(model.qe ? [`QE: ${esc(model.qe)}`] : []),
    `Views: ${views}`,
    ...roundHeaderParts(model.run?.round),
    ...versionsPart(model.environment),
    ...commitsPart(model.environment.testRepoCommits, model.profile.testRepo?.branch ?? ''),
    ...runningPart(model.jobs),
    ...(model.headline ? [esc(model.headline)] : []),
  ]
  return [`<p class="muted">${parts.join(' · ')}</p>`, ...roundLines(model.run?.round)].join('\n')
}

export const renderResolution = (cases) => {
  const r = resolution(cases)
  const fields = Object.entries(r.unresolvedByField).map(([path, n]) => `${path} ${n}`).join(', ') || 'none'
  return `<p class="muted"><b>Resolution.</b> ${r.casesFullyResolved} of ${r.casesTotal} cases fully resolved · POSSIBLE PROD fully resolved ${r.possibleProdFullyResolved} · unresolved: ${esc(fields)}</p>`
}

// A gathered child's source is its parent job; it counts in the parent's view.
const viewOfJob = (jobs, views) => (job) => {
  if (views.includes(job.source)) return job.source
  return jobs.find((j) => j.job === job.source)?.source ?? job.source
}

const naReason = (job, index) => (index.jobLevel.has(job.job) ? 'job-level case' : job.notAssessedReason ?? job.state)

const tallyText = (jobs, index) => {
  const n = (bucket) => jobs.filter((j) => jobBucket(j, index) === bucket).length
  const running = n('running') > 0 ? `, running ${n('running')}` : ''
  const na = jobs.filter((j) => jobBucket(j, index) === 'notAssessed')
  const naList = na.length > 0 ? ` not assessed: ${na.map((j) => `${j.job} (${naReason(j, index)})`).join(', ')}` : ''
  return `total ${jobs.length}, passed ${n('passed')}, failed ${n('failed')}, unstable ${n('unstable')}, not assessed ${na.length}${running}.${naList}`
}

export const renderViewHeader = (model, view) => {
  const index = caseIndex(model.cases)
  const jobs = model.jobs.filter((j) => viewOfJob(model.jobs, model.views)(j) === view)
  const url = model.viewUrls[view]
  const where = url ? `${link(url, url, jenkinsHosts(model))} · ` : ''
  return `<h2 id="${esc(view)}">${esc(view)}</h2><p class="muted">${where}${esc(tallyText(jobs, index))}</p>`
}
