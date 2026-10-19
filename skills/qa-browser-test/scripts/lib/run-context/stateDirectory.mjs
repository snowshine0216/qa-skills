import { mkdir } from 'node:fs/promises'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'

export async function prepareRunStateDirectory(runDir) {
  await assertProgressRecoveryClear(runDir)
  await mkdir(runDir, { recursive: true })
}
