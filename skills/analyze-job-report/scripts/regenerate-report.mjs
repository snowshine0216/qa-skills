import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { generateReport } from './generate-report.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

if (isMainModule(import.meta.url)) {
  const rawArg = process.argv[2]
  if (!rawArg) {
    console.error('Usage: regenerate-report.mjs <run-dir>')
    process.exit(1)
  }
  const runDir = resolve(rawArg)

  const metadata = JSON.parse(readFileSync(join(runDir, 'metadata.json'), 'utf8'))
  const { jobUrl, date, baseUrl } = metadata
  if (!jobUrl || !date) {
    console.error('[regenerate-report] metadata.json is missing required fields: jobUrl, date')
    process.exit(1)
  }

  const failures = JSON.parse(readFileSync(join(runDir, 'final-failures.json'), 'utf8'))
  const report = generateReport(jobUrl, date, failures, baseUrl ?? '')
  writeFileSync(join(runDir, 'report.md'), report)
  console.log(`[analyze-job-report] Report regenerated: ${join(runDir, 'report.md')}`)
}
