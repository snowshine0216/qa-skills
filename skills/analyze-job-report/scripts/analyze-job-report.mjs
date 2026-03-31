#!/usr/bin/env node

import { encodeJobPath } from '../../jenkins/scripts/analyze-job.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'

// ── Pure functions ────────────────────────────────────────────────────────────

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
  const buildNumber = jobSegments.pop()
  const jobPath = jobSegments.join('/')
  return { baseUrl, jobPath, buildNumber: parseInt(buildNumber, 10) || buildNumber }
}

/**
 * Resolve Jenkins credentials for a given base URL from an env config object.
 * @param {string} baseUrl
 * @param {Record<string, string>} config - env vars (process.env equivalent)
 * @returns {{ user: string, token: string }}
 */
export function resolveJenkinsAuth(baseUrl, config) {
  const urlKeyPattern = /^JENKINS_(.+)_URL$/
  const labels = Object.keys(config)
    .map(k => urlKeyPattern.exec(k))
    .filter(Boolean)
    .map(m => m[1].toLowerCase())

  // Attempt direct origin match
  for (const key of Object.keys(config)) {
    const match = urlKeyPattern.exec(key)
    if (!match) continue
    const label = match[1]
    const configUrl = config[key]
    try {
      if (new URL(configUrl).origin === new URL(baseUrl).origin) {
        return {
          user: config[`JENKINS_${label}_USER`],
          token: config[`JENKINS_${label}_TOKEN`],
        }
      }
    } catch {
      // skip malformed URLs
    }
  }

  // Fallback: JENKINS_DEFAULT_CI
  const defaultCi = config['JENKINS_DEFAULT_CI']
  if (defaultCi) {
    const label = defaultCi.toUpperCase()
    const fallbackUrl = config[`JENKINS_${label}_URL`]
    if (fallbackUrl) {
      try {
        if (new URL(fallbackUrl).origin === new URL(baseUrl).origin) {
          return {
            user: config[`JENKINS_${label}_USER`],
            token: config[`JENKINS_${label}_TOKEN`],
          }
        }
      } catch {
        // skip
      }
    }
  }

  throw new Error(
    `No Jenkins auth found for ${baseUrl}. Known instances: ${labels.join(', ')}`
  )
}

// ── I/O functions ─────────────────────────────────────────────────────────────

/**
 * Fetch the console log text for a Jenkins build.
 * @param {string} baseUrl
 * @param {string} jobPath
 * @param {number} buildNumber
 * @param {{ user: string, token: string }} auth
 * @returns {Promise<string>}
 */
export async function fetchConsoleLog(baseUrl, jobPath, buildNumber, auth) {
  const encodedPath = encodeJobPath(jobPath)
  const url = `${baseUrl}/job/${encodedPath}/${buildNumber}/consoleText`
  const response = await fetch(url, {
    headers: { Authorization: buildAuthHeader(auth.user, auth.token) },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new Error(`Failed to fetch console log: ${response.status} ${response.statusText}`)
  }
  return response.text()
}
