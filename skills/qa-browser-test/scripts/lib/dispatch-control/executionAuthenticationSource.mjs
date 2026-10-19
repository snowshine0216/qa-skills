import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { readLaneRuntimeEnvironment } from '../environment/laneRuntimeEnvironment.mjs'
import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'

const sources = ['context/environment.json', 'coverage_execution_manifest.json', 'invariants.json']
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// Hash validated authority bytes, including absence. A disappearing policy or
// frozen contract must not bypass the receipt by selecting a different route.
export async function captureExecutionAuthenticationSource(runDir) {
  const hashes = await Promise.all(sources.map(async (path) => {
    const bytes = await readFile(join(runDir, path)).catch((error) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    return bytes === null ? null : sha256(bytes)
  }))
  const required = hasRequiredLibraryPolicy(await readLaneRuntimeEnvironment(runDir))
  const progress = await readProgressTextOrNull(runDir)
  return JSON.stringify({ hashes, required, progress: progress === null ? null : sha256(progress) })
}
