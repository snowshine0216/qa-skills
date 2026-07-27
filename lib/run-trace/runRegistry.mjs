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
  try {
    return { data: JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')), present: true, readable: true }
  } catch (error) {
    // ENOENT: minted but nothing written yet. Anything else: a truncated or
    // hand-mangled run.json. Both are "in flight", never "finalized" — a run
    // whose state cannot be read must not be mistaken for a completed one.
    return { data: null, present: error.code !== 'ENOENT', readable: false }
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

// Sorted by run id so no caller inherits readdir order. Ids are timestamp-first,
// so lexical order is chronological for every minted id.
export function listRuns({ runsRoot }) {
  let entries
  try {
    entries = readdirSync(runsRoot)
  } catch {
    return []
  }

  return entries
    .filter((name) => isDirectory(join(runsRoot, name)))
    .sort()
    .map((runId) => {
      const runDir = join(runsRoot, runId)
      const { data, present, readable } = readRunJson(runDir)
      return {
        runId,
        runDir,
        runKey: data?.run_key ?? null,
        startedAt: data?.started_at ?? null,
        finalizedAt: data?.finalized_at ?? null,
        hasRunJson: present,
        runJsonReadable: readable,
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

export function listFeatureRuns({ mainRoot, skill, feature }) {
  return listRuns({ runsRoot: runsRootFor(mainRoot, skill, feature) })
}
