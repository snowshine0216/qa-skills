import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getJenkinsConfig } from '../../../lib/env.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'
import { parseHtmlMismatchImages } from '../../jenkins/scripts/analyze-job.mjs'

// Pure: pair baseline and actual image files by label (suffix after prefix)
export function findImagePairs(files, baselinePrefix = 'baseline-', actualPrefix = 'actual-') {
  const pngFiles = files.filter(f => f.endsWith('.png'))

  const baselines = new Map()
  const actuals = new Map()
  const unpaired = []

  for (const file of pngFiles) {
    if (file.startsWith(baselinePrefix)) {
      const label = file.slice(baselinePrefix.length, -'.png'.length)
      baselines.set(label, file)
    } else if (file.startsWith(actualPrefix)) {
      const label = file.slice(actualPrefix.length, -'.png'.length)
      actuals.set(label, file)
    } else {
      unpaired.push(file)
    }
  }

  const pairs = []
  const allLabels = new Set([...baselines.keys(), ...actuals.keys()])

  for (const label of allLabels) {
    pairs.push({
      label,
      baselineFile: baselines.get(label) ?? null,
      actualFile: actuals.get(label) ?? null,
    })
  }

  return pairs
}

// Pure: build a job entry from resolved job + image pairs
export function buildJobEntry(job, imagePairs) {
  return {
    jobName: job.jobName,
    buildNumber: job.buildNumber,
    buildUrl: job.buildUrl,
    imagePairs,
    noImages: imagePairs.length === 0,
  }
}

// Pure: map HTML report mismatch images to image pairs for downstream analysis
export function buildMismatchImagePairs(mismatchImages) {
  return mismatchImages.map(({ testName, imageIndex }) => ({
    label: `${testName}_${imageIndex}`,
    baselineFile: null,
    actualFile: `${testName}_${imageIndex}.png`,
  }))
}

// Effect: sanitize job name for use as directory name
function sanitizeJobName(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_')
}

// Effect: download mismatch images from HTML Publisher report + console for a single job
export async function downloadJobImages(job, runDir, config, ciLabel, fetchFn = fetch) {
  const { url: ciUrl, user, token } = getJenkinsConfig(config, ciLabel)
  const authHeader = buildAuthHeader(user, token)

  const jobDir = join(runDir, 'jobs', sanitizeJobName(job.jobName))
  const imagesDir = join(jobDir, 'images')
  mkdirSync(imagesDir, { recursive: true })

  const buildBaseUrl = job.buildUrl.replace(/\/$/, '')
  const reportBaseUrl = `${buildBaseUrl}/HTML_20Report`

  // Fetch HTML Publisher report and parse mismatch image locations
  let mismatchImages = []
  try {
    const htmlRes = await fetchFn(`${reportBaseUrl}/result.html`, { headers: { Authorization: authHeader } })
    if (htmlRes.ok) {
      const html = await htmlRes.text()
      mismatchImages = parseHtmlMismatchImages(html)
    } else {
      console.warn(`[android-jobs-analyze] HTML report not found for ${job.jobName}: HTTP ${htmlRes.status}`)
    }
  } catch (err) {
    console.warn(`[android-jobs-analyze] Failed to fetch HTML report for ${job.jobName}: ${err.message}`)
  }

  // Download each mismatch image
  const succeeded = []
  const failed = []
  for (const { testName, imageIndex } of mismatchImages) {
    const relativePath = `mismatch/${testName}/${imageIndex}.png`
    const imageUrl = `${reportBaseUrl}/${relativePath}`
    const fileName = `${testName}_${imageIndex}.png`
    try {
      const res = await fetchFn(imageUrl, { headers: { Authorization: authHeader } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buffer = Buffer.from(await res.arrayBuffer())
      writeFileSync(join(imagesDir, fileName), buffer)
      succeeded.push(fileName)
    } catch (err) {
      console.warn(`[android-jobs-analyze] Failed to download ${relativePath} for ${job.jobName}: ${err.message}`)
      failed.push(relativePath)
    }
  }

  // Fetch console log (best-effort)
  try {
    const consoleRes = await fetchFn(`${buildBaseUrl}/consoleText`, { headers: { Authorization: authHeader } })
    if (consoleRes.ok) {
      writeFileSync(join(jobDir, 'console.txt'), await consoleRes.text(), 'utf8')
    }
  } catch {
    // console log is best-effort
  }

  const imagePairs = buildMismatchImagePairs(mismatchImages)
  const entry = buildJobEntry(job, imagePairs)

  writeFileSync(join(jobDir, 'job-manifest.json'), JSON.stringify({
    jobName: job.jobName,
    buildNumber: job.buildNumber,
    buildUrl: job.buildUrl,
    artifacts: succeeded,
    failed,
    pairs: imagePairs,
  }, null, 2) + '\n', 'utf8')

  return { entry, jobDir }
}
