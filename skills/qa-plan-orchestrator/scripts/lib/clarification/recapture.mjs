import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'

export function recaptureSnapshotDir(runDir) {
  return join(runDir, '.clarification-recapture-snapshot')
}

export async function snapshotRecaptureInputs(runDir) {
  const dest = recaptureSnapshotDir(runDir)
  if (existsSync(dest)) await rm(dest, { recursive: true, force: true })
  await mkdir(dest, { recursive: true })
  const contextDir = join(runDir, 'context')
  if (existsSync(contextDir)) {
    await cp(contextDir, join(dest, 'context'), { recursive: true })
  }
  const spine = join(runDir, 'coverage_spine.json')
  if (existsSync(spine)) await copyFile(spine, join(dest, 'coverage_spine.json'))
  return dest
}

export async function restoreRecaptureInputs(runDir) {
  const dest = recaptureSnapshotDir(runDir)
  const snapContext = join(dest, 'context')
  const liveContext = join(runDir, 'context')
  if (existsSync(snapContext)) {
    if (existsSync(liveContext)) await rm(liveContext, { recursive: true, force: true })
    await cp(snapContext, liveContext, { recursive: true })
  }
  const snapSpine = join(dest, 'coverage_spine.json')
  if (existsSync(snapSpine)) {
    await copyFile(snapSpine, join(runDir, 'coverage_spine.json'))
  }
}

export async function runWithRecapture({ runDir, recapture, shouldRecapture }) {
  if (!shouldRecapture) return
  if (typeof recapture !== 'function') {
    throw new Error('clarification recapture is required when a round is outstanding')
  }
  await snapshotRecaptureInputs(runDir)
  try {
    await recapture()
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    await restoreRecaptureInputs(runDir)
    throw error
  }
}
