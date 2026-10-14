import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { readFile, readdir, unlink } from 'node:fs/promises'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJsonOrFailure, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import {
  scenarioContainerDir, unitResultPath, listUnitDirNames, attemptResultPath,
} from '../unit-commit/unitContainer.mjs'
import { inspectDefectCandidates } from './defectCandidateContract.mjs'
import { triageScenarioCandidates, candidateToDefect } from './candidateTriage.mjs'
import { writeDefects } from './productDefectStore.mjs'
import { attemptIdFromPath, decorateCandidates } from './candidateTriageDecorate.mjs'
import { correlationsFromResult, partitionByFallbackSuppression } from './fallbackSuppression.mjs'
import { groupSurvivingCandidates } from './candidateFingerprintGroups.mjs'
import { runBehavioralTriage } from '../exploration/behavioralTriage.mjs'

export const PRODUCT_DEFECTS_FILENAME = 'product_defects.jsonl'
export const CANDIDATE_TRIAGE_FILENAME = 'defect_candidates_triage.json'

// Scratch-only generations have no durable attempt result and remain absent.
async function attemptGenerations(runDir, scenarioId) {
  try {
    const entries = await readdir(join(scenarioContainerDir(runDir, scenarioId), 'attempts'), { withFileTypes: true })
    return entries
      .filter((e) => e.isDirectory() && /^\d+$/.test(e.name))
      .map((e) => Number(e.name))
      .filter((generation) => existsSync(attemptResultPath(runDir, 'scenario', scenarioId, generation)))
      .sort((a, b) => a - b)
  } catch {
    return []
  }
}

async function resultPathsForUnit(runDir, scenarioId) {
  const generations = await attemptGenerations(runDir, scenarioId)
  return generations.length > 0
    ? generations.map((gen) => attemptResultPath(runDir, 'scenario', scenarioId, gen))
    : [unitResultPath(scenarioContainerDir(runDir, scenarioId))]
}

const decorateFailure = (failure, scenarioId, resultPath) => ({
  scenario_id: scenarioId,
  result_path: resultPath,
  ...failure,
})

function emptyInspect(resultPath, extra = {}) {
  return {
    readable: false, rawCount: 0, signals: [], failures: [],
    resultPath, attemptId: attemptIdFromPath(resultPath), correlations: [],
    ...extra,
  }
}

async function inspectResult(resultPath, scenarioId) {
  const attemptId = attemptIdFromPath(resultPath)
  const { value, failure } = await readJsonOrFailure(resultPath, null)
  if (failure) {
    return emptyInspect(resultPath, {
      attemptId,
      failures: [decorateFailure({ code: 'RESULT_UNREADABLE', candidate_index: null, detail: failure }, scenarioId, resultPath)],
    })
  }
  if (value === null) return emptyInspect(resultPath, { attemptId })
  const inspected = inspectDefectCandidates(value)
  return {
    readable: true,
    rawCount: inspected.rawCount,
    signals: inspected.signals,
    failures: inspected.failures.map((item) => decorateFailure(item, scenarioId, resultPath)),
    resultPath,
    attemptId,
    correlations: correlationsFromResult(value, { unitId: scenarioId, attemptId }),
  }
}

// Attempt results supersede promoted canonical output to avoid double counting.
async function readUnitAttemptSignals(runDir, scenarioId) {
  const paths = await resultPathsForUnit(runDir, scenarioId)
  return await Promise.all(paths.map((path) => inspectResult(path, scenarioId)))
}

async function triageOneScenario({ runDir, scenarioId, allowlist, detectedAt }) {
  const inspected = await readUnitAttemptSignals(runDir, scenarioId)
  const perAttemptSignals = inspected.filter((item) => item.readable).map((item) => item.signals)
  const triage = triageScenarioCandidates({ perAttemptSignals, allowlist })
  const decorated = decorateCandidates(triage.candidates, inspected, scenarioId)
  const { surviving, suppressed } = partitionByFallbackSuppression(
    decorated,
    inspected.flatMap((item) => item.correlations ?? []),
  )
  return {
    scenario_id: scenarioId,
    counts: {
      raw: inspected.reduce((sum, item) => sum + item.rawCount, 0),
      valid: triage.counts.raw,
      allowlisted: triage.counts.allowlisted,
      deduplicated: triage.counts.deduplicated,
      fallback_suppressed: suppressed.length,
      surviving: surviving.length,
    },
    failures: inspected.flatMap((item) => item.failures),
    defects: surviving.map((candidate) =>
      candidateToDefect({ scenarioId, candidate, detectedAt })),
    surviving,
  }
}

