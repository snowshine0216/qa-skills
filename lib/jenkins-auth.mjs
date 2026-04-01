/**
 * Pure functions for Jenkins URL parsing and authentication resolution.
 */

/**
 * Sanitize a Jenkins job name/path into a safe filesystem key segment.
 * Mirrors the sanitization in analyze-job-report.mjs so output paths stay consistent.
 * @param {string} jobName
 * @param {number|null} buildNumber
 * @returns {string}
 */
export function sanitizeJobRunKey(jobName, buildNumber) {
  const safeJob = String(jobName).replace(/[^a-zA-Z0-9_-]/g, '_')
  return `${safeJob}_${buildNumber}`
}

/**
 * Parse a Jenkins job URL into its components.
 * @param {string} rawUrl
 * @returns {{ baseUrl: string, jobPath: string, buildNumber: number }}
 */
export function parseJenkinsJobUrl(rawUrl) {
  const url = new URL(rawUrl.trim().replace(/\/$/, ''))
  const baseUrl = url.origin
  const segments = url.pathname.split('/').filter(Boolean)
  const jobSegments = []
  let i = 0
  while (i < segments.length) {
    if (segments[i] === 'job' && i + 1 < segments.length) {
      jobSegments.push(decodeURIComponent(segments[i + 1]))
      i += 2
    } else if (segments[i] === 'view') {
      i += 2 // skip /view/<name>
    } else {
      // bare segment (e.g. build number at end)
      jobSegments.push(segments[i])
      i++
    }
  }
  const rawBuildNumber = jobSegments.pop()
  const buildNumber = parseInt(rawBuildNumber, 10)
  if (Number.isNaN(buildNumber)) {
    throw new Error(`Could not parse build number from URL: "${rawBuildNumber}". Pass a specific build URL like /job/MyJob/924`)
  }
  const jobPath = jobSegments.join('/')
  return { baseUrl, jobPath, buildNumber }
}

/**
 * Resolve Jenkins credentials for a given base URL from an env config object.
 * @param {string} baseUrl
 * @param {Record<string, string>} config - env vars (process.env equivalent)
 * @returns {{ user: string, token: string }}
 */
export function resolveJenkinsAuth(baseUrl, config) {
  const urlKeyPattern = /^JENKINS_(.+)_URL$/
  const labels = []

  // First pass: try origin match
  for (const [key, val] of Object.entries(config)) {
    const m = key.match(urlKeyPattern)
    if (!m || !val) continue
    const label = m[1]
    labels.push(label.toLowerCase())
    const urlMatches = (() => {
      try { return new URL(val).origin === new URL(baseUrl).origin }
      catch { return false }
    })()
    if (urlMatches) {
      const user = config[`JENKINS_${label}_USER`] ?? ''
      const token = config[`JENKINS_${label}_TOKEN`] ?? ''
      if (!user || !token) {
        throw new Error(
          `Jenkins instance "${label.toLowerCase()}" matches ${baseUrl} but credentials are incomplete` +
          ` (JENKINS_${label}_USER / JENKINS_${label}_TOKEN not set)`
        )
      }
      return { user, token }
    }
  }

  // Second pass: DEFAULT_CI fallback (no URL match required)
  const defaultLabel = config.JENKINS_DEFAULT_CI
  if (defaultLabel) {
    const upperLabel = defaultLabel.toUpperCase().replace(/-/g, '_')
    const user = config[`JENKINS_${upperLabel}_USER`]
    const token = config[`JENKINS_${upperLabel}_TOKEN`]
    if (user && token) {
      return { user, token }
    }
  }

  throw new Error(
    `No Jenkins auth found for ${baseUrl}. Known instances: ${labels.join(', ')}`
  )
}
