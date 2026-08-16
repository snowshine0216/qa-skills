import { sanitizeJobRunKey } from '../../../lib/jenkins-auth.mjs'
import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'

// Pure: strip control characters from a URL to prevent prompt injection
function sanitizeBuildUrl(url) {
  if (typeof url !== 'string') return ''
  return url.replace(/[\r\n\t\x00-\x1f]/g, '').trim()
}

// Pure: build a dispatch manifest entry for a single job
function buildManifestEntry(job) {
  const { jobName, buildUrl, buildNumber, status } = job
  const safeUrl = sanitizeBuildUrl(buildUrl)
  const baseTask =
    `Execute: bash skills/analyze-job-report/scripts/run.sh ${safeUrl}\n\n` +
    `After the script runs:\n` +
    `1. Check stdout for a line starting with ORCHESTRATOR_ACTION:\n` +
    `2. If present, read the full instructions that follow\n` +
    `3. Open vision-manifest.json at the path specified\n` +
    `4. For each image comparison entry: view baseline, actual, and diff images; assign a verdict\n` +
    `5. Update final-failures.json with the real verdicts (replacing 'pending')\n` +
    `6. Do not return until final-failures.json contains no 'pending' verdicts\n\n` +
    `Output ends up at: output/analyze-job-report/${sanitizeJobRunKey(jobName, buildNumber)}/final-failures.json`

  const task =
    status === 'running'
      ? baseTask + '\n\nNote: build may still be in progress — analyze what\'s available so far'
      : baseTask

  return buildDispatchRequest({
    agentName: 'ci-batch-report-analyzer',
    args: {
      task,
      label: jobName,
      mode: 'run',
      runtime: 'subagent',
      output_file: `output/analyze-job-report/${sanitizeJobRunKey(jobName, buildNumber)}/final-failures.json`,
    },
  })
}

// Pure: build the full spawn manifest from job results
export function buildSpawnManifest(jobResults) {
  const includedJobs = jobResults.filter(
    job => job.status === 'failed' || job.status === 'running'
  )

  const requests = includedJobs.map(buildManifestEntry)

  return { version: 1, requests }
}
