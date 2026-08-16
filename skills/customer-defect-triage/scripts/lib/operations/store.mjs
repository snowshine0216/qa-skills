import { dirname } from 'node:path'
import { guardedPath, readText, withFsDeps, writeAtomicJson } from '../journal/io.mjs'
import { deepFreeze } from '../observation/schema.mjs'
import { phasePath, runReportPath, spawnManifestPath, statePath } from './paths.mjs'

const readJson = async (path, deps) => {
  const text = await readText(guardedPath(dirname(path), path), deps)
  return text ? JSON.parse(text) : null
}

export const loadState = async (outputDir, runId, deps) =>
  readJson(statePath(outputDir, runId), withFsDeps(deps))

export const persistState = async (state, deps) => {
  const io = withFsDeps(deps)
  const dir = dirname(statePath(state.outputDir, state.runId))
  await io.mkdir(dir, { recursive: true })
  const frozen = deepFreeze(state)
  await writeAtomicJson(statePath(state.outputDir, state.runId), frozen, io)
  await writeAtomicJson(phasePath(state.outputDir, state.runId), frozen.phases, io)
  return frozen
}

export const writeSpawn = async (state, manifest, deps) => {
  const io = withFsDeps(deps)
  const path = spawnManifestPath(state.outputDir, state.runId)
  await io.mkdir(dirname(path), { recursive: true })
  await writeAtomicJson(path, manifest, io)
  return path
}

export const writeReport = async (state, report, deps) => {
  const io = withFsDeps(deps)
  const path = runReportPath(state.outputDir, state.runId)
  await io.mkdir(dirname(path), { recursive: true })
  await writeAtomicJson(path, report, io)
  return path
}

export const emptyLedger = () => ({ reservations: [], decisions: [], attempts: [] })

export const createState = (input, phases, lease) => ({
  outputDir: input.outputDir,
  runId: input.runId,
  ownerId: input.ownerId ?? 'run-once',
  pid: input.pid,
  versionBundleId: input.versionBundle?.versionBundleId ?? null,
  lease,
  phases,
  ledger: input.ledger ?? emptyLedger(),
  sourceCursor: input.sourceCursor ?? { watermark: null },
  deliveryCursor: input.deliveryCursor ?? { watermark: null },
  status: 'running',
  manifestPath: null,
  runReportPath: null,
  completeness: null,
  notified: false,
  highWaterMarks: null,
  notificationPlan: null,
  projectionLeaseHeldByLiveOwner: false,
})
