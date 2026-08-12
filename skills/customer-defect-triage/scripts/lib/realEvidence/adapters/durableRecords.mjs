import { relative as pathRelative, resolve } from 'node:path'
import { canonicalJson } from '../../canonical-json.mjs'
import { sha256 } from '../../sha256.mjs'
import { roots, safeDurableRead } from '../io.mjs'

const streams = new Set(['trace', 'cost', 'journal'])
const streamNames = Object.freeze([...streams])
const attempt = (value) => typeof value === 'string' && /^attempt-[a-f0-9]{16}$/.test(value)
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const recordKeys = Object.freeze(('schemaVersion stream manifestHash runId issueFingerprint issueKey lifecycleGeneration attemptId retryOfAttemptId '
  + 'provider model reasoning limits promptHash requestHash acceptedEvidenceIds sourceKind modelCallId timestamps timing tokens resultHash '
  + 'recordIdentity payload cost').split(' '))
const prefix = (version = 'v2') => `gates/stage-2/attempts/${version}/real/durable-records`
const storageRelative = (attemptId, stream, version) => `${prefix(version)}/${attemptId}/${stream}.json`
const recordPath = (canonicalRoot, attemptId, stream, version) => resolve(canonicalRoot, storageRelative(attemptId, stream, version))

const parse = (text) => {
  try { return JSON.parse(text) } catch { throw new Error('REAL_E2_DURABLE_RECORD_MISSING') }
}
const externalRecord = (value, attemptId, stream, version = 'v2') => exact(value, ['record', 'receipt']) && exact(value.record, recordKeys) &&
  value.record.schemaVersion === `customer-defect-triage/real-e2-stream-record/${version}` && value.record.stream === stream &&
  value.record.attemptId === attemptId && hash(value.record.manifestHash) && hash(value.record.resultHash) &&
  exact(value.record.recordIdentity, ['path', 'writer', 'recordSha256']) && hash(value.record.recordIdentity.recordSha256) &&
  value.record.recordIdentity.path === storageRelative(attemptId, stream, version) && value.record.recordIdentity.writer === 'authenticated_outer_orchestrator' &&
  exact(value.receipt, ['schemaVersion', 'stream', 'writeId', 'recordHash']) &&
  value.receipt.schemaVersion === `customer-defect-triage/real-e2-stream-receipt/${version}` && value.receipt.stream === stream &&
  value.receipt.writeId === `${attemptId}:${stream}` && value.receipt.recordHash === sha256(canonicalJson(value.record))

const stored = (version) => new RegExp(`^${prefix(version)}/(attempt-[a-f0-9]{16})/(trace|cost|journal)\\.json$`)
const validDirectories = (artifactRoot, snapshot, attempts, root) => !snapshot || snapshot
  .filter(({ path, info }) => info.isDirectory() && pathRelative(artifactRoot, path).startsWith(root))
  .every(({ path }) => {
    const relative = pathRelative(artifactRoot, path)
    return relative === root || attempts.has(relative.slice(root.length + 1))
  })

export const governedDurableRecordPaths = async ({ artifactRoot, safeRoot, files, snapshot, readBound, attemptVersion = 'v2' }) => {
  const version = attemptVersion, root = prefix(version), candidates = files.filter((path) => path.startsWith(root))
  const matched = candidates.map((path) => [path, stored(version).exec(path)])
  if (matched.some(([, match]) => !match)) throw new Error('RELOCATED_ARTIFACT_TREE_INVALID')
  const groups = Map.groupBy(matched, ([, match]) => match[1])
  if (!validDirectories(artifactRoot, snapshot, new Set(groups.keys()), root)) throw new Error('RELOCATED_ARTIFACT_TREE_INVALID')
  for (const [attemptId, group] of groups) {
    if (group.length !== streamNames.length || new Set(group.map(([, match]) => match[2])).size !== streamNames.length)
      throw new Error('RELOCATED_ARTIFACT_TREE_INVALID')
    for (const [path, match] of group) {
      let value
      try { value = parse(await readBound(safeRoot, resolve(artifactRoot, path))) } catch { throw new Error('RELOCATED_ARTIFACT_TREE_INVALID') }
      if (!externalRecord(value, attemptId, match[2], version)) throw new Error('RELOCATED_ARTIFACT_TREE_INVALID')
    }
  }
  return Object.freeze(candidates.sort())
}

export const createDurableRecordLoader = (options = {}) => async ({ stream, manifest }) => {
  const version = options.attemptVersion ?? 'v2', root = roots(options).root
  if (!streams.has(stream) || !attempt(manifest?.attemptId)) throw new Error('REAL_E2_DURABLE_RECORD_MISSING')
  try {
    const value = parse(await safeDurableRead(recordPath(root, manifest.attemptId, stream, version), { ...options, canonicalRoot: root }))
    if (!externalRecord(value, manifest.attemptId, stream, version)) throw new Error('REAL_E2_DURABLE_RECORD_MISSING')
    return value
  }
  catch (error) { if (error.message?.startsWith('REAL_E2_')) throw new Error('REAL_E2_DURABLE_RECORD_MISSING'); throw error }
}
