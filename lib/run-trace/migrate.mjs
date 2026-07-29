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
import { describeReadFailure, parseJsonNamed } from '../json-io.mjs'
import { writeLatestPointer } from './runRegistry.mjs'

const STAGING = '.run-trace-migration'

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

// `{ data, present, readFailure }` — the shape runRegistry.listRuns returns for
// the same file, deliberately, so the two readers of run.json describe it the
// same way.
//
// This used to be `JSON.parse(readFileSync(...))` inside a `catch { return null }`,
// which made a truncated or chmod-000 run.json indistinguishable from an absent
// one: `hasRunJson: false`, and the plan's note then read "no run.json". That is
// the exact sentence migrationPlan.mjs's own header warns about — it sends the
// next reader to a file that is present, and turns a one-line fix into a hunt
// for a file nobody deleted.
//
// ENOENT is the ordinary case here (an unmigrated directory that predates
// run.json entirely) and stays absence. Everything else is a fact about that
// directory and carries an attributed reason out.
function readRunJson(dir) {
  const path = join(dir, 'run.json')
  try {
    return { data: parseJsonNamed(readFileSync(path, 'utf8'), path), present: true, readFailure: null }
  } catch (error) {
    return {
      data: null,
      present: error.code !== 'ENOENT',
      readFailure: error.code === 'ENOENT' ? null : describeReadFailure(error),
    }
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
      const { data, present, readFailure } = readRunJson(dir)
      return {
        name,
        runKey: data?.run_key ?? null,
        startedAt: data?.started_at ?? null,
        finalizedAt: data?.finalized_at ?? null,
        // PRESENT, not "present and parsed". The three identity fields above are
        // null either way; only this pair says which of the two happened.
        hasRunJson: present,
        runJsonReadFailure: readFailure,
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
