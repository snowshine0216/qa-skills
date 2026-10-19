import { mkdir, readFile, unlink, cp } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../../lib/canonical-json.mjs'
import { writeFileAtomic } from '../../../../../../lib/json-io.mjs'
import { withCommitLock } from '../../unit-commit/commitLock.mjs'
import { updateObjectsManifestLocked } from '../../object-provisioning/objectsRepository.mjs'
import { replaceCanonicalProgressLocked } from '../progressStore.mjs'
import { materializeProgressSnapshot } from '../progressRepository.mjs'
import { captureInputs, assertPreparationRun, optionalBytes } from './inputs.mjs'
import { digest, jsonBytes, reject } from './diagnostics.mjs'

async function recheckInputs(runDir, candidate) {
  await assertPreparationRun(runDir)
  const current = await captureInputs(runDir)
  if (canonicalLeanJson(current) !== canonicalLeanJson(candidate.captured)) reject('SYNC_INPUT_STALE')
  for (const entry of candidate.adoption?.boundInputs ?? []) {
    if (digest(await readFile(entry.path)) !== entry.sha256) reject('SYNC_ADOPTION_INPUT_STALE')
  }
}

async function archiveFiles(runDir, archive, paths) {
  for (const path of [...new Set(paths)]) {
    const bytes = await optionalBytes(join(runDir, path))
    if (!bytes) continue
    await writeFileAtomic(join(archive, path), bytes)
  }
}

async function publishReplacements(runDir, candidate, hooks) {
  for (const [path, bytes] of Object.entries(candidate.replacements)) {
    await writeFileAtomic(join(runDir, path), bytes)
    await hooks.afterReplacement?.(path)
  }
  if (candidate.contract.objectsChanged) await updateObjectsManifestLocked(runDir, () => candidate.contract.objects)
  for (const path of candidate.archive) {
    if (Object.hasOwn(candidate.replacements, path)) continue
    await unlink(join(runDir, path)).catch((error) => { if (error.code !== 'ENOENT') throw error })
  }
}

async function publishLocked(runDir, candidate, hooks) {
  await recheckInputs(runDir, candidate)
  const operationId = `${Date.now()}-${randomUUID()}`
  const archive = join(runDir, 'archive/sync-plan', operationId)
  const markerPath = join(runDir, 'sync_plan_recovery.json')
  const journal = { schema_version: 1, operation_id: operationId, status: 'publishing',
    manifest_hash: candidate.contract.manifest.content_hash, snapshot_sha256: candidate.snapshot.sha256,
    input_hashes: candidate.captured, replacements: Object.keys(candidate.replacements), archive_paths: candidate.archive,
    progress_replaced: candidate.progressChanged, objects_replaced: candidate.contract.objectsChanged }
  await mkdir(archive, { recursive: true })
  await archiveFiles(runDir, archive, [...Object.keys(candidate.replacements), ...candidate.archive])
  if (candidate.contract.objectsChanged) await cp(join(runDir, 'objects_to_create'), join(archive, 'objects_to_create'), { recursive: true })
  await writeFileAtomic(join(archive, 'journal.json'), jsonBytes(journal))
  await writeFileAtomic(markerPath, jsonBytes(journal))
  const validationContext = { ...candidate.context, syncOperationId: operationId }
  if (candidate.progressChanged) await replaceCanonicalProgressLocked(runDir, {
    stagedDirectory: candidate.stagedDirectory, archiveDirectory: archive, validationContext,
  })
  await publishReplacements(runDir, candidate, hooks)
  const snapshot = await materializeProgressSnapshot(runDir, validationContext)
  if (snapshot.sha256 !== candidate.snapshot.sha256) reject('SYNC_PUBLICATION_DRIFT')
  await writeFileAtomic(join(archive, 'journal.json'), jsonBytes({ ...journal, status: 'committed' }))
  await unlink(markerPath)
  return { archive_path: archive, snapshot_path: snapshot.path }
}

export async function publishCandidate(runDir, candidate, hooks = {}) {
  await hooks.beforeCommit?.()
  return withCommitLock(runDir, () => publishLocked(runDir, candidate, hooks))
}
