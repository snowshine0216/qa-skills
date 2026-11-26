// Pure helpers for the read-only `view-snapshot` verb: one GET per view that returns
// each job's queue flag, lastBuild (with `building` and its upstream causes) and lastCompletedBuild.

export const VIEW_SNAPSHOT_TREE = 'jobs[name,url,color,buildable,inQueue,'
  + 'lastBuild[number,url,result,timestamp,building,actions[causes[upstreamProject,upstreamBuild]]],'
  + 'lastCompletedBuild[number,url,result,timestamp]]'

// Pure: raw view name (as shown in the Jenkins UI) → api path with the tree query.
export function viewSnapshotPath(view) {
  return `/view/${encodeURIComponent(view)}/api/json?tree=${VIEW_SNAPSHOT_TREE}`
}

function orNull(value) {
  return value === undefined ? null : value
}

const isUpstream = (cause) => typeof cause?.upstreamProject === 'string' && cause.upstreamProject !== ''

/** Pure: a build's `actions` → its upstream causes `[{ upstreamProject, upstreamBuild }]`, in order. */
export function upstreamCauses(actions) {
  if (!Array.isArray(actions)) return []
  return actions
    .flatMap((action) => (Array.isArray(action?.causes) ? action.causes : []))
    .filter(isUpstream)
    .map((cause) => ({ upstreamProject: cause.upstreamProject, upstreamBuild: orNull(cause.upstreamBuild) }))
}

function normalizeLastBuild(build) {
  if (!build) return null
  return {
    number: orNull(build.number),
    url: orNull(build.url),
    result: orNull(build.result),
    timestamp: orNull(build.timestamp),
    building: build.building === true,
    causes: upstreamCauses(build.actions),
  }
}

function normalizeCompletedBuild(build) {
  if (!build) return null
  return {
    number: orNull(build.number),
    url: orNull(build.url),
    result: orNull(build.result),
    timestamp: orNull(build.timestamp),
  }
}

function normalizeJob(job) {
  return {
    name: orNull(job.name),
    url: orNull(job.url),
    color: orNull(job.color),
    buildable: orNull(job.buildable),
    inQueue: job.inQueue === true,
    lastBuild: normalizeLastBuild(job.lastBuild),
    lastCompletedBuild: normalizeCompletedBuild(job.lastCompletedBuild),
  }
}

// Pure: view api/json body → `{ view, jobs }` with only the requested fields.
export function normalizeViewSnapshot(view, body) {
  const jobs = Array.isArray(body?.jobs) ? body.jobs : []
  return { view, jobs: jobs.map(normalizeJob) }
}
