import { writeFileSync } from 'node:fs'

// Pure: build progress entries from job results
export function buildProgressEntries(jobResults) {
  return jobResults
    .filter(job => {
      const isActive = job.status === 'failed' || job.status === 'running'
      if (!isActive) return false
      const failures = job.failures ?? []
      return failures.some(f => f.verdict?.verdict === 'fix_script')
    })
    .map(job => ({
      group: job.group,
      job_name: job.jobName,
      job_url: job.buildUrl,
      report_path: `output/analyze-job-report/${job.jobName}_${job.buildNumber}/report.md`,
      verdict: 'fix_script',
      fix_status: 'pending',
      fix_completed_at: null,
    }))
}

// Effect: write progress JSON to filePath
export function writeProgress(filePath, version, buildNumber, jobResults) {
  const content = {
    mstr_platform_version: version,
    generated_at: new Date().toISOString(),
    jobs: buildProgressEntries(jobResults),
  }
  writeFileSync(filePath, JSON.stringify(content, null, 2) + '\n', 'utf8')
}
