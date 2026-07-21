#!/usr/bin/env node

import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { getJenkinsConfig, mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { buildAuthHeader } from './jenkins.mjs'
import { DEFAULT_RUBRICS, mergeRubrics, extractPixelCount, evaluateImageComparison } from './rubrics.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

// ── Pure functions ────────────────────────────────────────────────────────────

// Encode a folder job path: "A/B/C" → "A/job/B/job/C" (each segment URL-encoded)
export function encodeJobPath(jobName) {
  const segments = jobName.split('/')
  return segments.map(s => encodeURIComponent(s)).join('/job/')
}

// Build artifact download URL, handling folder job names
export function buildArtifactUrl(baseUrl, job, build, relativePath) {
  const encodedPath = encodeJobPath(job)
  return `${baseUrl}/job/${encodedPath}/${build}/artifact/${relativePath}`
}

// Filter artifact list to image files (PNG/JPG/JPEG, case-insensitive)
export function filterImageArtifacts(artifacts) {
  return artifacts.filter(a => /\.(png|jpg|jpeg)$/i.test(a.fileName))
}

// Sanitize artifact path — throws if result escapes outputDir (path traversal guard)
export function sanitizeArtifactPath(outputDir, relativePath) {
  const normalized = resolve(outputDir, relativePath)
  const base = resolve(outputDir)
  if (!normalized.startsWith(base + '/') && normalized !== base) {
    throw new Error(`Path traversal detected: "${relativePath}" escapes output directory`)
  }
  return normalized
}

// Parse console log for failures. Returns:
// { general: string[], imageComparison: [{ testName, consoleLines, pixelCount }] }
export function parseConsoleFailures(consoleText) {
  const lines = consoleText.split('\n')
  const general = []
  const imageComparison = []

  // Patterns that signal image comparison failures
  const imageFailurePattern = /(?:FAILED|FAILURE|AssertionError)[^\n]*(?:\d+\s+pixels?\s+(?:differ|mismatch)|image\s+comparison|screenshot\s+comparison)/i
  const pixelDiffPattern = /^FAILED\s+(\S+).*?(\d+)\s+pixels?\s+differ/i

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Detect image comparison failure lines
    const pixelMatch = line.match(pixelDiffPattern)
    if (pixelMatch) {
      const testName = pixelMatch[1].replace(/:$/, '')
      const pixelCount = parseInt(pixelMatch[2], 10)
      // Collect context lines (up to 3 following lines)
      const consoleLines = [line, ...lines.slice(i + 1, i + 4).filter(l => l.trim())]
      imageComparison.push({ testName, consoleLines, pixelCount })
      continue
    }

    // Broader image comparison detection
    if (imageFailurePattern.test(line)) {
      const testName = extractTestName(line) ?? 'unknown'
      const consoleLines = [line]
      const pixelCount = extractPixelCount(line, DEFAULT_RUBRICS.imageComparison.pixelCountPatterns)
      imageComparison.push({ testName, consoleLines, pixelCount })
      continue
    }

    // General failures
    if (/BUILD FAILED|BUILD FAILURE|Error:|Exception:|FAILED:|Tests FAILED/i.test(line) &&
        !imageFailurePattern.test(line)) {
      general.push(line.trim())
    }
  }

  return { general, imageComparison }
}

// Extract test name from a FAILED line like "FAILED testLogin: ..."
function extractTestName(line) {
  const match = line.match(/FAILED\s+(\S+)/i)
  return match ? match[1].replace(/:$/, '') : null
}

// Pure: parse mismatch images from an HTML Publisher report's result.html.
// Returns [{ testName, imageIndex, percentDiff }] for each failing screenshot.
// percentDiff is 0–1 (fullCompare value) or null if not parseable.
export function parseHtmlMismatchImages(html) {
  const results = []
  // Match: src="./mismatch/<testName>/<index>.png"
  const imgRe = /src="\.\/mismatch\/([^/]+)\/(\d+)\.png"/g
  // For each image, also try to find the nearest imageCompareDiff text before it
  let match
  while ((match = imgRe.exec(html)) !== null) {
    const testName = match[1]
    const imageIndex = parseInt(match[2], 10)
    // Search backward from image position for the nearest imageCompareDiff value
    const before = html.slice(Math.max(0, match.index - 800), match.index)
    const diffMatches = [...before.matchAll(/fullCompare_\d+=([0-9.]+)/g)]
    const percentDiff = diffMatches.length > 0 ? parseFloat(diffMatches[diffMatches.length - 1][1]) : null
    results.push({ testName, imageIndex, percentDiff })
  }
  return results
}

