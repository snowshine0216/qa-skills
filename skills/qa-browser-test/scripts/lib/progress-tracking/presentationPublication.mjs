import { randomUUID } from 'node:crypto'
import { resetStage } from '../run-context/workflowState.mjs'
import { cp, lstat, mkdir, readdir, readFile, rename, unlink } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { validateProgressReplacement } from './progressStore.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
const marker = (runDir) => join(runDir, 'checkpoint_generation_recovery.json')

async function treeBytes(directory, prefix = '') {
  const entries = await readdir(join(directory, prefix), { withFileTypes: true })
  const groups = await Promise.all(entries.sort((a, b) => a.name.localeCompare(b.name)).map(async (e) => {
    const path = prefix ? `${prefix}/${e.name}` : e.name
    if (e.isDirectory()) return treeBytes(directory, path)
    if (!e.isFile() || e.isSymbolicLink()) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
    return [[path, sha256Bytes(await readFile(join(directory, path)))]]
  }))
  return groups.flat()
}
export async function checkpointGenerationFingerprint(directory) {
  const stat = await lstat(directory)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  return sha256Bytes(canonicalLeanJson(await treeBytes(directory)))
}
async function optionalFingerprint(path) {
  try { return await checkpointGenerationFingerprint(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
function inside(runDir, path) {
  const rel = relative(resolve(runDir), resolve(path))
  if (!rel || rel.startsWith('..') || rel.startsWith('/')) throw checkpointError('CHECKPOINT_GENERATION_STALE')
}
async function ownerFence(runDir) {
  const task = await readJson(join(runDir, 'task.json'), {})
  if (Object.values(task.stages || {}).some((s) => s.status === 'in_progress')) throw checkpointError('CHECKPOINT_MIGRATION_BUSY')
  const events = await readEvents(runDir, { strict: true })
  const active = new Set()
  for (const e of events) {
    const id = e.id ?? e.scenario_id ?? e.object_name
    if (['scenario_start', 'object_start'].includes(e.kind)) active.add(`${id}:${e.attempt}`)
    if (['scenario_end', 'object_end'].includes(e.kind)) active.delete(`${id}:${e.attempt}`)
  }
  const requests = await readJson(join(runDir, 'dispatch/stage_pool_requests.json'), [])
  const unresolved = requests.some((request) => !events.some((e) =>
    e.kind === (request.unit_kind === 'scenario' ? 'scenario_end' : 'object_end')
      && (e.id ?? e.scenario_id ?? e.object_name) === request.unit_id && e.attempt === request.generation))
  const authentication = await lstat(join(runDir, 'lane_auth_inflight.json')).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (active.size || unresolved || authentication) throw checkpointError('CHECKPOINT_MIGRATION_BUSY')
}
function replacementsOf(replacements = {}) {
  for (const path of Object.keys(replacements)) {
    if (!/^(?:task\.json|(?:reviews\/test-plan\/)[a-zA-Z0-9_./-]+|(?:spawn_manifest_user_approval|user_approval_result|review_result)\.(?:json|md))$/.test(path)
      || path.split('/').includes('..')) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  }
  return Object.fromEntries(Object.entries(replacements).map(([path, bytes]) => [path, Buffer.isBuffer(bytes) ? bytes.toString('utf8') : bytes]))
}
async function snapshotGeneration(runDir, progress) {
  if (progress.checkpointPresentation) await materializeDerivedSnapshot({ runDir, stem: 'checkpoints', extension: 'json', bytes: canonicalLeanJson(progress.checkpointPresentation) })
  return materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes: progress.assembledText })
}
const fault = (requested, point) => { if (requested === point) throw checkpointError('CHECKPOINT_FAULT', { point }) }
async function writeIntent(runDir, intent) {
  await writeFileAtomic(marker(runDir), canonicalLeanJson({ intent, sha256: sha256Bytes(canonicalLeanJson(intent)) }))
}
async function publishPointers(runDir, intent, faultPoint) {
  for (const [path, bytes] of Object.entries(intent.replacements)) {
    await assertSafePath(runDir, join(runDir, path))
    await writeFileAtomic(join(runDir, path), bytes)
    fault(faultPoint, `pointer:${path}`)
  }
}
async function assertSource(runDir, context) {
  if (!context.checkpointPresentation) return
  const source = await readFile(join(runDir, 'context/qa_plan_input.md')).catch((error) => { if (error.code === 'ENOENT' && context.sourcePlanBytes !== undefined) return context.sourcePlanBytes; throw error })
  if (sha256Bytes(source) !== context.checkpointPresentation.source_plan_sha256) throw checkpointError('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')
}
export async function publishCheckpointGeneration(runDir, input, { faultPoint } = {}) {
  return withCommitLock(runDir, async () => {
    if (await readJson(marker(runDir), null)) throw checkpointError('CHECKPOINT_RECOVERY_REQUIRED')
    await ownerFence(runDir)
    await input.revalidate?.()
    await assertSafePath(runDir, input.archiveDirectory)
    const live = join(runDir, 'test_progress')
    if (await checkpointGenerationFingerprint(live) !== input.expectedCurrentGeneration) throw checkpointError('CHECKPOINT_GENERATION_STALE')
    const progress = await validateProgressReplacement(input.stagedDirectory, input.validationContext)
    await assertSource(runDir, input.validationContext)
    const publicationId = randomUUID()
    const candidateGeneration = await checkpointGenerationFingerprint(input.stagedDirectory)
    const replacements = await invalidatedPointers(runDir, replacementsOf(input.replacements), candidateGeneration !== input.expectedCurrentGeneration, publicationId)
    const archive = input.archiveDirectory
    const staged = join(archive, '.candidate')
    await mkdir(archive, { recursive: true })
    await cp(input.stagedDirectory, staged, { recursive: true, force: false, errorOnExist: true })
    if (await checkpointGenerationFingerprint(staged) !== candidateGeneration) throw checkpointError('CHECKPOINT_GENERATION_STALE')
    await validateProgressReplacement(staged, input.validationContext)
    const intent = { schema: 'qa-browser-checkpoint-generation/v1', publication_id: publicationId, archive, staged, old: input.expectedCurrentGeneration,
      next: await checkpointGenerationFingerprint(staged), replacements,
      ...(input.recoveryFences ? { recovery_fences: input.recoveryFences, recovery_external: input.recoveryExternal } : {}) }
    for (const path of Object.keys(replacements)) {
      const bytes = await readFile(join(runDir, path)).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
      await assertSafePath(runDir, join(archive, 'pointers', path))
      if (bytes) await writeFileAtomic(join(archive, 'pointers', path), bytes)
    }
    await ownerFence(runDir)
    await input.revalidate?.()
    await assertSource(runDir, input.validationContext)
    if (await checkpointGenerationFingerprint(live) !== intent.old) throw checkpointError('CHECKPOINT_GENERATION_STALE')
    await writeIntent(runDir, intent)
    fault(faultPoint, 'intent')
    await rename(live, join(archive, 'test_progress'))
    fault(faultPoint, 'archived')
    await rename(staged, live)
    fault(faultPoint, 'swapped')
    const snapshot = await snapshotGeneration(runDir, progress)
    fault(faultPoint, 'snapshots')
    await publishPointers(runDir, intent, faultPoint)
    fault(faultPoint, 'pointers')
    await unlink(marker(runDir))
    return { snapshot, generation: intent.next, archiveDirectory: archive }
  })
}
export async function recoverCheckpointGeneration(runDir, { validationContext, revalidate } = {}) {
  return withCommitLock(runDir, async () => {
    const record = await readJson(marker(runDir), null)
    if (!record) return { recovered: false }
    const { intent } = record
    if (record.sha256 !== sha256Bytes(canonicalLeanJson(intent)) || intent.schema !== 'qa-browser-checkpoint-generation/v1') throw checkpointError('CHECKPOINT_RECOVERY_REQUIRED')
    await assertSafePath(runDir, intent.archive)
    await ownerFence(runDir)
    await assertRecoveryFences(runDir, intent.recovery_fences)
    await revalidate?.(intent)
    replacementsOf(intent.replacements)
    const live = join(runDir, 'test_progress')
    const fingerprint = await optionalFingerprint(live)
    if (fingerprint === intent.next) {
      const progress = await validateProgressReplacement(live, validationContext)
      await assertSource(runDir, validationContext)
      await snapshotGeneration(runDir, progress)
      await publishPointers(runDir, intent)
    } else if (fingerprint === null) {
      if (await checkpointGenerationFingerprint(join(intent.archive, 'test_progress')) !== intent.old) throw checkpointError('CHECKPOINT_RECOVERY_REQUIRED')
      await cp(join(intent.archive, 'test_progress'), live, { recursive: true, force: false, errorOnExist: true })
    } else if (fingerprint !== intent.old) throw checkpointError('CHECKPOINT_RECOVERY_REQUIRED')
    await unlink(marker(runDir))
    return { recovered: true, generation: await checkpointGenerationFingerprint(live) }
  })
}

async function assertRecoveryFences(runDir, fences = {}) {
  for (const [path, expected] of Object.entries(fences)) {
    if (path.split('/').includes('..') || path.startsWith('/')) throw checkpointError('CHECKPOINT_RECOVERY_REQUIRED')
    const target = join(runDir, path)
    await assertSafePath(runDir, target)
    const stat = await lstat(target).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    const actual = !stat ? null : stat.isDirectory() ? sha256Bytes(canonicalLeanJson((await readdir(target)).sort())) : sha256Bytes(await readFile(target))
    if (actual !== expected) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  }
}

async function invalidatedPointers(runDir, replacements, changed, publicationId) {
  if (!changed) return replacements
  const task = replacements['task.json'] !== undefined ? JSON.parse(replacements['task.json']) : await readJson(join(runDir, 'task.json'), null)
  if (!task?.stages) return replacements
  const reset = ['review', 'user_plan_approval', 'execution', 'knowledge_save', 'final_report'].reduce((next, stage) => resetStage(next, stage), task)
  const { user_plan_approved_snapshot_sha256: oldSnapshot, user_plan_approved_checkpoint_presentation_sha256: oldPresentation, ...pending } = reset
  return { ...replacements, 'task.json': canonicalLeanJson({ ...pending, status: 'in_progress', checkpoint_publication_id: publicationId }) }
}

async function assertSafePath(runDir, path) {
  inside(runDir, path)
  let current = resolve(runDir)
  for (const part of ['', ...relative(current, resolve(path)).split(sep)]) {
    current = part ? join(current, part) : current
    const info = await lstat(current).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    if (!info) return
    if (info.isSymbolicLink()) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  }
}
