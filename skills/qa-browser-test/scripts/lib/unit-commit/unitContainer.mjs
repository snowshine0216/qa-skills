import { join } from 'node:path'

export function assertSafeUnitName(id, label) {
  if (!id || /[/\\]/.test(id) || id.split(/[/\\]/).includes('..')) {
    throw new Error(`Invalid ${label} "${id}": must not contain path separators or '..'`)
  }
}

export function objectContainerDir(runDir, objectName) {
  assertSafeUnitName(objectName, 'objectName')
  return join(runDir, 'objects', objectName)
}

export function scenarioContainerDir(runDir, scenarioId) {
  assertSafeUnitName(scenarioId, 'scenarioId')
  return join(runDir, 'scenarios', scenarioId)
}

export function unitResultPath(unitDir) { return join(unitDir, 'result.json') }
export function unitMetaPath(unitDir) { return join(unitDir, 'meta.json') }
export function unitUsagePath(unitDir) { return join(unitDir, 'usage.json') }
export function unitScreenshotsDir(unitDir) { return join(unitDir, 'screenshots') }
// coverage-contract v2 (Task 6): the append-only per-unit check journal (checkJournal.mjs).
// v1 units never have this file — its absence is the v1/v2 discriminator elsewhere.
export function unitCheckJournalPath(unitDir) { return join(unitDir, 'check_journal.json') }

export function assertGeneration(gen) {
  if (!Number.isInteger(gen) || gen < 1) {
    throw new Error(`Invalid generation "${gen}": must be a positive integer`)
  }
  return gen
}

function unitContainerDir(runDir, kind, unitId) {
  return kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
}

export function attemptDir(runDir, kind, unitId, generation) {
  assertGeneration(generation)
  return join(unitContainerDir(runDir, kind, unitId), 'attempts', String(generation))
}

export function attemptResultPath(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'result.json')
}

export function attemptScreenshotsDir(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'screenshots')
}

export function attemptScratchDir(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'scratch')
}

// Pure: given the attempt generations present on disk and the current generation,
// decide which to promote. Only the current generation may be promoted — a stale
// (lower) generation is never selected, so a slow zombie cannot corrupt canonical.
//   - no attempts at all          → {promote:false, reason:'no_attempts'} (canonical fallback)
//   - current generation present  → {promote:true, generation:current}
//   - current generation absent   → {promote:false, reason:'current_generation_absent'}
export function selectPromotableAttempt({ presentGenerations, currentGeneration }) {
  if (!presentGenerations || presentGenerations.length === 0) {
    return { promote: false, reason: 'no_attempts' }
  }
  if (presentGenerations.includes(currentGeneration)) {
    return { promote: true, generation: currentGeneration }
  }
  return { promote: false, reason: 'current_generation_absent' }
}
