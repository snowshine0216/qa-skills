import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildInvocationRecord } from '../../../../../lib/run-trace/events.mjs'
import { ensureRunDirs, loadState, saveState, withFrozenEvidenceProvenance } from '../workflowState/runStateIO.mjs'
import { readFrozenManifestSnapshot } from './manifestIO.mjs'
import { materializeFrozenEvidence } from './materialize.mjs'
import {
  buildFrozenRuntimeProjection, frozenRuntimeDigest, frozenRuntimePath, readFrozenRuntime,
} from './runtime.mjs'

const frozenGap = (family) => new Error(`FROZEN_EVIDENCE_GAP: ${family} has no frozen selection`)

// Provider inventory is projected exclusively from the already-bound runtime.
// Downstream callers must never reopen the operator manifest: its materialized
// target paths are the only generator-visible evidence surface.
export function resolveFrozenProviderInventory({ runDir, runtime, family } = {}) {
  if (!runtime) return null
  const selection = runtime.families?.[family]
  const files = selection?.status === 'frozen' && Array.isArray(selection.files)
    ? selection.files
    : []
  return Object.freeze({
    family,
    status: selection?.status || 'missing',
    targetPaths: files.map((file) => join(runDir, file.target_path)),
    runtime,
  })
}

export function requireFrozenFamily({ runDir, runtime, family } = {}) {
  const inventory = resolveFrozenProviderInventory({ runDir, runtime, family })
  if (!inventory || inventory.status !== 'frozen' || inventory.targetPaths.length === 0) throw frozenGap(family)
  return inventory
}

function assertBinding({ featureId, manifest, asOf, requireAsOf = false }) {
  if (manifest.feature_id !== featureId) {
    throw new Error(`frozen manifest feature_id ${manifest.feature_id} does not match ISSUE_KEY ${featureId}`)
  }
  if ((requireAsOf && !asOf) || (asOf && manifest.as_of !== asOf)) {
    throw new Error(`--as-of must equal manifest as_of (${manifest.as_of})`)
  }
}

async function provenance({ manifestPath, manifest, manifestDigest, runtimeDigest }) {
  const receiptDigest = typeof manifest.materialization_receipt === 'string' ? createHash('sha256').update(await readFile(manifest.materialization_receipt)).digest('hex') : null
  return Object.freeze({
    manifest_path: manifestPath,
    manifest_digest: manifestDigest,
    runtime_digest: runtimeDigest,
    lane: manifest.lane,
    trial: manifest.trial,
    ...(typeof manifest.approved_manifest_digest === 'string' ? { approved_manifest_digest: manifest.approved_manifest_digest } : {}),
    ...(typeof manifest.approved_manifest_path === 'string' ? { approved_manifest_path: manifest.approved_manifest_path } : {}),
    ...(typeof manifest.approved_manifest_digest === 'string' ? { derived_manifest_path: manifestPath, derived_manifest_digest: manifestDigest } : {}),
    ...(typeof manifest.materialization_receipt === 'string' ? { materialization_receipt_path: manifest.materialization_receipt } : {}),
    ...(receiptDigest ? { materialization_receipt_digest: receiptDigest } : {}),
  })
}

async function assertFreshBindingTarget(runDir) {
  const occupied = await Promise.all([
    fileExists(join(runDir, 'task.json')),
    fileExists(join(runDir, 'run.json')),
    fileExists(frozenRuntimePath(runDir)),
  ])
  if (occupied.some(Boolean)) throw new Error('frozen evidence binding requires a fresh run; existing runs must use --resume')
}

async function recordBindingTrace(runDir, frozenEvidence) {
  await appendTrace(runDir, buildInvocationRecord({
    stage: 'phase0', attempt: 1, timestamp: nowIso(),
    entry: 'frozenEvidence/phaseAdapters.mjs',
    params: { frozen_evidence: { ...frozenEvidence } },
  }))
}

