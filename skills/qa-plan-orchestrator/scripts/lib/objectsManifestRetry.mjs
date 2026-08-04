import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const failedClassification = (reason, fixturesRequired) => ({
  written: false,
  reason,
  fixturesRequired,
  dependencyClassification: 'failed',
})

export function classifierRetryState(outputPath) {
  const stagingDir = join(dirname(outputPath), '.staging', 'objects-to-create')
  const stagedPath = join(stagingDir, 'classifier-output.json')
  return {
    stagedPath,
    retryAlreadyConsumed: existsSync(join(stagingDir, 'classifier-validation-feedback.md')),
  }
}
