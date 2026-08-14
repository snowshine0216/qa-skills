import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  DELETION_MANIFEST_SCHEMA, anchorField, artifactHash, retentionClass,
} from './policy.mjs'

const FORBIDDEN_KEY = /(?:^|[_-])(?:body|bodies|comment|comments|description|secret|password|token|authorization|cookie|credential)(?:$|[_-])/i
const SERVICENOW = /\b(?:inc|sn)\d{5,}\b/i
const SECRETISH = /password\s*[:=]|bearer\s+\S+|authorization\s*:/i

const rangeOf = (items, field) => {
  const stamps = items.map((item) => item[field]).filter(Boolean).toSorted()
  return { start: stamps[0], end: stamps[stamps.length - 1] }
}

const classEntry = (artifactClass, items) => ({
  class: artifactClass,
  eligibleRange: rangeOf(items, anchorField(artifactClass)),
  count: items.length,
  hashes: items.map(artifactHash),
})

export const createDeletionManifest = (reduction) => {
  const groups = new Map()
  for (const artifact of reduction.eligible ?? []) {
    const artifactClass = retentionClass(artifact.kind)
    groups.set(artifactClass, [...(groups.get(artifactClass) ?? []), artifact])
  }
  return {
    schemaVersion: DELETION_MANIFEST_SCHEMA,
    recordedAt: reduction.now,
    classes: [...groups.entries()].map(([artifactClass, items]) => classEntry(artifactClass, items)),
  }
}

export const appendDeletionManifest = async (path, entry, deps = {}) => {
  const io = { mkdir, open, ...deps }
  await io.mkdir(dirname(path), { recursive: true })
  const handle = await io.open(path, 'a')
  try {
    await handle.write(`${JSON.stringify(entry)}\n`)
    if (typeof handle.sync === 'function') await handle.sync()
  } finally {
    await handle.close()
  }
  return entry
}

const leaksValue = (value) => {
  if (typeof value === 'string') return SERVICENOW.test(value) || SECRETISH.test(value)
  if (Array.isArray(value)) return value.some(leaksValue)
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([key, item]) => FORBIDDEN_KEY.test(key) || leaksValue(item))
}

export const countDeletedContentLeaks = (manifests) =>
  (manifests ?? []).filter((manifest) => leaksValue(manifest)).length
