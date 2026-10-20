import { cp, lstat, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { extractUnitBlocks } from './progressFragment.mjs'
import { updateUnitStatus, tickUnitSetupSteps, updateCheckBoxById } from './progressMdWriter.mjs'
const canonicalProgressDirectory = (runDir) => join(runDir, 'test_progress')
async function statOrNull(path) {
  return lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
}
export async function writeCanonicalStaging(runDir, manifest, headerText, partition, context) {
  const stagingDir = join(runDir, '.staging', `test_progress-init-${process.pid}-${randomUUID()}`)
  await mkdir(join(stagingDir, 'shards'), { recursive: true })
  await Promise.all([
    writeFile(join(stagingDir, 'manifest.json'), canonicalLeanJson(manifest), 'utf8'),
    writeFile(join(stagingDir, 'header.md'), headerText, 'utf8'),
    ...(context.checkpointPresentation ? [writeFile(join(stagingDir, 'checkpoints.json'), canonicalLeanJson(context.checkpointPresentation), 'utf8')] : []),
    ...partition.shards.map((s) => writeFile(join(stagingDir, 'shards', `${s.id}.md`), s.text, 'utf8')),
  ])
  return stagingDir
}

export async function copyCheckpointPreparation(sourceRunDir, destRunDir, { validateCanonicalProgress, validateProgressReplacement, resolveValidationContext }) {
  const source = await validateCanonicalProgress(sourceRunDir)
  const context = await resolveValidationContext(destRunDir, { checkpointPresentation: source.checkpointPresentation })
  if (await statOrNull(join(destRunDir, 'scenarios')) || await statOrNull(canonicalProgressDirectory(destRunDir))) {
    throw checkpointError('CHECKPOINT_GENERATION_STALE')
  }
  const staging = join(destRunDir, '.staging', `progress-reuse-${randomUUID()}`)
  await cp(canonicalProgressDirectory(sourceRunDir), staging, { recursive: true })
  for (const shard of source.shards) {
    const text = extractUnitBlocks(shard.text).map((block) => {
      const pending = tickUnitSetupSteps(updateUnitStatus(block.text, 'pending'), { status: 'pending', stepsPass: 0 })
      return context.coverageManifest.checks.filter((c) => c.unit_id === block.id).reduce((value, c) =>
        updateCheckBoxById(value, c.check_id, 'pending', { ...context, unitId: block.id }), pending)
    }).join('\n')
    await writeFile(join(staging, 'shards', shard.file), text)
  }
  await validateProgressReplacement(staging, context)
  await rename(staging, canonicalProgressDirectory(destRunDir))
  return validateCanonicalProgress(destRunDir)
}
