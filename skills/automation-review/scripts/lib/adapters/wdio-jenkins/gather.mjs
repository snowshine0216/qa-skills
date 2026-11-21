// L0 Gather (SPEC-wdio-jenkins-adapter items 1–4). All I/O goes through `io`:
//   io.jenkins.viewSnapshot(view) → view-snapshot JSON
//   io.jenkins.console(job, n)    → console text (throws on failure; error.kind, e.g. 'discarded', kept as consoleErrorKind)
//   io.jenkins.build(job, n)      → build JSON { number, url, result, timestamp }
//   io.git (optional)             → spec sources at the test-repo commit (specSources.mjs)
//   io.fs.writeText(absPath, text)
import { join } from 'node:path'
import { snapshotFromJenkins } from './snapshot.mjs'
import { FAILING_RESULTS, failedChildren, parseMultijob } from './parse/multijob.mjs'
import { gatherSpecSources } from './specSources.mjs'
import { gatherSpectre } from './spectreGather.mjs'

const mapSeries = (items, fn) =>
  items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

/**
 * Jobs to review: the assessed (last completed) build failed, was unstable or aborted;
 * never disabled. A job listed in several views is reviewed once (first view wins).
 */
export const selectJobs = (snapshots) =>
  snapshots
    .filter((s) => s.state !== 'disabled' && FAILING_RESULTS.includes(s.assessedBuild?.result))
    .filter((s, i, all) => all.findIndex((t) => t.job === s.job) === i)

export const consoleFile = (job, number) => `evidence/_consoles/${String(job).replace(/[^A-Za-z0-9_-]/g, '_')}_${number}.txt`

export const snapshotViews = async (profile, io) => {
  const perView = await mapSeries(profile.sources, async (s) => snapshotFromJenkins(await io.jenkins.viewSnapshot(s.name), { source: s.name }))
  return perView.flat()
}

const fetchConsole = async (io, runDir, job, number) => {
  try {
    const text = await io.jenkins.console(job, number)
    const consolePath = consoleFile(job, number)
    await io.fs.writeText(join(runDir, consolePath), text)
    return { consolePath, consoleText: text, consoleError: null }
  } catch (error) {
    return { consolePath: null, consoleText: null, consoleError: error.message, consoleErrorKind: error.kind ?? null }
  }
}

/** One job ref `{ job, source, parent, build }` → RawFailure (console saved or its error recorded). */
export const gatherJob = async (ref, io, runDir) => ({ ...ref, ...(await fetchConsole(io, runDir, ref.job, ref.build.number)) })

const childUrl = (parentRaw, child) =>
  `${parentRaw.build.url.replace(/job\/[^/]+\/\d+\/?$/, '')}job/${encodeURIComponent(child.job)}/${child.number}/`

// The child's own build record; if it cannot be read, the URL is derived and the
// parent's timestamp stands in (recorded as buildError on the child).
const childBuild = async (io, parentRaw, child) => {
  try {
    const b = await io.jenkins.build(child.job, child.number)
    return { build: { number: child.number, url: b.url, timestamp: b.timestamp, result: b.result }, buildError: null }
  } catch (error) {
    const build = { number: child.number, url: childUrl(parentRaw, child), timestamp: parentRaw.build.timestamp, result: child.result }
    return { build, buildError: error.message }
  }
}

const readProfileViews = async (other, io) => {
  const views = await mapSeries(other.sources, async (s) => {
    const json = await io.jenkins.viewSnapshot(s.name)
    if (!json || typeof json !== 'object') throw new Error(`view ${s.name} returned nothing`)
    return snapshotFromJenkins(json, { source: s.name })
  })
  return { profileId: other.id, snapshots: views.flat() }
}

/**
 * Jobs other committed profiles review, read through `io` (only profiles on the same CI).
 * A profile that cannot be read covers nothing (its children get reviewed here) and warns.
 */
export const coveredByOthers = async (profile, others, io) => {
  const sameCi = others.filter((o) => o.ci === profile.ci)
  const read = await mapSeries(sameCi, (o) => readProfileViews(o, io).catch((error) => ({ profileId: o.id, error })))
  const warnings = read.filter((r) => r.error).map((r) => `coverage: profile ${r.profileId} not read (${r.error.message})`)
  return { covered: coveredJobs(read.filter((r) => !r.error)), warnings }
}

/** Pure: job → id of the first other profile whose source views list it. */
export const coveredJobs = (others) =>
  new Map(others.flatMap((o) => o.snapshots.map((s) => [s.job, o.profileId])).reverse())

// A child in this profile's views is reviewed there; a child in another profile's views is
// listed only (owner practice, 10-26 afternoon page: "red only from ReportEditor children").
const skipReason = (job, viewJobs, covered) => {
  if (viewJobs.has(job)) return 'job is in a source view'
  return covered.has(job) ? `reviewed in profile ${covered.get(job)}` : null
}

const childRefs = (raws, viewJobs, covered) => {
  const found = raws.flatMap((raw) =>
    failedChildren(parseMultijob(raw.consoleText ?? '').children).map((c) => ({ ...c, parentRaw: raw })))
  const unique = found.filter((c, i) => found.findIndex((d) => d.job === c.job && d.number === c.number) === i)
  return unique.map((c) => ({ ...c, skipped: skipReason(c.job, viewJobs, covered) }))
}

const parentKey = (raw) => `${raw.job}#${raw.build.number}`

const gatherChild = async (io, runDir, c) => {
  const { build, buildError } = await childBuild(io, c.parentRaw, c)
  const raw = await gatherJob({ job: c.job, source: c.parentRaw.source, parent: parentKey(c.parentRaw), build }, io, runDir)
  return buildError ? { ...raw, buildError } : raw
}

const triggerFailuresOf = (raws) =>
  raws.flatMap((raw) => parseMultijob(raw.consoleText ?? '').triggerFailures.map((t) => ({ job: raw.job, build: raw.build.number, ...t })))

const childRecord = (c) => ({
  job: c.job, number: c.number, parent: parentKey(c.parentRaw), gathered: !c.skipped, ...(c.skipped ? { skipped: c.skipped } : {}),
})

/**
 * Selected jobs plus their failed MultiJob children (once each), except children another profile covers.
 * With io.spectre and options.runId, screenshot mismatches get their Spectre images (spectreGather.mjs);
 * options.recoverShot supplies an earlier run's saved shot when a Spectre GET fails.
 */
export const gatherRun = async (snapshots, profile, io, runDir, covered = new Map(), options = {}) => {
  const selected = selectJobs(snapshots).map((s) => ({ job: s.job, source: s.source, parent: null, build: s.assessedBuild }))
  const viewRaws = await mapSeries(selected, (ref) => gatherJob(ref, io, runDir))
  const children = childRefs(viewRaws, new Set(snapshots.map((s) => s.job)), covered)
  const childRaws = await mapSeries(children.filter((c) => !c.skipped), (c) => gatherChild(io, runDir, c))
  const consoles = [...viewRaws, ...childRaws]
  const sourced = io.git ? await gatherSpecSources(consoles, profile, io, runDir) : consoles
  const raws = io.spectre && options.runId ? await gatherSpectre(sourced, io, runDir, options.runId, { recover: options.recoverShot }) : sourced
  return { raws, children: children.map(childRecord), triggerFailures: triggerFailuresOf(viewRaws) }
}
