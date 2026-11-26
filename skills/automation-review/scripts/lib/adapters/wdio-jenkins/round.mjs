// Pure: SPEC D2 round selection. A round is `<pipeline>@<MSTR_PLATFORM_VERSION>`: the parent
// (multi)job builds at that version and the child builds whose FIRST upstream cause is one of them.
//
// selectRound({ pipeline, snapshots, parents, recent, recentParents, platformVersion, reviewed, multijobs })
//   snapshots      JobSnapshot[] (snapshot.mjs; lastBuild.causes, inQueue, buildable). First view wins per job.
//   parents        project → io.jenkins.parentBuild() of its largest build | { error } (unreachable, e.g. a 404).
//   recentParents  project → [{ number, platformVersion, building, timestamp }]: older parent builds, for a
//                  requested version the parent's latest build does not carry.
//   recent         child job → io.jenkins.recentBuilds(): its last builds, for a child whose lastBuild is
//                  not the round's (the newest one whose first cause is a round parent build is reviewed).
//   reviewed       [{ job, build }] already reviewed by earlier runs of the pipeline.
//   multijobs      job names the console rule R-NA-MULTIJOB flagged (optional).
// Classification order per job: multijob → unknown-parent → disabled → never-built → no-upstream → round.
// A building parent alone never makes the round pending; only a round child building, queued or awaiting.
import { resultState } from './snapshot.mjs'
import { isPlatformVersion, newestVersion } from './versionOrder.mjs'

const MULTIJOB_NAME = /multi_?job/i

const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

const versionOf = (value) => (isPlatformVersion(value) ? value : null)
const firstCause = (snap) => snap.lastBuild?.causes?.[0] ?? null
const causeKey = (cause) => `${cause.upstreamProject}#${cause.upstreamBuild}`
const uniqueByJob = (snapshots) => snapshots.filter((s, i, all) => all.findIndex((t) => t.job === s.job) === i)
const unique = (values) => [...new Set(values)]

const multijobNames = (snaps, flagged) => {
  const firstParents = new Set(snaps.map(firstCause).filter(Boolean).map((c) => c.upstreamProject))
  return new Set(snaps.map((s) => s.job).filter((job) => firstParents.has(job) || MULTIJOB_NAME.test(job) || flagged.includes(job)))
}

const isReachable = (info) => Boolean(info) && !info.error

// The parent project's build at `version`: its latest build, else the newest older one that carries it.
const roundBuildOf = (info, older, version) => {
  if (versionOf(info.platformVersion) === version) return info
  const matching = (older ?? []).filter((b) => versionOf(b.platformVersion) === version)
  return matching.reduce((best, b) => (best === null || b.number > best.number ? b : best), null)
}

const toParent = (project, build) => ({
  project, build: build.number, building: build.building === true, startedAt: build.timestamp ?? null, platformVersion: versionOf(build.platformVersion),
})

const roundParentsOf = (projects, parents, recentParents, version) => {
  if (version === null) return []
  return projects
    .filter((p) => isReachable(parents[p]))
    .map((p) => ({ project: p, build: roundBuildOf(parents[p], recentParents[p], version) }))
    .filter((p) => p.build !== null)
    .map((p) => toParent(p.project, p.build))
}

// The version of parent build P#n when known (its latest build or a recentParents entry); undefined otherwise.
const versionAt = (ctx, cause) => {
  const info = ctx.parents[cause.upstreamProject]
  if (info?.number === cause.upstreamBuild) return versionOf(info.platformVersion)
  const older = (ctx.recentParents[cause.upstreamProject] ?? []).find((b) => b.number === cause.upstreamBuild)
  return older ? versionOf(older.platformVersion) : undefined
}

const straggler = (job, cause, platformVersion, reason) => ({ kind: 'stragglers', entry: { job, parent: causeKey(cause), platformVersion, reason } })
const versionStraggler = (job, cause, version) => straggler(job, cause, version, version === null ? 'no-version' : 'other-version')
const pending = (job, build, reason, startedAt = null) => ({ kind: 'pending', entry: { job, build, reason, startedAt } })

const isRoundBuild = (ctx, cause) => ctx.roundBuilds.get(cause?.upstreamProject) === cause?.upstreamBuild

