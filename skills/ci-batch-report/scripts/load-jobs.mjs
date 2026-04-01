import { readFileSync } from 'node:fs'

function isPlaceholderUrl(url) {
  try {
    const hostname = new URL(url).hostname
    return hostname === 'your-jenkins-host' || hostname === 'example.com' || hostname.endsWith('.example.com')
  } catch {
    return false
  }
}

// Pure: validate and flatten a parsed jobs config object into an array of job entries
export function parseJobsConfig(obj) {
  const keys = Object.keys(obj)
  if (keys.length === 0) return []

  return keys.flatMap(group => {
    const entry = obj[group]
    if (!entry.url || typeof entry.url !== 'string') {
      throw new Error(`Group "${group}" is missing a valid "url" field`)
    }
    if (isPlaceholderUrl(entry.url)) {
      throw new Error(
        `Group "${group}": url "${entry.url}" looks like a placeholder — update jobs.json with the real Jenkins URL`
      )
    }
    if (!Object.prototype.hasOwnProperty.call(entry, 'jobs')) {
      throw new Error(`Group "${group}" is missing a "jobs" field`)
    }
    if (!Array.isArray(entry.jobs)) {
      throw new Error(`Group "${group}": "jobs" must be an array`)
    }
    if (entry.jobs.length === 0) {
      throw new Error(`Group "${group}": "jobs" array is empty — at least one job is required`)
    }
    return entry.jobs.map(jobName => ({ group, jobName, ciUrl: entry.url }))
  })
}

// Effect: read a JSON file and return flattened job entries
export function loadJobs(filePath) {
  const raw = readFileSync(filePath, 'utf8')
  let obj
  try {
    obj = JSON.parse(raw)
  } catch {
    throw new Error(`[ci-batch-report] Could not parse jobs config at ${filePath} — check for JSON syntax errors`)
  }
  const jobs = parseJobsConfig(obj)
  if (jobs.length === 0) console.warn('[ci-batch-report] Warning: jobs config has no groups defined')
  return jobs
}