// Compute overall verdict from parsed failures
// ZERO failures AND no image comparison → 'unknown' (build may be broken in unrecognized way)
export function computeVerdict(generalFailures, imageComparison) {
  if (generalFailures.length === 0 && imageComparison.length === 0) return 'unknown'
  if (generalFailures.length > 0) return 'real_failure'
  if (imageComparison.some(ic => ic.verdict === 'real_failure')) return 'real_failure'
  if (imageComparison.some(ic => ic.verdict === 'unknown')) return 'unknown'
  return 'false_alarm'
}

// ── I/O ───────────────────────────────────────────────────────────────────────

async function requestText(url, authHeader) {
  const res = await fetch(url, {
    headers: { Authorization: authHeader },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${url}`)
    err.status = res.status
    throw err
  }
  return res.text()
}

async function requestJson(url, authHeader) {
  const res = await fetch(url, {
    headers: { Authorization: authHeader, Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${url}`)
    err.status = res.status
    throw err
  }
  return res.json()
}

async function downloadBinary(url, authHeader, localPath) {
  mkdirSync(dirname(localPath), { recursive: true })
  const res = await fetch(url, {
    headers: { Authorization: authHeader },
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${url}`)
    err.status = res.status
    throw err
  }
  const buf = await res.arrayBuffer()
  writeFileSync(localPath, Buffer.from(buf))
}

// I/O: fetch mismatch images from a Jenkins HTML Publisher report (HTML_20Report).
// Returns { imageArtifacts, imageComparison } to merge into the analysis.
// reportName defaults to 'HTML_20Report' (the urlName Jenkins assigns to "HTML Report").
export async function fetchHtmlReportImages(baseUrl, job, buildNum, auth, outputDir, reportName = 'HTML_20Report') {
  const jobPath = encodeJobPath(job)
  const reportBaseUrl = `${baseUrl}/job/${jobPath}/${buildNum}/${reportName}`
  const resultHtmlUrl = `${reportBaseUrl}/result.html`

  let html
  try {
    html = await requestText(resultHtmlUrl, auth)
  } catch (err) {
    if (err.status === 404 || err.status === 403 || err.status === 401) return { imageArtifacts: [], imageComparison: [] }
    throw err
  }

  const parsed = parseHtmlMismatchImages(html)
  if (parsed.length === 0) return { imageArtifacts: [], imageComparison: [] }

  const imagesDir = join(outputDir, 'images', 'html_report')
  const imageArtifacts = []
  const imageComparison = []

  for (const { testName, imageIndex, percentDiff } of parsed) {
    const relativePath = `mismatch/${testName}/${imageIndex}.png`
    const imageUrl = `${reportBaseUrl}/${relativePath}`
    let localPath = null

    try {
      localPath = sanitizeArtifactPath(imagesDir, relativePath)
      await downloadBinary(imageUrl, auth, localPath)
    } catch (err) {
      console.error(`[analyze-job] Warning: could not download html report image ${relativePath}: ${err.message}`)
      localPath = null
    }

    const name = `${testName}_${imageIndex}.png`
    imageArtifacts.push({ name, relativePath, localPath, url: imageUrl })
    imageComparison.push({ testName, imageIndex, percentDiff, consoleLines: [] })
  }

  return { imageArtifacts, imageComparison }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.ci || !args.job || !args.outputDir) {
    console.error(
      'Usage: analyze-job.mjs --ci <label> --job <name> [--build <n>|--last] --output-dir <path> [--rubrics <json>]'
    )
    process.exit(1)
  }

  const config = mergeConfig(process.env, loadDotenv())
  const { url, user, token } = getJenkinsConfig(config, args.ci)
  const baseUrl = url.replace(/\/$/, '')
  const auth = buildAuthHeader(user, token)
  const rubrics = args.rubrics ? mergeRubrics(DEFAULT_RUBRICS, JSON.parse(args.rubrics)) : DEFAULT_RUBRICS

  mkdirSync(args.outputDir, { recursive: true })

  // Resolve build number
  let buildNum = args.build
  try {
    if (!buildNum || args.last) {
      const jobPath = encodeJobPath(args.job)
      const jobData = await requestJson(
        `${baseUrl}/job/${jobPath}/api/json?tree=lastBuild[number]`,
        auth
      )
      buildNum = jobData.lastBuild?.number
      if (!buildNum) throw new Error('No lastBuild found')
    }
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      writeFileSync(
        join(args.outputDir, 'analysis.json'),
        JSON.stringify({ job: args.job, verdict: 'unknown', error: 'auth_failure' }, null, 2)
      )
      process.exit(0)
    }
    throw err
  }

  // Fetch console log
  const jobPath = encodeJobPath(args.job)
  let consoleText = ''
  try {
    consoleText = await requestText(
      `${baseUrl}/job/${jobPath}/${buildNum}/consoleText`,
      auth
    )
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      writeFileSync(
        join(args.outputDir, 'analysis.json'),
        JSON.stringify({ job: args.job, build: buildNum, verdict: 'unknown', error: 'auth_failure' }, null, 2)
      )
      process.exit(0)
    }
    // 404 or other: continue with empty console
  }

  const { general, imageComparison: rawImageComparison } = parseConsoleFailures(consoleText)

  // Evaluate each image comparison failure against rubrics
  const imageComparison = rawImageComparison.map(ic => ({
    ...ic,
    ...evaluateImageComparison(ic, rubrics),
  }))

  // Fetch artifact list for image downloads
  let imageArtifacts = []
  try {
    const buildData = await requestJson(
      `${baseUrl}/job/${jobPath}/${buildNum}/api/json?tree=artifacts[displayPath,fileName,relativePath],url`,
      auth
    )
    const buildUrl = buildData.url ?? `${baseUrl}/job/${jobPath}/${buildNum}/`
    const allArtifacts = buildData.artifacts ?? []
    const imageFiles = filterImageArtifacts(allArtifacts)

    const imagesDir = join(args.outputDir, 'images')
    for (const artifact of imageFiles) {
      const artifactUrl = buildArtifactUrl(baseUrl, args.job, buildNum, artifact.relativePath)
      let localPath = null
      let downloadError = null
      try {
        localPath = sanitizeArtifactPath(imagesDir, artifact.relativePath)
        await downloadBinary(artifactUrl, auth, localPath)
      } catch (err) {
        downloadError = err.message
        localPath = null
      }
      imageArtifacts.push({
        name: artifact.fileName,
        relativePath: artifact.relativePath,
        localPath,
        url: artifactUrl,
        ...(downloadError ? { error: downloadError } : {}),
      })
    }
  } catch (err) {
    if (err.status !== 404) {
      console.error(`[analyze-job] Warning: could not fetch artifacts: ${err.message}`)
    }
    // 404 or artifact fetch failure: continue with empty artifacts
  }

  // Also fetch mismatch images from HTML Publisher report (HTML_20Report).
  // These jobs publish side-by-side comparison PNGs there rather than as standalone artifacts.
  try {
    const htmlReport = await fetchHtmlReportImages(baseUrl, args.job, buildNum, auth, args.outputDir)
    imageArtifacts.push(...htmlReport.imageArtifacts)
    imageComparison.push(...htmlReport.imageComparison)
  } catch (err) {
    console.error(`[analyze-job] Warning: could not fetch html report images: ${err.message}`)
  }

  const verdict = computeVerdict(general, imageComparison)
  const needsVisualInspection = imageArtifacts.length > 0

  const analysis = {
    job: args.job,
    build: buildNum,
    consoleFailures: general,
    imageComparison,
    imageArtifacts,
    verdict,
    needsVisualInspection,
  }

  writeFileSync(join(args.outputDir, 'analysis.json'), JSON.stringify(analysis, null, 2))
  console.log(`[analyze-job] ${args.job} #${buildNum} → verdict: ${verdict}`)
}

function parseArgs(argv) {
  const result = { ci: null, job: null, build: null, last: false, outputDir: null, rubrics: null }
  let i = 0
  while (i < argv.length) {
    if (argv[i] === '--ci') { result.ci = argv[++i] }
    else if (argv[i] === '--job') { result.job = argv[++i] }
    else if (argv[i] === '--build') { result.build = argv[++i] }
    else if (argv[i] === '--last') { result.last = true }
    else if (argv[i] === '--output-dir') { result.outputDir = argv[++i] }
    else if (argv[i] === '--rubrics') { result.rubrics = argv[++i] }
    i++
  }
  return result
}

if (isMainModule(import.meta.url)) {
  main().catch(err => { console.error(err.message); process.exit(1) })
}
