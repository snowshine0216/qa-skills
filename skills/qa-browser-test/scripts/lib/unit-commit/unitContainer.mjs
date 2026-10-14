import { join } from 'node:path'
import { readdir, stat } from 'node:fs/promises'
import { traceSilentFailure, describeCause } from '../trace/silentFailure.mjs'

// The names under a run's scenarios/ that are really unit containers.
//
// Every caller of this used to be `readdir(scenarios/)` over raw NAMES, then opened
// `<name>/result.json`. readJson only swallows ENOENT, so ANY stray file in scenarios/
// raised ENOTDIR and took the whole stage down. macOS drops a .DS_Store into every folder
// Finder visits — BCIN-8194's run directory has four — and `.DS_Store` being gitignored
// does nothing here, because this reads the filesystem, not git.
//
// Enumerating DIRECTORIES rather than names fixes the whole class (Thumbs.db, editor swap
// files, stray notes), not just the one filename that happened to bite. A symlink is
// resolved with stat() so a link to a real unit directory still counts, while a link to a
// file does not. A missing scenarios/ is an un-executed run, not an error: [].
export async function listUnitDirNames(runDir) {
  let entries
  try {
    entries = await readdir(join(runDir, 'scenarios'), { withFileTypes: true })
  } catch (error) {
    // B3: ENOENT stays SILENT and must. A run with no scenarios/ has simply not
    // executed anything yet, and reporting that would put a failed step in every
    // run's trace before its first unit is dispatched — which is how a real
    // signal gets trained out of a reader. Everything else (EACCES on a shared
    // FS, EIO) is a genuine loss: the caller sees an empty list and cannot tell
    // it apart from a run with no units.
    if (error.code !== 'ENOENT') {
      await traceSilentFailure(runDir, {
        step: 'list_unit_dirs',
        code: 'unit_dir_listing_failed',
        detail: describeCause(error),
      })
    }
    return []
  }
  const checked = await Promise.all(entries.map(async (entry) => {
    if (entry.isDirectory()) return entry.name
    if (!entry.isSymbolicLink()) return null
    try {
      return (await stat(join(runDir, 'scenarios', entry.name))).isDirectory() ? entry.name : null
    } catch (error) {
      // A unit symlink that no longer resolves. Omitting it is right — it is not
      // a unit directory — but a unit that VANISHED and a link that was never a
      // directory are the same `null` here, and only one of them is normal.
      await traceSilentFailure(runDir, {
        step: 'stat_unit_symlink',
        code: 'unit_symlink_stat_failed',
        detail: `${entry.name}: ${describeCause(error)}`,
      })
      return null
    }
  }))
  return checked.filter((name) => name !== null)
}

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

export function auxiliaryContainerDir(runDir, auxId) {
  assertSafeUnitName(auxId, 'auxId')
  return join(runDir, 'auxiliary', auxId)
}

export function unitResultPath(unitDir) { return join(unitDir, 'result.json') }
export function unitMetaPath(unitDir) { return join(unitDir, 'meta.json') }
export function unitUsagePath(unitDir) { return join(unitDir, 'usage.json') }
export function unitScreenshotsDir(unitDir) { return join(unitDir, 'screenshots') }
// coverage-contract v2 (Task 6): the append-only per-unit check journal (checkJournal.mjs).
// v1 units never have this file — its absence is the v1/v2 discriminator elsewhere.
export function unitCheckJournalPath(unitDir) { return join(unitDir, 'check_journal.json') }

// The RUN-relative (POSIX) locations of a unit's committed artifacts, as recorded inside
// meta.json and on an objects-manifest entry. These are portable strings stored in a JSON
// document, not host filesystem paths, so they are built by template rather than join().
// atomicUnitCommit.mjs spelled the same four strings out by hand at three separate call
// sites; a single derivation keeps meta.result_path and the manifest entry's result_path
// from drifting apart.
//
// `screenshotsDir` joins them because the executor's result contract cites every
// screenshot by RUN-RELATIVE path (scenarioOutputContract.mjs), and that prefix
// has to come from this same kind branch. Spelled out at the prompt site instead
// it would be a fourth hand-written copy of the layout — which is how the mixed
// citation shapes on BCIN-8194's run happened in the first place.
export function unitRelativePaths(kind, unitId) {
  const dir = kind === 'object' ? 'objects' : kind === 'auxiliary' ? 'auxiliary' : 'scenarios'
  return {
    resultPath: `${dir}/${unitId}/result.json`,
    usagePath: `${dir}/${unitId}/usage.json`,
    screenshotsDir: `${dir}/${unitId}/screenshots`,
  }
}

export function assertGeneration(gen) {
  if (!Number.isInteger(gen) || gen < 1) {
    throw new Error(`Invalid generation "${gen}": must be a positive integer`)
  }
  return gen
}

function unitContainerDir(runDir, kind, unitId) {
  if (kind === 'object') return objectContainerDir(runDir, unitId)
  if (kind === 'auxiliary') return auxiliaryContainerDir(runDir, unitId)
  return scenarioContainerDir(runDir, unitId)
}

export function attemptDir(runDir, kind, unitId, generation) {
  assertGeneration(generation)
  return join(unitContainerDir(runDir, kind, unitId), 'attempts', String(generation))
}

export function attemptResultPath(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'result.json')
}

export function isAttemptResultPath(outputPath, { runDir, kind, unitId, generation }) {
  return outputPath === attemptResultPath(runDir, kind, unitId, generation)
}

export function assertManagedAttemptResultPath(outputPath, { runDir, kind, unitId, generation }) {
  const expected = attemptResultPath(runDir, kind, unitId, generation)
  if (outputPath === expected) return expected
  const error = new Error(
    `MANAGED_OUTPUT_PATH_MISMATCH: ${kind} ${unitId} generation ${generation} must write ${expected}, got ${outputPath}`,
  )
  error.code = 'MANAGED_OUTPUT_PATH_MISMATCH'
  error.expected = expected
  error.actual = outputPath
  throw error
}

export function assertManagedRequestOutputPath(runDir, kind, request) {
  return assertManagedAttemptResultPath(request.output_path, {
    runDir, kind, unitId: request.unit_id, generation: request.generation,
  })
}

// There is deliberately NO attemptScreenshotsDir. One existed and had exactly one caller —
// buildScenarioManifest's parallel branch, pinning QA_BROWSER_SCREENSHOT_DIR at it while the
// prompt rendered the CANONICAL unitScreenshotsDir as a literal. Nothing else in the repo
// created, swept, promoted or cited that directory: buildExecutionRequests mkdirs only
// attempts/<gen>/scratch, promoteFencedAttempt copies only result.json to canonical,
// auditScreenshots targets unitScreenshotsDir in its parallel branch too, and
// unitRelativePaths (the citation prefix) is generation-blind. A unit that obeyed the env
// would therefore have lost every screenshot at commit, silently. Screenshots live in the
// canonical container in BOTH dispatch shapes; an exported helper with no caller is how that
// divergence would grow back, so it is gone rather than left as an option.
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
