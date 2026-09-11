// skills/qa-browser-test/scripts/lib/defect-detection/candidateTriageRun.mjs
// The I/O EDGE of the C3 detection chain: read every unit's defect_candidates[] off disk,
// run candidateTriage.mjs over it, and write product_defects.jsonl — the store Stage 9's
// triage pass already reads and which, until now, nothing wrote.
//
// Kept apart from candidateTriage.mjs so the reasoning stays pure and testable without a
// filesystem, and so this file is the only thing that has to know the run-directory layout.
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { readdir, unlink } from 'node:fs/promises'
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

export const PRODUCT_DEFECTS_FILENAME = 'product_defects.jsonl'
export const CANDIDATE_TRIAGE_FILENAME = 'defect_candidates_triage.json'

// I/O: attempt generations that contain a durable result, ascending. Serial dispatch also
// creates attempts/<gen>/scratch while its manifest still targets canonical result.json;
// scratch-only generations are therefore absent attempts, not unreadable results.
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

/**
 * I/O: one unit's candidate arrays, ONE PER ATTEMPT — the axis classifyIntermittency
 * measures against.
 *
 * The attempts, when present, are the whole story: `promoteFencedAttempt` copies the
 * winning attempt's result.json up to canonical, so counting canonical as well would
 * report a retried unit's last attempt twice and inflate its reproduction ratio. A unit
 * with no attempts directory is a single-attempt unit and its canonical result is the one
 * attempt there was.
 */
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

/**
 * I/O: run C3 triage across the whole run and persist the result.
 *
 * WRITES ONLY WHEN THERE IS SOMETHING TO WRITE. An absent `product_defects.jsonl` is the
 * shape Stage 9 already documents as normal ("a run that found no product defect never
 * writes the store"), whereas an empty file means "the store was written and everything in
 * it was unparseable" — a different claim, and one this path must not make falsely.
 *
 * `now` is injected for tests; production stamps every defect of a run with one timestamp,
 * which is the moment triage ran and not a fabricated per-signal observation time — the
 * executor's own `ts` is a capture-order index, not a clock.
 */
export async function runCandidateTriage({ runDir, allowlist = [], now = nowIso } = {}) {
  const scenarioIds = (await listUnitDirNames(runDir)).sort()
  const detectedAt = now()
  const perScenario = await Promise.all(scenarioIds.map((scenarioId) =>
    triageOneScenario({ runDir, scenarioId, allowlist, detectedAt })))
  const defects = perScenario.flatMap((item) => item.defects)
  const failures = perScenario.flatMap((item) => item.failures)
  const counts = reportCounts(perScenario)
  const path = join(runDir, PRODUCT_DEFECTS_FILENAME)
  const reportPath = join(runDir, CANDIDATE_TRIAGE_FILENAME)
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
  }
}
