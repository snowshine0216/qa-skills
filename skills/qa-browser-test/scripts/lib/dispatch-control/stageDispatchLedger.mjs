import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const ledgerPath = (runDir) => join(runDir, 'dispatch', 'stage_pool_requests.json')
const keyOf = (record) => `${record.stage}::${record.unit_id}::${record.generation}`

export async function readStageDispatches(runDir, stage) {
  const records = await readJson(ledgerPath(runDir), [])
  return records.filter((record) => record.stage === stage)
}

export async function recordStageDispatches(runDir, additions) {
  const path = ledgerPath(runDir)
  const current = await readJson(path, [])
  const byKey = new Map(current.map((record) => [keyOf(record), record]))
  for (const record of additions) byKey.set(keyOf(record), { ...record })
  const next = [...byKey.values()]
  await mkdir(dirname(path), { recursive: true })
  await writeJsonAtomic(path, next)
  return next
}
