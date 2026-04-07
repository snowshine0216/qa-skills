import { getJenkinsConfig } from '../../../lib/env.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'

// Pure: filter jobs to only failing/unstable (not building, not disabled, not passing)
// Returns skippedBuilding array for callers to warn about
export function filterFailingJobs(jobs) {
  const skippedBuilding = []
  const failingJobs = jobs
    .filter(job => {
      if (!job.lastBuild) return false
      if (job.color === 'red_anime' || job.color === 'yellow_anime') {
        skippedBuilding.push(job.name)
        return false
      }
      return job.color === 'red' || job.color === 'yellow'
    })
    .map(job => ({
      jobName: job.name,
      buildNumber: job.lastBuild.number,
      buildUrl: job.lastBuild.url,
      status: job.lastBuild.result === 'UNSTABLE' ? 'unstable' : 'failed',
    }))
  return failingJobs
}

// Pure: parse view API response into { allGreen, failingJobs }
export function parseViewResponse(data) {
  const jobs = data.jobs ?? []
  const failingJobs = filterFailingJobs(jobs)
  // Warn about building jobs (effect at the boundary, not inside the pure filter)
  const buildingJobs = (jobs ?? []).filter(j => j.color === 'red_anime' || j.color === 'yellow_anime')
  for (const job of buildingJobs) {
    console.warn(`[android-jobs-analyze] Skipping building job: ${job.name}`)
  }
  return { allGreen: failingJobs.length === 0, failingJobs }
}

// Effect: fetch failing jobs from a Jenkins view
export async function fetchViewJobs(view, ciLabel, config, fetchFn = fetch) {
  const { url: ciUrl, user, token } = getJenkinsConfig(config, ciLabel)
  const authHeader = buildAuthHeader(user, token)
  const apiUrl = `${ciUrl.replace(/\/$/, '')}/view/${encodeURIComponent(view)}/api/json?tree=jobs[name,color,lastBuild[number,url,result,building]]{0,200}`

  const response = await fetchFn(apiUrl, {
    headers: { Authorization: authHeader },
  })

  if (response.status === 401) {
    throw new Error('Jenkins returned 401 Unauthorized — check JENKINS_ANDROID_CI_TOKEN in .env')
  }
  if (response.status === 403) {
    throw new Error('Jenkins returned 403 Forbidden — verify your account has access to this view')
  }
  if (response.status === 404) {
    throw new Error(`Jenkins view not found: "${view}" — verify the view exists at ${ciUrl}/view/${view}/`)
  }
  if (!response.ok) {
    throw new Error(`Jenkins returned ${response.status} for view "${view}"`)
  }

  const data = await response.json()
  return parseViewResponse(data)
}