// A child build that belongs to the round: pending while building, else reviewed once.
const roundChild = (ctx, snap, cause, build) => {
  if (build.building) return pending(snap.job, build.number, 'building', build.timestamp ?? null)
  if (ctx.reviewed.some((r) => r.job === snap.job && r.build === build.number)) return { kind: 'alreadyReviewed', entry: { job: snap.job, build: build.number } }
  return { kind: 'jobs', entry: { job: snap.job, source: snap.source, parent: causeKey(cause), build: build.number, state: resultState(build.result) } }
}

const newestRecentInRound = (ctx, job) =>
  (ctx.recent[job] ?? [])
    .filter((b) => isRoundBuild(ctx, b.causes?.[0]))
    .reduce((best, b) => (best === null || b.number > best.number ? b : best), null)

// The child's lastBuild points at another build of a round-parent project.
const offRoundBuild = (ctx, snap, cause) => {
  const older = newestRecentInRound(ctx, snap.job)
  if (older) return roundChild(ctx, snap, older.causes[0], older)
  const version = versionAt(ctx, cause)
  const roundNumber = ctx.roundBuilds.get(cause.upstreamProject)
  const awaiting = ctx.buildingParents.has(cause.upstreamProject) && cause.upstreamBuild < roundNumber
  if (awaiting) return pending(snap.job, null, 'awaiting')
  if (version !== undefined && version !== ctx.version) return versionStraggler(snap.job, cause, version)
  if (version === ctx.version) return roundChild(ctx, snap, cause, snap.lastBuild)
  return straggler(snap.job, cause, null, 'old-parent')
}

const exclusion = (ctx, snap) => {
  if (ctx.multijobs.has(snap.job)) return 'multijob'
  if (snap.buildable === false || snap.state === 'disabled') return 'disabled'
  if (!snap.lastBuild) return 'never-built'
  return firstCause(snap) ? null : 'no-upstream'
}

const classify = (ctx, snap) => {
  const cause = firstCause(snap)
  const multijob = ctx.multijobs.has(snap.job)
  if (!multijob && cause && !isReachable(ctx.parents[cause.upstreamProject])) return straggler(snap.job, cause, null, 'unknown-parent')
  const reason = exclusion(ctx, snap)
  if (reason) return { kind: 'excluded', entry: { job: snap.job, reason } }
  if (!ctx.roundBuilds.has(cause.upstreamProject)) {
    const version = versionAt(ctx, cause)
    return version === undefined ? straggler(snap.job, cause, null, 'old-parent') : versionStraggler(snap.job, cause, version)
  }
  if (snap.inQueue) return pending(snap.job, null, 'queued')
  if (isRoundBuild(ctx, cause)) return roundChild(ctx, snap, cause, snap.lastBuild)
  return offRoundBuild(ctx, snap, cause)
}

const BUCKETS = ['jobs', 'pending', 'stragglers', 'excluded', 'alreadyReviewed']

const bucket = (placements) =>
  Object.fromEntries(BUCKETS.map((b) => [b, placements.filter((p) => p.kind === b).map((p) => p.entry)]))

export function selectRound({ pipeline, snapshots, parents, recent = {}, recentParents = {}, platformVersion = null, reviewed = [], multijobs = [] }) {
  const snaps = uniqueByJob(snapshots)
  const projects = unique(snaps.map(firstCause).filter(Boolean).map((c) => c.upstreamProject))
  const reachable = projects.filter((p) => isReachable(parents[p]))
  const version = versionOf(platformVersion) ?? newestVersion(reachable.map((p) => parents[p].platformVersion))
  const roundParents = roundParentsOf(projects, parents, recentParents, version)
  const ctx = {
    parents, recent, recentParents, reviewed, version,
    multijobs: multijobNames(snaps, multijobs),
    roundBuilds: new Map(roundParents.map((p) => [p.project, p.build])),
    buildingParents: new Set(roundParents.filter((p) => p.building).map((p) => p.project)),
  }
  const buckets = bucket(snaps.map((s) => classify(ctx, s)))
  return deepFreeze({
    roundId: version === null ? null : `${pipeline}@${version}`,
    platformVersion: version,
    parents: roundParents,
    ...buckets,
    isPending: buckets.pending.length > 0,
  })
}
