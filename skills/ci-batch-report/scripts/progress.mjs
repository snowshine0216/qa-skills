import { writeFileSync } from 'node:fs'
import { resolveAction, resolveJustification } from '../../../lib/report-columns.mjs'

// Pure: build per-failure progress entries from job results
export function buildProgressEntries(jobResults) {
  const entries = []
  for (const job of jobResults) {
    if (job.status !== 'failed' && job.status !== 'running') continue
    for (const f of (job.failures ?? [])) {
      if (resolveAction(f) !== 'fix script') continue
      entries.push({
        base_url: job.baseUrl ?? null,
        tc_id: f.tcId ?? null,
        job: job.jobName,
        spec_file: f.specFile ?? null,
        justification: resolveJustification(f),
        status: 'pending',
      })
    }
  }
  return entries
}

// Effect: write progress JSON to filePath
export function writeProgress(filePath, version, jobResults) {
  const content = {
    schema_version: 2,
    mstr_platform_version: version,
    generated_at: new Date().toISOString(),
    failures: buildProgressEntries(jobResults),
  }
  writeFileSync(filePath, JSON.stringify(content, null, 2) + '\n', 'utf8')
}
