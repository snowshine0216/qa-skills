import { assertCheckpointReviewBindings } from '../progress-tracking/checkpointApproval.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { copyProgressPreparation } from '../progress-tracking/progressStore.mjs'
import { materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'
import { applyCopiedReviewSkip } from './planReuseReviewSkip.mjs'
// I/O: copy allowlisted frozen Stage 3/4 artifacts into dest runDir and record
// context/plan_reuse.json. Never copies scenarios/, events.jsonl, result.json,
// screenshots, or execution_scope.json.

import { existsSync } from 'node:fs'
import { cp, mkdir } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { collectPlanReuseContext } from './planReuseCollect.mjs'
import { decidePlanReuse, sourceIsInvalidated } from './planReuseFingerprint.mjs'

export const PLAN_REUSE_ALLOWLIST = Object.freeze([
  'coverage_execution_manifest.json',
  'test_progress/',
  'reviews/test-plan/',
])

export function resolveInside(runDir, relativePath) {
  if (typeof relativePath !== 'string' || relativePath === '') {
    throw new Error('plan reuse path must be a non-empty relative path')
  }
  if (isAbsolute(relativePath)) {
    throw new Error(`plan reuse path must not be absolute: ${relativePath}`)
  }
  const normalized = normalize(relativePath)
  if (normalized.split(sep).includes('..')) {
    throw new Error(`plan reuse path escapes the run dir: ${relativePath}`)
  }
  const root = resolve(runDir)
  const dest = resolve(root, normalized)
  const rel = relative(root, dest)
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`plan reuse path escapes the run dir: ${relativePath}`)
  }
  return dest
}

async function destFrozenManifestConflicts(destRunDir, sourceRunDir) {
  const dest = await readJson(join(destRunDir, 'coverage_execution_manifest.json'), null)
  const source = await readJson(join(sourceRunDir, 'coverage_execution_manifest.json'), null)
  if (!dest?.content_hash || !source?.content_hash) return false
  return dest.content_hash !== source.content_hash
}

async function copyAllowlisted(sourceRunDir, destRunDir) {
  const copied = []
  for (const rel of PLAN_REUSE_ALLOWLIST) {
    const sourcePath = join(sourceRunDir, rel)
    if (!existsSync(sourcePath)) continue
    const destPath = resolveInside(destRunDir, rel)
    await mkdir(dirname(destPath), { recursive: true })
    if (rel === 'test_progress/' && existsSync(join(sourcePath, 'manifest.json'))) await copyProgressPreparation(sourceRunDir, destRunDir)
    else await cp(sourcePath, destPath, { recursive: true })
    copied.push(rel)
  }
  return copied
}

export async function applyPlanReuseCopy({ destRunDir, sourceRunDir, decision, fingerprint }) {
  if (decision?.reuse && existsSync(join(sourceRunDir, 'test_progress/manifest.json'))) {
    const source = await readProgressOrNull(sourceRunDir)
    await assertCheckpointReviewBindings(sourceRunDir, source)
  }
  const copied = decision?.reuse === true ? await copyAllowlisted(sourceRunDir, destRunDir) : []
  if (decision?.reuse && existsSync(join(destRunDir, 'test_progress/manifest.json'))) {
    await materializeProgressSnapshot(destRunDir)
    await applyCopiedReviewSkip(destRunDir, { force: true })
  }
  const sidecar = {
    source_run_dir: sourceRunDir,
    fingerprint: fingerprint ?? null,
    copied,
    skipped_reason: decision?.reuse === true ? null : (decision?.skipped_reason ?? 'fingerprint_mismatch'),
  }
  await mkdir(join(destRunDir, 'context'), { recursive: true })
  await writeJson(join(destRunDir, 'context', 'plan_reuse.json'), sidecar)
  return { decision, copied, fingerprint: sidecar.fingerprint, sidecar }
}

export async function runPlanReuseAttempt({ destRunDir, sourceRunDir, flagPresent, requestedPresentationFormat }) {
  const source = await collectPlanReuseContext(sourceRunDir)
  const dest = await collectPlanReuseContext(destRunDir, { selectedPresentation: source.progress?.checkpointPresentation, requestedPresentationFormat })
  let decision = decidePlanReuse({
    flagPresent: Boolean(flagPresent),
    sourceInvalidated: sourceIsInvalidated(source),
    sourceFingerprint: source.fingerprint,
    destFingerprint: dest.fingerprint,
  })
  if (decision.reuse && await destFrozenManifestConflicts(destRunDir, sourceRunDir)) {
    decision = { reuse: false, skipped_reason: 'fingerprint_mismatch' }
  }
  return applyPlanReuseCopy({
    destRunDir,
    sourceRunDir,
    decision,
    fingerprint: dest.fingerprint,
  })
}
