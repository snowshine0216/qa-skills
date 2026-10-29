import { assertSourceEnvelope, assertInputEnvelope, inputItem, assertProjection } from '../intake-contract.mjs'
import { assertSnapshot, snapshotItem } from '../adapters.mjs'
import { assertItems, projectedSource } from '../index.mjs'
import { readSource, verifyInput, verifiedBytes } from '../source.mjs'
import { identity } from './contract.mjs'

function dependencies(root, source, data) {
  // Validate every original reference before attempting any member salvage.
  for (const input of data.inputs ?? []) verifyInput(root, input)
  for (const artifact of source.downloads ?? []) {
    if (!artifact.path?.endsWith('.zip')) throw new Error('UNSUPPORTED_DOWNLOAD')
    verifiedBytes(root, artifact)
  }
}

function normalizedMember(item, data, duplicate) {
  if (duplicate) throw new Error('DUPLICATE_ITEM_ID')
  const result = snapshotItem(inputItem(item), data)
  assertItems([result])
  return result
}

export function readIndependentSnapshot(root, descriptor) {
  assertSourceEnvelope(descriptor)
  identity(descriptor.id, 'SOURCE_ID')
  const data = readSource(root, descriptor)
  if (data.schema !== 'qa-progress-review-items/v1') throw new Error('UNSUPPORTED_SOURCE_SCHEMA')
  assertInputEnvelope(data)
  assertSnapshot(data)
  // Non-item containers retain strict structural validation.
  for (const name of ['knownItems', 'observations']) {
    if (data[name] != null && !Array.isArray(data[name])) throw new Error('INVALID_PROJECTION_SHAPE')
    for (const item of data[name] ?? []) inputItem(item)
  }
  dependencies(root, descriptor, data)
  const counts = new Map()
  for (const item of data.items) {
    if (typeof item?.id === 'string') counts.set(item.id, (counts.get(item.id) ?? 0) + 1)
  }
  const members = data.items.map((item, index) => {
    try { return { item: normalizedMember(item, data, counts.get(item?.id) > 1) } }
    catch (error) {
      return { rejection: { sourceId: descriptor.id, sourceSha256: descriptor.sha256,
        array: 'items', index, code: /^[A-Z_]+$/.test(error.message) ? error.message : 'INVALID_ITEM',
        action: 'Repair the member in a new immutable source; the original is retained.' } }
    }
  })
  const projection = assertProjection({ ...data, items: members.flatMap(member => member.item ? [member.item] : []) })
  return { source: projectedSource(descriptor, projection),
    rejectedMembers: members.flatMap(member => member.rejection ? [member.rejection] : []) }
}
