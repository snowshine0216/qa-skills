import { join, resolve } from 'node:path'
import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'

// Pure: sanitize a job name for safe embedding in an LLM prompt
function sanitizeForPrompt(name) {
  // Allow only typical CI job name characters; strip anything that could alter prompt intent
  return String(name).replace(/[^a-zA-Z0-9 _\-./]/g, '_')
}

// Pure: build one dispatch manifest entry for an image pair
export function buildManifestEntry(job, pair, imagesDir) {
  const verdictPath = resolve(join(imagesDir, `verdict-${pair.label}.json`))

  let task
  if (!pair.baselineFile && pair.actualFile) {
    // Mismatch composite: single side-by-side image from Jenkins HTML Publisher
    // Left side = baseline (with red outline marking the mismatch region)
    // Right side = actual test result
    task = [
      `Analyze this Android test failure for job '${sanitizeForPrompt(job.jobName)}'.`,
      `Mismatch image: ${join(imagesDir, pair.actualFile)}`,
      `(This is a side-by-side composite: left side is the baseline with a red outline marking the mismatch region, right side is the actual test result.)`,
      `IMPORTANT: Both baseline and actual images are present in this single composite image. Do NOT report "no baseline provided."`,
    ].join('\n')
  } else {
    const baselineLine = pair.baselineFile
      ? `Baseline: ${join(imagesDir, pair.baselineFile)}`
      : 'Baseline: (none — only actual image available)'
    const actualLine = pair.actualFile
      ? `Actual: ${join(imagesDir, pair.actualFile)}`
      : 'Actual: (none — only baseline image available)'
    task = [
      `Analyze this Android test failure for job '${sanitizeForPrompt(job.jobName)}'.`,
      baselineLine,
      actualLine,
    ].join('\n')
  }

  return buildDispatchRequest({
    agentName: 'android-image-comparison-reviewer',
    args: {
      task,
      label: `${job.jobName}/${pair.label}`,
      output_file: verdictPath,
      output_format: 'json',
      mode: 'run',
      runtime: 'subagent',
    },
  })
}

// Pure: build one dispatch manifest entry for console log analysis
export function buildConsoleManifestEntry(job, jobDir) {
  const consolePath = join(jobDir, 'console.txt')
  const verdictPath = resolve(join(jobDir, 'console-verdict.json'))

  const task = [
    `Analyze this Android CI console log for job '${sanitizeForPrompt(job.jobName)}'.`,
    `Console log: ${consolePath}`,
    `This job failed but produced no HTML screenshot report. Determine why.`,
  ].join('\n')

  return buildDispatchRequest({
    agentName: 'android-console-log-analyzer',
    args: {
      task,
      label: `console/${job.jobName}`,
      output_file: verdictPath,
      output_format: 'json',
      mode: 'run',
      runtime: 'subagent',
    },
  })
}

// Pure: build the full spawn manifest from all job analyses
export function buildSpawnManifest(jobAnalyses, runDir) {
  const requests = []

  for (const job of jobAnalyses) {
    if (job.noImages || job.imagePairs.length === 0) {
      if (job.noImages) {
        const jobDir = join(runDir, 'jobs', sanitizeJobName(job.jobName))
        requests.push(buildConsoleManifestEntry(job, jobDir))
      }
      continue
    }
    const imagesDir = join(runDir, 'jobs', sanitizeJobName(job.jobName), 'images')
    for (const pair of job.imagePairs) {
      requests.push(buildManifestEntry(job, pair, imagesDir))
    }
  }

  return { version: 1, requests }
}

function sanitizeJobName(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_')
}
