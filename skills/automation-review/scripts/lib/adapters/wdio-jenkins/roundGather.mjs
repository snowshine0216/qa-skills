// I/O half of round selection (SPEC D2): read each parent multijob at its largest build seen, then call the pure
// selectRound. Everything goes through `io.jenkins` (parentBuild, recentBuilds, build). A parent that cannot be
// read is stored as { error } and its children become stragglers; nothing here throws for a Jenkins failure.
import { mapLimit } from './mapLimit.mjs'
import { selectRound } from './round.mjs'
import { CHILD_RESULTS } from './roundJobs.mjs'
import { isPlatformVersion } from './versionOrder.mjs'

const LIMIT = 4
const RECENT = 10

const firstCause = (snap) => snap.lastBuild?.causes?.[0] ?? null
const unique = (values) => [...new Set(values)]
const uniqueByJob = (snaps) => snaps.filter((s, i, all) => all.findIndex((t) => t.job === s.job) === i)
const orError = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    return { error: error.message }
  }
}

/** Pure: parent project → the largest first-cause build number any view job's lastBuild names. */
export const maxParentBuilds = (snapshots) =>
  snapshots.map(firstCause).filter(Boolean).reduce((acc, c) => ({ ...acc, [c.upstreamProject]: Math.max(acc[c.upstreamProject] ?? 0, c.upstreamBuild ?? 0) }), {})

const readParents = async (io, maxBuilds) => {
  const entries = await mapLimit(Object.entries(maxBuilds), LIMIT, async ([project, n]) => [project, await orError(() => io.jenkins.parentBuild(project, n))])
  return Object.fromEntries(entries)
}

const needsOlder = (parents, version) =>
  isPlatformVersion(version) && Object.values(parents).some((p) => !p.error && p.platformVersion !== version)

const childSnaps = (snaps, projects) => snaps.filter((s) => firstCause(s) && !projects.includes(s.job))

const readRecent = async (io, snaps, projects) => {
  const kids = childSnaps(snaps, projects)
  const entries = await mapLimit(kids, LIMIT, async (s) => [s.job, await io.jenkins.recentBuilds(s.job, RECENT).catch(() => [])])
  return Object.fromEntries(entries)
}

// Older parent builds the children point at (not the latest, already read), each read once for its version.
const readOlderParents = async (io, snaps, recent, parents) => {
  const causes = [...snaps.map(firstCause), ...Object.values(recent).flatMap((list) => list.map((b) => b.causes?.[0]))].filter(Boolean)
  const wanted = unique(causes.filter((c) => parents[c.upstreamProject] && parents[c.upstreamProject].number !== c.upstreamBuild).map((c) => `${c.upstreamProject}#${c.upstreamBuild}`))
  const read = await mapLimit(wanted, LIMIT, async (key) => {
    const [project, n] = [key.slice(0, key.lastIndexOf('#')), Number(key.slice(key.lastIndexOf('#') + 1))]
    return { project, build: await orError(() => io.jenkins.parentBuild(project, n)) }
  })
  return read.filter((r) => !r.build.error).reduce((acc, r) => ({ ...acc, [r.project]: [...(acc[r.project] ?? []), r.build] }), {})
}

const parentWarnings = (parents) =>
  Object.entries(parents).filter(([, p]) => p.error).map(([project, p]) => `round: parent ${project} not read (${p.error})`)

/**
 * @param {{ pipeline, snapshots, io, platformVersion?, reviewedFor?: (roundId) => Promise<{job,build}[]> }} input
 * @returns the selectRound result plus `warnings` (unreadable parents)
 */
export const selectRoundLive = async ({ pipeline, snapshots, io, platformVersion = null, reviewedFor }) => {
  const snaps = uniqueByJob(snapshots)
  const parents = await readParents(io, maxParentBuilds(snaps))
  const projects = Object.keys(parents)
  const older = needsOlder(parents, platformVersion)
  const recent = older ? await readRecent(io, snaps, projects) : {}
  const recentParents = older ? await readOlderParents(io, snaps, recent, parents) : {}
  const input = { pipeline, snapshots: snaps, parents, recent, recentParents, platformVersion }
  const first = selectRound(input)
  const reviewed = reviewedFor && first.roundId ? await reviewedFor(first.roundId) : []
  const round = reviewed.length > 0 ? selectRound({ ...input, reviewed }) : first
  return { ...round, warnings: parentWarnings(parents) }
}

const snapBuild = (snap, number) => [snap?.lastBuild, snap?.assessedBuild].find((b) => b?.number === number && b.result)

const toRecord = (b) => ({ number: b.number, url: b.url, timestamp: b.timestamp, result: b.result })

const fetchBuild = async (io, snap, job) => {
  try {
    const b = await io.jenkins.build(job.job, job.build)
    return { record: { number: job.build, url: b.url, timestamp: b.timestamp, result: b.result }, warning: null }
  } catch (error) {
    const url = `${snap?.url ?? ''}${job.build}/`
    const record = { number: job.build, url, timestamp: snap?.lastBuild?.timestamp ?? 0, result: CHILD_RESULTS[job.state] ?? null }
    return { record, warning: `round build ${job.job}#${job.build}: status not read (${error.message})` }
  }
}

/** Each round job's build record: the snapshot's own when it is the round build, else io.jenkins.build. */
export const roundBuilds = async (round, snapshots, io) => {
  const snapOf = (job) => snapshots.find((s) => s.job === job)
  const found = await mapLimit(round.jobs, LIMIT, async (job) => {
    const own = snapBuild(snapOf(job.job), job.build)
    return own ? { job: job.job, record: toRecord(own), warning: null } : { job: job.job, ...(await fetchBuild(io, snapOf(job.job), job)) }
  })
  return { byJob: new Map(found.map((f) => [f.job, f.record])), warnings: found.map((f) => f.warning).filter(Boolean) }
}
