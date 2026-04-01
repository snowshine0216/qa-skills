// Pure: build an openclaw manifest entry for a single job
function buildManifestEntry(job) {
  const { jobName, buildUrl, buildNumber, status } = job
  const baseTask =
    `Execute: bash skills/analyze-job-report/scripts/run.sh ${buildUrl}\n\n` +
    `After the script runs:\n` +
    `1. Check stdout for a line starting with ORCHESTRATOR_ACTION:\n` +
    `2. If present, read the full instructions that follow\n` +
    `3. Open vision-manifest.json at the path specified\n` +
    `4. For each image comparison entry: view baseline, actual, and diff images; assign a verdict\n` +
    `5. Update final-failures.json with the real verdicts (replacing 'pending')\n` +
    `6. Do not return until final-failures.json contains no 'pending' verdicts\n\n` +
    `Output ends up at: output/analyze-job-report/${jobName}_${buildNumber}/final-failures.json`

  const task =
    status === 'running'
      ? baseTask + '\n\nNote: build may still be in progress — analyze what\'s available so far'
      : baseTask

  return {
    openclaw: {
      agentName: 'ci-batch-report-analyzer',
      args: {
        task,
        label: jobName,
        mode: 'run',
        runtime: 'subagent',
        output_file: `output/analyze-job-report/${jobName}_${buildNumber}/final-failures.json`,
      },
    },
  }
}

// Pure: build the full spawn manifest from job results
export function buildSpawnManifest(jobResults, _runDir) {
  const includedJobs = jobResults.filter(
    job => job.status === 'failed' || job.status === 'running'
  )

  const requests = includedJobs.map(buildManifestEntry)

  return { version: 1, requests }
}
