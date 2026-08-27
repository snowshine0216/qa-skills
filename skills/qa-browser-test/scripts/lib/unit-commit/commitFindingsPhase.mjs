// Phase 3 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): everything findings.
// Hydrate the per-unit file from the shared strategy-test store, stamp finding ids on it,
// and sync the shared store to the knowledge base. Returns the four counters meta.json
// records. Relocated from commitUnitLocked, its only caller — where the three phases below
// shared five mutable locals across sixty lines.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { runFindingsSync } from './findingsSyncRunner.mjs'
import { countFindings, readFindingsBeforeCache, readSharedFindingsForUnit } from './findingsTracker.mjs'
import { parseFindingsLines, stampFindingIds, serializeFindingsLines } from './findingsRecords.mjs'
import { collectCaptureFailure } from './captureFailureCommit.mjs'

const NO_SYNC = { findingsBefore: 0, findingsAfter: 0, findingsSynced: [] }

// Per-scenario findings (#7): the executor captures live into the SHARED
// strategyTestRunDir/findings.jsonl (never the per-unit path), tagging each record with its
// unit_id. Hydrate the per-unit file from the shared store, filtered by unit_id — race-safe
// under parallel lanes, unlike a before/after count delta which misattributes one lane's
// findings to another. Only when the shared store owns records for this unit; never clobber
// a per-unit file written directly (resume / legacy direct writes).
async function hydrateFromSharedStore({ perUnitFindingsPath, stRunDir, unitId }) {
  const owned = await readSharedFindingsForUnit(join(stRunDir, 'findings.jsonl'), unitId)
  if (owned.length > 0) await writeFileAtomic(perUnitFindingsPath, serializeFindingsLines(owned))
}

// Stamp committer-assigned finding_id on any record lacking one, and count from THIS file.
// A missing per-unit file is not an error — it means the unit captured nothing (0).
async function stampAndCount({ perUnitFindingsPath, unitId, generation }) {
  try {
    const { records, malformed } = parseFindingsLines(await readFile(perUnitFindingsPath, 'utf8'))
    // F9: warn (with unitId + truncated line) for each malformed line instead of silently dropping.
    malformed.forEach((line) =>
      console.warn(`[atomicUnitCommit] malformed findings.jsonl line for ${unitId} (dropped):`, line.slice(0, 120)))
    const { stamped, changed } = stampFindingIds(records, { unitId, generation })
    // F5: atomic write (temp+rename) to prevent a truncated findings.jsonl on crash.
    if (changed) await writeFileAtomic(perUnitFindingsPath, serializeFindingsLines(stamped))
    return stamped.length
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    return 0
  }
}

// Push the SHARED store into the knowledge base, but only when it actually grew during this
// unit. Every failure mode is a warning, never a commit failure: the findings are already
// durable on disk, and a sync problem must not fail a unit that otherwise succeeded.
async function syncSharedStore({ containerDir, stRunDir, unitId }) {
  const findingsBefore = await readFindingsBeforeCache(containerDir)
  const findingsAfter = await countFindings(stRunDir)
  if (findingsAfter <= findingsBefore) return { findingsBefore, findingsAfter, findingsSynced: [] }

  try {
    const sync = runFindingsSync({ strategyTestRunDir: stRunDir, repoRoot: resolveRepoRoot() })
    if (!sync.ok) console.warn(`[atomicUnitCommit] findings sync failed for ${unitId}:`, sync.error)
    // F8: syncedFiles is absent when !sync.ok.
    return { findingsBefore, findingsAfter, findingsSynced: sync.syncedFiles ?? [] }
  } catch (e) {
    console.warn(`[atomicUnitCommit] findings sync threw for ${unitId}:`, e.message)
    return { findingsBefore, findingsAfter, findingsSynced: [] }
  }
}

async function persistCaptureFailure({ containerDir, generation, result }) {
  if (result === undefined) return result
  const scratchDir = join(containerDir, 'attempts', String(generation), 'scratch')
  const collected = await collectCaptureFailure({ scratchDir, result })
  if (collected !== result) await writeJsonAtomic(join(containerDir, 'result.json'), collected)
  return collected
}

/**
 * Runs all three findings steps for one unit. `stRunDir` is the run's shared strategy-test
 * directory (`run.json`'s `strategy_test_run_dir`); when it is absent the run captured no
 * findings centrally, so hydration and sync are both skipped and only the per-unit file — if
 * some other writer left one — is stamped and counted.
 */
export async function commitFindings({ containerDir, stRunDir, unitId, generation, result }) {
  const perUnitFindingsPath = join(containerDir, 'findings.jsonl')
  if (stRunDir) await hydrateFromSharedStore({ perUnitFindingsPath, stRunDir, unitId })

  const findingsCaptured = await stampAndCount({ perUnitFindingsPath, unitId, generation })
  const sync = stRunDir ? await syncSharedStore({ containerDir, stRunDir, unitId }) : NO_SYNC
  const committedResult = await persistCaptureFailure({ containerDir, generation, result })
  return { ...sync, findingsCaptured, result: committedResult }
}
