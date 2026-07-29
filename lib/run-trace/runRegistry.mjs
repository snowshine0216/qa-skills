// Run registry — I/O boundary over <feature>/runs/.
//
// Deliberately SYNCHRONOUS. resolveDefaultRunDir (runStateIO.mjs) is a
// synchronous function on the phase-dispatch hot path, and a second async
// implementation of the same rules is exactly how the two would drift apart.
// One implementation, called from both the bash CLI and node.
//
// mkdir({ recursive: false }) is the UNIQUENESS AUTHORITY. The run-id string is
// not: it collides on the two real pairs that share both run_key and started_at
// (BCED-4819 / -pre-rerun-backup, BCIN-8337 / .legacy-*). EEXIST drives the
// -r2 / -r3 revision suffix, which makes collision structurally impossible
// rather than probabilistically unlikely.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describeReadFailure, parseJsonNamed } from '../json-io.mjs'
import { formatRunId, withRevision } from './runId.mjs'
import { latestPointerFor, runsRootFor, featureRootFor } from './layout.mjs'

const DEFAULT_MAX_REVISIONS = 50

export function mintRunDir({ runsRoot, startedAt, runKey, maxRevisions = DEFAULT_MAX_REVISIONS }) {
  const baseId = formatRunId(startedAt, runKey)
  mkdirSync(runsRoot, { recursive: true })

  for (let revision = 1; revision <= maxRevisions; revision += 1) {
    const runId = withRevision(baseId, revision)
    const runDir = join(runsRoot, runId)
    try {
      mkdirSync(runDir, { recursive: false })
      return { runId, runDir, revision }
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }

  throw new Error(
    `RUN_ID_EXHAUSTED: ${maxRevisions} directories already exist for ${baseId} under ${runsRoot}. ` +
    'Prune or rename them before minting another run.'
  )
}

function readRunJson(runDir) {
  const path = join(runDir, 'run.json')
  try {
    return { data: parseJsonNamed(readFileSync(path, 'utf8'), path), present: true, readable: true, readFailure: null }
  } catch (error) {
    // ENOENT: minted but nothing written yet. Anything else: a truncated or
    // hand-mangled run.json. Both are "in flight", never "finalized" — a run
    // whose state cannot be read must not be mistaken for a completed one.
    //
    // The REASON is carried out too. `readable: false` alone reaches an
    // operator as `unreadable_provenance` with no way to tell a chmod from a
    // truncated write — two problems with two different fixes, reported
    // identically. parseJsonNamed supplies the path, the byte count and
    // empty-vs-truncated; describeReadFailure picks the informative half of
    // that error and of a bare fs one.
    return {
      data: null,
      present: error.code !== 'ENOENT',
      readable: false,
      readFailure: error.code === 'ENOENT' ? null : describeReadFailure(error),
    }
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * `{ runs, error }` for one feature's runs/ directory.
 *
 * Sorted by run id so no caller inherits readdir order. Ids are timestamp-first,
 * so lexical order is chronological for every minted id.
 *
 * THE PAIR, not a bare array. This used to answer `[]` for a directory it could
 * not open, which reads as "this feature has no runs" — blindness reported as
 * emptiness, the one failure the run-trace layer exists to remove, living inside
 * the primitive every reader of the run tree goes through. `collectIndexRows`
 * knew and probed around it with a duplicate `listDirs` call and a comment
 * saying the bare catch "cannot be changed as a rider here"; the other four call
 * sites did not, and a rule that depends on every future caller remembering a
 * workaround is not a rule.
 *
 * ENOENT is NOT blindness and yields `error: null`: a feature with no runs/
 * directory genuinely has no runs, and reporting that as a fault would flag
 * every unstarted feature. Everything else (EACCES, ENOTDIR, EMFILE) is the walk
 * being blinded and carries the path and the errno out. Same contract as
 * indexIo.mjs's `listDirs`, deliberately — one rule for one act.
 *
 * Callers decide what to do with `error`; this never throws. `resolveRunDir`'s
 * WRITE path refuses on it (minting beside a run it could not see is the fork
 * this seam exists to prevent), the CLIs print it, and the two
 * `resolveLatestRunDir*` READ helpers drop it — documented at their definitions,
 * because their contract with publish.sh and qa-summary is a bare path string.
 */
export function listRuns({ runsRoot }) {
  let entries
  try {
    entries = readdirSync(runsRoot)
  } catch (error) {
    return {
      runs: [],
      error: error.code === 'ENOENT' ? null : `${runsRoot}: ${error.code ?? error.message}`,
    }
  }

  return { runs: listEntries(runsRoot, entries), error: null }
}

function listEntries(runsRoot, entries) {
  return entries
    .filter((name) => isDirectory(join(runsRoot, name)))
    .sort()
    .map((runId) => {
      const runDir = join(runsRoot, runId)
      const { data, present, readable, readFailure } = readRunJson(runDir)
      return {
        runId,
        runDir,
        runKey: data?.run_key ?? null,
        startedAt: data?.started_at ?? null,
        finalizedAt: data?.finalized_at ?? null,
        hasRunJson: present,
        runJsonReadable: readable,
        // Null for a readable or an absent run.json; the attributed reason
        // otherwise, so a caller reporting "unreadable" can say WHY.
        runJsonReadFailure: readFailure,
      }
    })
}

// A plain FILE, not a symlink: it must survive being copied, archived and read
// from a different worktree, and a dangling symlink reads as a hard error at a
// dozen call sites that only ever wanted a name.
export function writeLatestPointer({ mainRoot, skill, feature, runId }) {
  mkdirSync(featureRootFor(mainRoot, skill, feature), { recursive: true })
  writeFileSync(latestPointerFor(mainRoot, skill, feature), `${runId}\n`, 'utf8')
  return runId
}

export function readLatestPointer({ mainRoot, skill, feature }) {
  try {
    return readFileSync(latestPointerFor(mainRoot, skill, feature), 'utf8').trim()
  } catch {
    return ''
  }
}

/** `{ runs, error }`, forwarded from listRuns — same contract, same reasons. */
export function listFeatureRuns({ mainRoot, skill, feature }) {
  return listRuns({ runsRoot: runsRootFor(mainRoot, skill, feature) })
}
