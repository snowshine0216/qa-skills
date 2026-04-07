// Pure functions for task.json progress tracking.
// No I/O — callers are responsible for writing to disk.

// Pure: compute summary counts from task jobs map
export function computeSummary(task) {
  const jobs = Object.values(task.jobs)
  return {
    total_jobs: jobs.length,
    downloaded: jobs.filter(j => j.status === 'downloaded').length,
    no_images: jobs.filter(j => j.status === 'no_images').length,
    verdicts_expected: jobs.reduce((sum, j) => sum + (j.image_pairs ?? 0), 0),
  }
}

// Pure: create initial task state from a list of failing jobs
export function createTask(view, ciLabel, jobs) {
  const now = new Date().toISOString()
  const jobsMap = Object.fromEntries(
    jobs.map(j => [j.jobName, { status: 'pending', build_number: j.buildNumber, image_pairs: 0 }])
  )
  const task = { status: 'downloading', view, ci_label: ciLabel, created_at: now, updated_at: now, jobs: jobsMap }
  return { ...task, summary: computeSummary(task) }
}

// Pure: return a new task with patch applied.
// Pass jobName=null to update only top-level fields (e.g. status).
export function updateJob(task, jobName, patch) {
  const updatedJobs = jobName !== null
    ? { ...task.jobs, [jobName]: { ...task.jobs[jobName], ...patch } }
    : task.jobs

  const topLevelPatch = jobName === null ? patch : {}
  const updated = { ...task, ...topLevelPatch, jobs: updatedJobs, updated_at: new Date().toISOString() }
  return { ...updated, summary: computeSummary(updated) }
}
