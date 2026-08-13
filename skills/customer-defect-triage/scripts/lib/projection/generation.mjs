import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fsyncFile, guardedPath, readText } from '../journal/io.mjs'

const exists = async (path, deps) => {
  try {
    await deps.lstat(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

export const writeGeneration = async ({ outputDir, generationId, payload, io }) => {
  const generations = guardedPath(outputDir, join(outputDir, 'generations'))
  const finalDir = guardedPath(outputDir, join(generations, generationId))
  if (await exists(finalDir, io)) return finalDir
  const tempDir = guardedPath(outputDir, join(generations, `.${generationId}.${io.nonce?.() ?? randomUUID()}.tmp`))
  await io.mkdir(tempDir, { recursive: true })
  const tempFile = guardedPath(outputDir, join(tempDir, 'projection.json'))
  await io.writeFile(tempFile, `${JSON.stringify(payload)}\n`, 'utf8')
  await fsyncFile(tempFile, io)
  await io.rename(tempDir, finalDir)
  return finalDir
}

export const swapManifest = async ({
  outputDir, generationId, sourcePolicyVersion, versionBundleId, segmentHighWaterMarks, io,
}) => {
  const manifest = {
    schemaVersion: 'customer-defect-triage/projection-manifest/v1',
    generationId,
    generation: `generations/${generationId}`,
    segmentHighWaterMarks,
    sourcePolicyVersion,
    versionBundleId,
  }
  const path = guardedPath(outputDir, join(outputDir, 'manifest.json'))
  const temporary = guardedPath(outputDir, join(outputDir, `.manifest.${io.nonce?.() ?? randomUUID()}.tmp`))
  await io.writeFile(temporary, `${JSON.stringify(manifest)}\n`, 'utf8')
  await fsyncFile(temporary, io)
  await io.rename(temporary, path)
  return manifest
}

export const readManifestText = async (outputDir, deps) => (
  readText(guardedPath(outputDir, join(outputDir, 'manifest.json')), deps)
)
