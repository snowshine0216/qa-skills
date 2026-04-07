import { mkdirSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { getJenkinsConfig } from '../../../lib/env.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'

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

// Effect: sanitize job name for use as directory name
function sanitizeJobName(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_')
}

// Effect: download all PNG artifacts + console for a single job
export async function downloadJobImages(job, runDir, config, ciLabel, baselinePrefix = 'baseline-', actualPrefix = 'actual-', fetchFn = fetch) {
  const { url: ciUrl, user, token } = getJenkinsConfig(config, ciLabel)
  const authHeader = buildAuthHeader(user, token)

  const jobDir = join(runDir, 'jobs', sanitizeJobName(job.jobName))
  const imagesDir = join(jobDir, 'images')
  mkdirSync(imagesDir, { recursive: true })

  // Fetch artifact list
  const artifactsUrl = `${job.buildUrl.replace(/\/$/, '')}/api/json?tree=artifacts[fileName,relativePath]`
  const artifactsRes = await fetchFn(artifactsUrl, { headers: { Authorization: authHeader } })
  if (!artifactsRes.ok) {
    console.warn(`[android-jobs-analyze] Failed to fetch artifacts for ${job.jobName}: HTTP ${artifactsRes.status}`)
    const entry = buildJobEntry(job, [])
    return { entry, jobDir }
  }

  const { artifacts = [] } = await artifactsRes.json()
  const pngArtifacts = artifacts.filter(a => a.fileName.endsWith('.png'))

  // Download each PNG
  const succeeded = []
  const failed = []
  for (const artifact of pngArtifacts) {
    const downloadUrl = `${job.buildUrl.replace(/\/$/, '')}/artifact/${artifact.relativePath}`
    try {
      const res = await fetchFn(downloadUrl, { headers: { Authorization: authHeader } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buffer = Buffer.from(await res.arrayBuffer())
      const safeFileName = basename(artifact.fileName)
      writeFileSync(join(imagesDir, safeFileName), buffer)
      succeeded.push(safeFileName)
    } catch (err) {
      console.warn(`[android-jobs-analyze] Failed to download ${artifact.fileName} for ${job.jobName}: ${err.message}`)
      failed.push(artifact.fileName)
    }
  }

  // Fetch console log
  try {
    const consoleUrl = `${job.buildUrl.replace(/\/$/, '')}/consoleText`
    const consoleRes = await fetchFn(consoleUrl, { headers: { Authorization: authHeader } })
    if (consoleRes.ok) {
      writeFileSync(join(jobDir, 'console.txt'), await consoleRes.text(), 'utf8')
    }
  } catch {
    // console log is best-effort
  }

  const imagePairs = findImagePairs(succeeded, baselinePrefix, actualPrefix)
  const entry = buildJobEntry(job, imagePairs)

  // Write job-manifest.json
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