function assertPersistedProvenance({ state, frozenEvidence }) {
  const expected = JSON.stringify(frozenEvidence)
  if (JSON.stringify(state.task.frozen_evidence) !== expected || JSON.stringify(state.run.frozen_evidence) !== expected) {
    throw new Error('frozen task/run provenance changed')
  }
}

function assertPersistedManifestPath({ state, runtime }) {
  const paths = [state.task.frozen_evidence?.manifest_path, state.run.frozen_evidence?.manifest_path]
  if (paths.some((path) => path !== runtime.manifestPath)) throw new Error('frozen manifest path changed')
}

export async function bindFrozenEvidence({ featureId, runDir, manifestPath, asOf } = {}) {
  await assertFreshBindingTarget(runDir)
  const snapshot = await readFrozenManifestSnapshot(manifestPath)
  assertBinding({ featureId, manifest: snapshot.manifest, asOf, requireAsOf: true })
  await ensureRunDirs(runDir)
  const materialized = await materializeFrozenEvidence({ snapshot, runDir })
  const frozenEvidence = await provenance({
    manifestPath: snapshot.manifestPath, manifest: snapshot.manifest,
    manifestDigest: materialized.manifestDigest, runtimeDigest: materialized.runtimeDigest,
  })
  const state = await loadState(featureId, runDir)
  const projected = withFrozenEvidenceProvenance({ task: state.task, run: state.run, binding: frozenEvidence })
  await saveState({ ...state, ...projected })
  await recordBindingTrace(runDir, frozenEvidence)
  return { ...materialized, frozenEvidence }
}

export async function resumeFrozenEvidence({ featureId, runDir, expectedManifestPath = '', asOf = '' } = {}) {
  const runtime = await readFrozenRuntime({ runDir })
  if (runtime === null) {
    if (expectedManifestPath) {
      throw new Error('ordinary partial run cannot be converted to frozen evidence during resume')
    }
    return { resumedFrozenEvidence: false }
  }
  const state = await loadState(featureId, runDir)
  assertPersistedManifestPath({ state, runtime })
  if (expectedManifestPath && expectedManifestPath !== runtime.manifestPath) {
    throw new Error('resume manifest path does not match the persisted frozen binding')
  }
  const snapshot = await readFrozenManifestSnapshot(runtime.manifestPath)
  assertBinding({ featureId, manifest: snapshot.manifest, asOf })
  const runtimeDigest = frozenRuntimeDigest(buildFrozenRuntimeProjection(snapshot.manifest, snapshot))
  const frozenEvidence = await provenance({
    manifestPath: snapshot.manifestPath, manifest: snapshot.manifest,
    manifestDigest: snapshot.manifestDigest, runtimeDigest,
  })
  assertPersistedProvenance({ state, frozenEvidence })
  const materialized = await materializeFrozenEvidence({ snapshot, runDir })
  await recordBindingTrace(runDir, frozenEvidence)
  return { ...materialized, frozenEvidence, resumedFrozenEvidence: true }
}

async function main(args) {
  const [command, featureId, runDir, manifestPath, asOf] = args
  if (command === '--bind' && featureId && runDir && manifestPath && asOf && args.length === 5) {
    await bindFrozenEvidence({ featureId, runDir, manifestPath, asOf })
    return
  }
  if (command === '--resume-bind' && featureId && runDir && args.length === 5) {
    await resumeFrozenEvidence({ featureId, runDir, expectedManifestPath: manifestPath || '', asOf: asOf || '' })
    return
  }
  throw new Error('Usage: phaseAdapters.mjs --bind <ISSUE_KEY> <RUN_DIR> <MANIFEST_PATH> <AS_OF> | --resume-bind <ISSUE_KEY> <RUN_DIR> [EXPECTED_MANIFEST_PATH] [AS_OF]')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`FROZEN_EVIDENCE_BINDING_FAILED: ${error.message}`)
    process.exitCode = 1
  })
}
