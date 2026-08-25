// I/O: this POST's queueUrl receipt. Never persist params Password.
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { CI_TRIGGER_FILENAME } from './ciConstants.mjs'

export function ciTriggerPath(runDir) {
  return join(runDir, CI_TRIGGER_FILENAME)
}

export async function readCiTrigger(runDir) {
  return readJson(ciTriggerPath(runDir), null)
}

export async function writeCiTrigger(runDir, { queueUrl, job, buildNumber } = {}) {
  const record = { queueUrl, job }
  if (buildNumber != null) record.buildNumber = buildNumber
  await writeJsonAtomic(ciTriggerPath(runDir), record)
  return record
}