const sum = (items, select) => items.reduce((total, item) => total + select(item), 0)

function reportCounts(perScenario) {
  const failures = perScenario.flatMap((item) => item.failures)
  return {
    raw_candidates: sum(perScenario, (item) => item.counts.raw),
    valid_candidates: sum(perScenario, (item) => item.counts.valid),
    allowlisted_candidates: sum(perScenario, (item) => item.counts.allowlisted),
    deduplicated_candidates: sum(perScenario, (item) => item.counts.deduplicated),
    fallback_suppressed_candidates: sum(perScenario, (item) => item.counts.fallback_suppressed ?? 0),
    surviving_product_defect_candidates: sum(perScenario, (item) => item.counts.surviving),
    triage_failures: failures.length,
  }
}

async function removeStore(path) {
  try {
    await unlink(path)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
async function behavioralStoreBinding(runDir) {
  try {
    const bytes = await readFile(join(runDir, 'behavioral_findings.jsonl'), 'utf8')
    return { store_sha256: sha256Bytes(bytes),
      store_cursor: bytes.split('\n').filter((line) => line.trim()).length }
  } catch (error) {
    if (error.code === 'ENOENT') return { store_sha256: null, store_cursor: 0 }
    throw error
  }
}
const behavioralStatus = (status, result = {}, binding = {}) => ({ status,
  finding_count: result.findingCount ?? null,
  inconclusive_count: result.inconclusiveCount ?? null,
  rejected_count: result.rejectedCount ?? null,
  failures: result.failures ?? [], store_sha256: binding.store_sha256 ?? null,
  store_cursor: binding.store_cursor ?? 0 })

// I/O: persist C3 and behavioral triage without creating an empty defect store.
export async function runCandidateTriage({ runDir, allowlist = [], now = nowIso } = {}) {
  const scenarioIds = (await listUnitDirNames(runDir)).sort()
  const detectedAt = now()
  const reportPath = join(runDir, CANDIDATE_TRIAGE_FILENAME)
  await writeJsonAtomic(reportPath, { schema_version: 1, triaged_at: detectedAt,
    behavioral_triage: behavioralStatus('running') })
  let behavioral, behavioralState
  try {
    behavioral = await runBehavioralTriage({ runDir, now: () => detectedAt })
    behavioralState = behavioralStatus('succeeded', behavioral,
      await behavioralStoreBinding(runDir))
  } catch (error) {
    behavioral = { findingCount: 0, inconclusiveCount: 0, rejectedCount: 1,
      failures: [{ code: 'BEHAVIORAL_TRIAGE_FAILED', detail: error.message }] }
    behavioralState = behavioralStatus('failed', behavioral,
      await behavioralStoreBinding(runDir).catch(() => ({})))
  }
  const perScenario = await Promise.all(scenarioIds.map((scenarioId) =>
    triageOneScenario({ runDir, scenarioId, allowlist, detectedAt })))
  const defects = perScenario.flatMap((item) => item.defects)
  const failures = perScenario.flatMap((item) => item.failures)
  const counts = reportCounts(perScenario)
  const path = join(runDir, PRODUCT_DEFECTS_FILENAME)
  await writeJsonAtomic(reportPath, {
    schema_version: 1,
    triaged_at: detectedAt,
    counts,
    scenarios: perScenario.map(({ scenario_id, counts: scenarioCounts }) => ({
      scenario_id,
      counts: scenarioCounts,
    })),
    triage_failures: failures,
    groups: groupSurvivingCandidates(perScenario.flatMap((item) => item.surviving ?? [])),
    behavioral_triage: behavioralState,
  })
  if (defects.length > 0) await writeDefects(path, defects)
  else await removeStore(path)
  return {
    path,
    reportPath,
    written: defects.length > 0,
    scenarios: scenarioIds.length,
    defectCount: defects.length,
    suppressedCount: counts.allowlisted_candidates,
    triageFailureCount: failures.length,
    behavioralFindingCount: behavioral.findingCount,
    behavioralInconclusiveCount: behavioral.inconclusiveCount,
    behavioralRejectedCount: behavioral.rejectedCount,
  }
}
