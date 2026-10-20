import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { checkpointPresentationSha256 } from './checkpointPresentation.mjs'
// I/O: collect fingerprint inputs from a named run dir. Plan bytes use hashPlanBytes
// (verifyPlanDigest's sha256 pattern). Absent optional files hash as empty.

import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { runsLayoutOf } from '../run-context/runInvalidation.mjs'
import { listInvalidationMarkerNames } from '../run-context/runInvalidationIo.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import {
  fingerprintPayload,
  fingerprintSha256,
  hashPlanBytes,
} from './planReuseFingerprint.mjs'

const AMENDMENT_DIRS = Object.freeze(['', 'review', 'context', 'strategy-test/review'])

function isV2Plan(planText) {
  const parsed = planText ? parseQaPlan(planText) : null
  return (parsed?.scenarios || []).some((scenario) => (scenario.iterates || []).length > 0)
}

function scopeExpressionFrom(scope, task) {
  if (typeof scope?.expression === 'string' && scope.expression.trim()) return scope.expression.trim()
  const filter = task?.flags?.scenario_filter
  if (typeof filter === 'string' && filter.trim()) return filter.trim()
  if (Array.isArray(scope?.selected_ids) && scope.selected_ids.length > 0) {
    return [...scope.selected_ids].map(String).sort().join(',')
  }
  return 'all'
}

async function hashIfPresent(path) {
  if (!existsSync(path)) return hashPlanBytes('')
  return hashPlanBytes(await readFile(path))
}

async function operatorAmendmentDigest(runDir) {
  const files = []
  for (const relDir of AMENDMENT_DIRS) {
    const dir = relDir ? join(runDir, relDir) : runDir
    if (!existsSync(dir)) continue
    for (const name of await readdir(dir)) {
      if (!name.startsWith('operator-amendment')) continue
      const abs = join(dir, name)
      const entry = await stat(abs)
      if (!entry.isFile()) continue
      files.push({
        path: relDir ? `${relDir}/${name}` : name,
        sha256: hashPlanBytes(await readFile(abs)),
      })
    }
  }
  if (files.length === 0) return hashPlanBytes('')
  files.sort((a, b) => a.path.localeCompare(b.path))
  return hashPlanBytes(canonicalLeanJson({ files }))
}

async function collectVersions(runDir, planText) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (manifest) {
    return {
      coverageContractVersion: manifest.coverage_contract_version ?? null,
      manifestSchemaVersion: manifest.manifest_schema_version ?? null,
    }
  }
  const sidecar = await readJson(join(runDir, 'context', 'qa_execution_contract.json'), null)
  if (sidecar) {
    return {
      coverageContractVersion: sidecar.browser_coverage_contract_version ?? 3,
      manifestSchemaVersion: sidecar.manifest_schema_version ?? null,
    }
  }
  if (isV2Plan(planText)) return { coverageContractVersion: 2, manifestSchemaVersion: 2 }
  return { coverageContractVersion: 1, manifestSchemaVersion: null }
}

async function collectEnvBuildIdentity(runDir) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (manifest && Object.hasOwn(manifest, 'env_build_identity')) return manifest.env_build_identity
  return readJson(join(runDir, 'context', 'environment.json'), null)
}

export async function collectPlanReuseContext(runDir, { selectedPresentation, requestedPresentationFormat } = {}) {
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  const planText = planBytes ? planBytes.toString('utf8') : ''
  const [run, task, scope, versions, envBuildIdentity] = await Promise.all([
    readJson(join(runDir, 'run.json'), null),
    readJson(join(runDir, 'task.json'), null),
    readJson(join(runDir, 'execution_scope.json'), null),
    collectVersions(runDir, planText),
    collectEnvBuildIdentity(runDir),
  ])
  const descriptor = await readJson(join(runDir, 'test_progress/manifest.json'), null)
  const progress = descriptor?.checkpoint_presentation ? await readProgressOrNull(runDir) : null
  const presentation = progress?.checkpointPresentation ?? selectedPresentation ?? null
  const payload = fingerprintPayload({
    checkpointPresentationFormat: requestedPresentationFormat ?? presentation?.format ?? 'legacy-id-v1', checkpointGeneratorContractVersion: presentation?.generator_contract_version,
    checkpointPresentationSha256: presentation ? checkpointPresentationSha256(presentation) : null,
    planSha256: hashPlanBytes(planBytes),
    scopeExpression: scopeExpressionFrom(scope, task),
    objectsSeedDigest: await hashIfPresent(join(runDir, 'objects_to_create.seed.json')),
    operatorAmendmentDigest: await operatorAmendmentDigest(runDir),
    envBuildIdentity,
    coverageContractVersion: versions.coverageContractVersion,
    manifestSchemaVersion: versions.manifestSchemaVersion,
  })
  return {
    payload, progress,
    fingerprint: fingerprintSha256(payload),
    run,
    task,
    extraMarkerNames: await listInvalidationMarkerNames(runDir),
    layout: runsLayoutOf(runDir),
  }
}
