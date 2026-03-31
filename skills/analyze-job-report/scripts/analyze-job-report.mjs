#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { encodeJobPath } from '../../jenkins/scripts/analyze-job.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { callBridgeVision, parseVerdictResponse, resolveBridge } from '../../../lib/spawn-bridge.mjs'
import { parseConsoleSummary } from './parse-console.mjs'
import { fetchSpectreImages } from './fetch-spectre.mjs'
import { generateReport } from './generate-report.mjs'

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
  const rawBuildNumber = jobSegments.pop()
  const buildNumber = parseInt(rawBuildNumber, 10)
  if (!buildNumber) {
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
    try {
      if (new URL(val).origin === new URL(baseUrl).origin) {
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
    } catch (e) {
      if (e.message.includes('credentials are incomplete')) throw e
      /* invalid URL in config — skip */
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

// ── I/O functions ─────────────────────────────────────────────────────────────

/**
 * Fetch the console log text for a Jenkins build.
 * @param {string} baseUrl
 * @param {string} jobPath
 * @param {number} buildNumber
 * @param {{ user: string, token: string }} auth
 * @returns {Promise<string>}
 */
const CONSOLE_LOG_MAX_BYTES = 50 * 1024 * 1024 // 50 MB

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
  // Best-effort size guard: only enforced when the server sends Content-Length.
  // Chunked-encoded responses (common in Jenkins) bypass this check and are read
  // fully into memory. Streaming enforcement is a future improvement.
  const contentLength = response.headers.get('content-length')
  if (contentLength && parseInt(contentLength, 10) > CONSOLE_LOG_MAX_BYTES) {
    throw new Error(`Console log too large: ${contentLength} bytes (max ${CONSOLE_LOG_MAX_BYTES})`)
  }
  return response.text()
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Run async fn over items with at most `limit` concurrent executions.
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
async function withConcurrencyLimit(items, limit, fn) {
  const results = []
  for (let i = 0; i < items.length; i += limit) {
    const batch = items.slice(i, i + limit)
    results.push(...await Promise.all(batch.map(fn)))
  }
  return results
}

export function buildOrchestratorManifest(enrichedFailures) {
  return enrichedFailures
    .filter(f => f.spectreUrl)
    .map(f => ({
      tcId: f.tcId,
      specFile: f.specFile,
      errorMsg: f.errorMsg,
      spectreUrl: f.spectreUrl,
      images: f.images ?? null,
    }))
}

export function applyOrchestratorPendingVerdicts(enrichedFailures) {
  return enrichedFailures.map(f =>
    f.spectreUrl
      ? { ...f, verdict: { verdict: 'pending', reason: 'awaiting orchestrator vision analysis' } }
      : f
  )
}

// ── Orchestration ─────────────────────────────────────────────────────────────

/**
 * Extract the --baseUrl value from an npm regression-CI command in the console log.
 * @param {string} consoleText
 * @returns {string}
 */
export function extractBaseUrlFromConsole(consoleText) {
  const m = consoleText.match(/--baseUrl=(\S+)/)
  return m ? m[1] : ''
}

async function main() {
  const jobUrl = process.argv[2]
  if (!jobUrl) {
    console.error('Usage: analyze-job-report.mjs <jenkins_job_url>')
    process.exit(1)
  }

  const config = mergeConfig(process.env, loadDotenv())

  const { baseUrl, jobPath, buildNumber } = parseJenkinsJobUrl(jobUrl)
  const auth = resolveJenkinsAuth(baseUrl, config)

  // Sanitize runKey: replace path separators and dots to prevent directory traversal
  const runKey = `${jobPath.replace(/[^a-zA-Z0-9_-]/g, '_')}_${buildNumber}`
  const runDir = resolveSkillRunDir('analyze-job-report', runKey)

  // Step 1: Fetch console log
  const consoleText = await fetchConsoleLog(baseUrl, jobPath, buildNumber, auth)
  writeFileSync(join(runDir, 'console_log.txt'), consoleText)

  // Step 2: Parse failures
  const failures = parseConsoleSummary(consoleText)
  writeFileSync(join(runDir, 'failures.json'), JSON.stringify(failures, null, 2))

  const testBaseUrl = config.BASE_URL || extractBaseUrlFromConsole(consoleText)

  if (failures.length === 0) {
    const report = generateReport(jobUrl, new Date().toISOString().slice(0, 10), [], testBaseUrl)
    writeFileSync(join(runDir, 'report.md'), report)
    console.log(`[analyze-job-report] No failures found. Report: ${join(runDir, 'report.md')}`)
    return
  }

  // Step 3: Fetch Spectre images for image comparison failures (max 5 concurrent)
  const enrichedFailures = await withConcurrencyLimit(failures, 5, async (failure) => {
    if (!failure.spectreUrl) return failure
    const screenshotDir = join(runDir, 'screenshots', failure.tcId)
    const { baselineImg, actualImg, diffImg, spectreStatus } = await fetchSpectreImages(failure.spectreUrl, screenshotDir)
    return { ...failure, images: { baselineImg, actualImg, diffImg, spectreStatus } }
  })

  // Step 4: Vision analysis for image failures with all 3 screenshots
  const bridge = resolveBridge()
  let finalFailures

  if (bridge === 'orchestrator') {
    // In orchestrator mode the agent performs vision natively.
    // Write a manifest so the agent can read image paths and update verdicts.
    const manifest = buildOrchestratorManifest(enrichedFailures)
    const manifestPath = join(runDir, 'vision-manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
    console.log(`[analyze-job-report] Vision manifest written to ${manifestPath}`)
    console.log('[analyze-job-report] ORCHESTRATOR_ACTION: read vision-manifest.json, view each baseline/actual/diff image, and update report.md verdicts')
    finalFailures = applyOrchestratorPendingVerdicts(enrichedFailures)
  } else {
    finalFailures = await Promise.all(enrichedFailures.map(async (failure) => {
      if (!failure.spectreUrl) return failure
      const { baselineImg, actualImg, diffImg } = failure.images ?? {}
      if (!baselineImg || !actualImg || !diffImg) {
        return { ...failure, verdict: { verdict: 'unknown', reason: 'screenshots unavailable' } }
      }
      try {
        const images = [
          { mediaType: 'image/png', data: readFileSync(baselineImg) },
          { mediaType: 'image/png', data: readFileSync(actualImg) },
          { mediaType: 'image/png', data: readFileSync(diffImg) },
        ]
        const textPrompt = `TC ${failure.tcId}: ${failure.errorMsg || 'image comparison failure'}. Spectre: ${failure.spectreUrl}`
        const result = await callBridgeVision(textPrompt, images)
        return { ...failure, verdict: parseVerdictResponse(result) }
      } catch (err) {
        console.error(`[analyze-job-report] Vision failed for ${failure.tcId}: ${err.message}`)
        return { ...failure, verdict: { verdict: 'unknown', reason: 'vision bridge unavailable' } }
      }
    }))
  }

  // Step 5: Generate report
  const report = generateReport(jobUrl, new Date().toISOString().slice(0, 10), finalFailures, testBaseUrl)
  writeFileSync(join(runDir, 'report.md'), report)
  console.log(`[analyze-job-report] Report written to ${join(runDir, 'report.md')}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
