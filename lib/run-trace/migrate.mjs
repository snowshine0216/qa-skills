// One-time migration applier — I/O boundary. planMigration decides; this moves.
//
// The mechanical difficulty: `output/qa-plan-orchestrator/BCIN-8194` has to end
// up at `output/qa-plan-orchestrator/BCIN-8194/runs/<id>` — a directory moving
// INSIDE ITSELF, which rename(2) refuses (EINVAL). So every move goes through a
// staging directory in two passes: stage all sources out of the way first, then
// place each one at its destination. Uniform for all moves, not just the
// self-nesting ones, so there is one code path to reason about.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { writeLatestPointer } from './runRegistry.mjs'

const STAGING = '.run-trace-migration'

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function readRunJson(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'))
  } catch {
    return null
  }
}

// Produces exactly the entry shape planMigration consumes.
export function scanOutputRoot({ outputRoot }) {
  let names
  try {
    names = readdirSync(outputRoot)
  } catch {
    return []
  }

  return names
    .filter((name) => name !== STAGING && isDirectory(join(outputRoot, name)))
    .sort()
    .map((name) => {
      const dir = join(outputRoot, name)
      const runJson = readRunJson(dir)
      return {
        name,
        runKey: runJson?.run_key ?? null,
        startedAt: runJson?.started_at ?? null,
        finalizedAt: runJson?.finalized_at ?? null,
        hasRunJson: runJson !== null,
        alreadyMigrated: isDirectory(join(dir, 'runs')),
      }
    })
}

function stageAll(outputRoot, moves) {
  const stagingRoot = join(outputRoot, STAGING)
  mkdirSync(stagingRoot, { recursive: true })
  return moves.map((move) => {
    const staged = join(stagingRoot, move.from)
    renameSync(join(outputRoot, move.from), staged)
    return { move, staged }
  })
}

function placeAll(outputRoot, staged) {
  return staged.map(({ move, staged: stagedPath }) => {
    mkdirSync(join(outputRoot, move.feature, 'runs'), { recursive: true })
    renameSync(stagedPath, join(outputRoot, move.feature, 'runs', move.runId))
    return move
  })
}

export function applyMigration({ outputRoot, mainRoot, skill, plan, dryRun = false }) {
  const base = {
    dryRun,
    skipped: plan.skipped,
    snapshotGroups: plan.snapshotGroups,
    latestPointers: plan.latestPointers,
  }

  if (dryRun) {
    return { ...base, moved: [], wouldMove: plan.moves, pointersWritten: [] }
  }

  const staged = stageAll(outputRoot, plan.moves)
  const moved = placeAll(outputRoot, staged)

  const stagingRoot = join(outputRoot, STAGING)
  if (existsSync(stagingRoot)) rmSync(stagingRoot, { recursive: true })

  const pointersWritten = plan.latestPointers.map((pointer) => {
    writeLatestPointer({ mainRoot, skill, feature: pointer.feature, runId: pointer.runId })
    return pointer
  })

  return { ...base, moved, wouldMove: [], pointersWritten }
}
