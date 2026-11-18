// Pure helpers for the read-only `view-snapshot` verb: one GET per view that returns
// each job's lastBuild (with `building`) and lastCompletedBuild.

export const VIEW_SNAPSHOT_TREE = 'jobs[name,url,color,buildable,'
  + 'lastBuild[number,url,result,timestamp,building],'
  + 'lastCompletedBuild[number,url,result,timestamp]]'

// Pure: raw view name (as shown in the Jenkins UI) → api path with the tree query.
export function viewSnapshotPath(view) {
  return `/view/${encodeURIComponent(view)}/api/json?tree=${VIEW_SNAPSHOT_TREE}`
}

function orNull(value) {
  return value === undefined ? null : value
}

function normalizeLastBuild(build) {
  if (!build) return null
  return {
    number: orNull(build.number),
    url: orNull(build.url),
    result: orNull(build.result),
    timestamp: orNull(build.timestamp),
    building: build.building === true,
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
    lastBuild: normalizeLastBuild(job.lastBuild),
    lastCompletedBuild: normalizeCompletedBuild(job.lastCompletedBuild),
  }
}

// Pure: view api/json body → `{ view, jobs }` with only the requested fields.
export function normalizeViewSnapshot(view, body) {
  const jobs = Array.isArray(body?.jobs) ? body.jobs : []
  return { view, jobs: jobs.map(normalizeJob) }
}
