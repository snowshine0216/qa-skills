import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'

const STAGING_ROOT = join(tmpdir(), 'qpo-evaluator-staging')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const isSafeWorkspace = (path) => (
  typeof path === 'string'
  && dirname(path) === STAGING_ROOT
  && UUID.test(basename(path))
  && !relative(STAGING_ROOT, path).startsWith('..')
)

function assertSafeBindings(manifest) {
  const workspace = manifest?.staging_workspace_path
  if (!isSafeWorkspace(workspace) || dirname(manifest?.staging_output_path ?? '') !== workspace) {
    throw new Error('unsafe evaluator staging binding')
  }
}

export async function createEvaluationStaging() {
  const staging_workspace_path = join(STAGING_ROOT, randomUUID())
  await mkdir(staging_workspace_path, { recursive: true, mode: 0o700 })
  return {
    staging_workspace_path,
    staging_output_path: join(staging_workspace_path, 'result.json'),
  }
}

export async function ingestEvaluationOutput(runDir, manifest) {
  assertSafeBindings(manifest)
  const bytes = await readFile(manifest.staging_output_path)
  const finalPath = join(runDir, manifest.output_path)
  const temporaryPath = join(runDir, `.${basename(manifest.output_path)}.${randomUUID()}.tmp`)
  try {
    await writeFile(temporaryPath, bytes, { flag: 'wx' })
    await rename(temporaryPath, finalPath)
  } catch (error) {
    await rm(temporaryPath, { force: true })
    throw error
  }
  return { bytes, finalPath }
}

export async function cleanupEvaluationStaging(manifest) {
  assertSafeBindings(manifest)
  await rm(manifest.staging_workspace_path, { recursive: true, force: true })
}
