import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { runMetricAcquisitionCli } from './lib/runtime/metricAcquisition.mjs'

export { runMetricAcquisitionCli }

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await runMetricAcquisitionCli()
  process.stdout.write(`${JSON.stringify({ exitCode: result.exitCode, dryRun: result.budget?.transportCount === 0, issues: result.issues ?? [] })}\n`)
  process.exitCode = result.exitCode
}
