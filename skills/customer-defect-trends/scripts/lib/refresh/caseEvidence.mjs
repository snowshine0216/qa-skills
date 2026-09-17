import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeFileAtomicExclusive, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { originContextForCase } from '../http/caseContext.mjs'
import { readOriginSources } from '../http/originSources.mjs'
import { caseSemanticDigest, validateCasePacket } from '../investigation/casePacket.mjs'
import { withRefreshLock } from './lock.mjs'
import { snapshotDir } from './store.mjs'

export const CASE_POINTER_SCHEMA = 'case-current-pointer/v1'
const HEX = /^[a-f0-9]{64}$/
const KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const unsafeKey = (key) => {
  if (typeof key !== 'string' || !KEY.test(key)) throw new Error(`unsafe case key: ${key}`)
  return key
}

export function caseEvidenceDir(snapshotRoot, key) {
  return join(snapshotRoot, 'evidence', 'cases', unsafeKey(key))
}

export function caseVersionPath(snapshotRoot, key, revision) {
  if (!HEX.test(revision)) throw new Error('invalid case revision')
  return join(caseEvidenceDir(snapshotRoot, key), 'versions', `${revision}.json`)
}

export function casePointerPath(snapshotRoot, key) {
  return join(caseEvidenceDir(snapshotRoot, key), 'current.json')
}

const formatPacket = (packet) => `${JSON.stringify(packet, null, 2)}\n`

function pointerOf(fields, lastAttempt = null) {
  return {
    schemaVersion: CASE_POINTER_SCHEMA,
    caseRevision: fields.caseRevision, artifactDigest: fields.artifactDigest,
    snapshotId: fields.snapshotId, lineageRevision: fields.lineageRevision,
    reviewRevision: fields.reviewRevision,
    ...(lastAttempt ? { lastAttempt } : {}),
  }
}

async function writeFailedAttempt(snapshotRoot, key, previous, lastAttempt) {
  if (previous == null) return
  await writeJsonAtomic(casePointerPath(snapshotRoot, key), pointerOf(previous, lastAttempt))
}

const corrupt = (reason) => ({ error: 'case_materialization_corrupt', reason })

async function writeImmutable(path, bytes, artifactDigest) {
  try {
    await writeFileAtomicExclusive(path, bytes)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readFile(path, 'utf8')
    if (digestOf(existing) !== artifactDigest) return { error: 'immutable-revision-conflict' }
  }
  return null
}

export async function publishCasePacket({ outputRoot, packet, expectedContext } = {}) {
  const prepared = validateCasePacket({
    ...packet,
    availability: 'captured',
    context: { ...packet.context, caseRevision: null },
  })
  const semantic = caseSemanticDigest(prepared)
  const stored = validateCasePacket({
    ...prepared, context: { ...prepared.context, caseRevision: semantic },
  })
  const bytes = formatPacket(stored)
  const artifactDigest = digestOf(bytes)
  return withRefreshLock(outputRoot, async () => {
    const pins = await readOriginSources({
      outputRoot, requestedContext: originContextForCase(expectedContext ?? stored.context),
    })
    const snapshotId = expectedContext?.snapshotId ?? stored.context.snapshotId
    const snapshotRoot = snapshotDir(outputRoot, snapshotId)
    const previous = await readJson(casePointerPath(snapshotRoot, stored.caseKey), null)
    if (pins.error) {
      await writeFailedAttempt(snapshotRoot, stored.caseKey, previous, { status: 'failed', reason: pins.error })
      return { error: pins.error, expected: pins.expected, actual: pins.actual, pointer: previous }
    }
    const path = caseVersionPath(snapshotRoot, stored.caseKey, semantic)
    const conflict = await writeImmutable(path, bytes, artifactDigest)
    if (conflict) {
      await writeFailedAttempt(snapshotRoot, stored.caseKey, previous, { status: 'failed', reason: conflict.error })
      return corrupt(conflict.error)
    }
    const written = await readFile(path, 'utf8')
    if (digestOf(written) !== artifactDigest || caseSemanticDigest(JSON.parse(written)) !== semantic) {
      await writeFailedAttempt(snapshotRoot, stored.caseKey, previous, { status: 'failed', reason: 'digest-mismatch' })
      return corrupt('digest-mismatch')
    }
    const pointer = pointerOf({
      caseRevision: semantic, artifactDigest, snapshotId: pins.context.snapshotId,
      lineageRevision: pins.context.lineageRevision, reviewRevision: pins.context.reviewRevision,
    })
    await writeJsonAtomic(casePointerPath(snapshotRoot, stored.caseKey), pointer)
    return { packet: stored, pointer, bytes }
  })
}

async function readVersionBytes(snapshotRoot, caseKey, revision) {
  try {
    return { bytes: await readFile(caseVersionPath(snapshotRoot, caseKey, revision), 'utf8') }
  } catch (error) {
    if (error.code === 'ENOENT') return { missing: true }
    return corrupt('version-unreadable')
  }
}

function parsedPacket(bytes) {
  try {
    return { packet: validateCasePacket(JSON.parse(bytes)) }
  } catch {
    return corrupt('invalid-packet')
  }
}

export async function readCasePacket({ outputRoot, snapshotId, caseKey, caseRevision = null } = {}) {
  if (!KEY.test(caseKey) || (caseRevision != null && !HEX.test(caseRevision))) return { error: 'invalid_query' }
  const snapshotRoot = snapshotDir(outputRoot, snapshotId)
  const pointer = await readJson(casePointerPath(snapshotRoot, caseKey), null)
  const requested = caseRevision ?? pointer?.caseRevision ?? null
  if (requested == null) return { missing: true, pointer }
  if (caseRevision == null && (pointer?.schemaVersion !== CASE_POINTER_SCHEMA || !HEX.test(pointer.caseRevision))) {
    return corrupt('invalid-pointer')
  }
  const loaded = await readVersionBytes(snapshotRoot, caseKey, requested)
  if (loaded.error) return loaded
  if (loaded.missing) {
    return caseRevision != null
      ? { error: 'case_revision_unavailable', expected: caseRevision, actual: pointer?.caseRevision ?? null }
      : corrupt('version-missing')
  }
  const parsed = parsedPacket(loaded.bytes)
  if (parsed.error) return parsed
  const semantic = caseSemanticDigest(parsed.packet)
  const artifact = digestOf(loaded.bytes)
  if (semantic !== requested || parsed.packet.context.caseRevision !== requested) return corrupt('semantic-mismatch')
  const current = caseRevision == null || pointer?.caseRevision === requested
  if (current && pointer != null && pointer.artifactDigest !== artifact) return corrupt('artifact-mismatch')
  return { packet: parsed.packet, pointer, bytes: loaded.bytes, artifactDigest: artifact }
}
