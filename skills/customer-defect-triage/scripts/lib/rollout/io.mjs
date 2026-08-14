import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256 } from '../sha256.mjs'
import { isFixturePath } from '../stage4/paths.mjs'
import { writeJson } from '../stage4/persist.mjs'
import { writeExclusiveFile } from '../stageEntry/persist.mjs'
import { REAL_RELATIVE, SOURCE_SIMULATION } from './constants.mjs'

const A5_SEGMENT = /(?:^|\/)automated\/A5(?:\/|$)/

export const isA5Path = (value) => typeof value === 'string' && A5_SEGMENT.test(value.replaceAll('\\', '/'))

export const rejectRealProvenance = (paths = [], documents = []) => {
  const fixtures = paths.filter((path) => isFixturePath(path))
  if (fixtures.length > 0) {
    throw new Error(`Fixture paths cannot satisfy a real rollout phase: ${fixtures.join(', ')}`)
  }
  const automated = paths.filter((path) => isA5Path(path))
  if (automated.length > 0) {
    throw new Error(`automated/A5 artifacts cannot satisfy a real rollout phase: ${automated.join(', ')}`)
  }
  if (documents.some((document) => document?.sourceKind === SOURCE_SIMULATION)) {
    throw new Error('sourceKind simulation cannot satisfy a real rollout phase')
  }
}

export const hashBytes = (bytes) => sha256(bytes)

export const readExisting = async (path, label) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(`${label} not found: ${path}`)
    throw error
  }
}

export const readExistingJson = async (path, label) => JSON.parse(await readExisting(path, label))

export const writeExclusiveJson = async (path, value) => {
  const bytes = `${JSON.stringify(value, null, 2)}\n`
  await writeExclusiveFile(path, bytes, 0o400)
  return { path, bytes, sha256: hashBytes(bytes) }
}

export const writeResultJson = (path, value) => writeJson(path, value)

export const fileSha = async (path, label) => hashBytes(await readExisting(path, label))

export const realPaths = (root) => Object.fromEntries(
  Object.entries(REAL_RELATIVE).map(([name, relative]) => [name, join(root, relative)]),
)

export const deliveryPaths = (root) => [
  join(root, 'canary', 'delivery', 'teams-hourly-receipt.json'),
  join(root, 'canary', 'delivery', 'teams-daily-receipt.json'),
  join(root, 'canary', 'delivery', 'feishu-daily-receipt.json'),
  join(root, 'canary', 'delivery', 'rendered-payloads.md'),
  join(root, 'canary', 'delivery', 'inclusion-reconciliation.json'),
]

export const hashDeliveryArtifacts = async (root) =>
  Promise.all(deliveryPaths(root).map((path) => fileSha(path, 'Canary delivery artifact')))
