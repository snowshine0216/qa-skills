// Pure: extract parameters from a single build's actions array
function extractParams(actions) {
  if (!actions || !Array.isArray(actions)) return []
  for (const action of actions) {
    if (Array.isArray(action?.parameters)) return action.parameters
  }
  return []
}

// Pure: find the latest build matching the given version parameter
export function findBuildByVersion(builds, version) {
  if (!builds || builds.length === 0) return null

  const matches = builds.filter(build => {
    const params = extractParams(build.actions)
    return params.some(p => p.name === 'MSTR_PLATFORM_VERSION' && p.value === version)
  })

  if (matches.length === 0) return null

  const latest = matches.reduce((best, b) => (b.number > best.number ? b : best))
  return { number: latest.number, result: latest.result, building: latest.building, url: latest.url }
}

// Effect: fetch build list for a single job from Jenkins API
export async function fetchBuildsForJob(ciUrl, authHeader, jobName) {
  const base = ciUrl.replace(/\/$/, '')
  const url = `${base}/job/${encodeURIComponent(jobName)}/api/json?tree=builds[number,result,building,url,actions[parameters[name,value]]]{0,50}`
  const res = await fetch(url, {
    headers: { Authorization: authHeader },
    signal: AbortSignal.timeout(15_000),
  })

  if (res.status === 404) {
    throw new Error(`Job not found: ${jobName}`)
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Jenkins auth failed for ${ciUrl} — check JENKINS_*_USER / JENKINS_*_TOKEN env vars`)
  }
  if (!res.ok) {
    throw new Error(`Jenkins API error: ${res.status} ${res.statusText}`)
  }

  const data = await res.json()
  if (!data || !Array.isArray(data.builds)) {
    throw new Error(`Jenkins API returned unexpected shape for job ${jobName} — missing 'builds' array`)
  }
  return data
}
