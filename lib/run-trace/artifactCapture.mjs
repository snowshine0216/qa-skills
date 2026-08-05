// Cross-process artifact capture for skill phases/stages.
//
// A baseline is persisted because a native subagent pauses the node process:
// the process that sees the output is not the one that dispatched it. The first
// baseline wins until a terminal close, so nested and dynamically named files
// are attributed without guessing their paths. Every changed/present path is a
// real producer output and is therefore declared; absence is never invented.
import { readdirSync, statSync } from 'node:fs'
import { readFile, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso, writeJsonAtomic } from '../json-io.mjs'
import { buildIoRecord } from './events.mjs'
import { appendTrace } from './writer.mjs'

const SNAPSHOT_DIR = '.run-trace-snapshots'
const safeStage = (stage) => encodeURIComponent(String(stage || 'unknown'))
const snapshotPathFor = (runDir, stage) => join(runDir, SNAPSHOT_DIR, `${safeStage(stage)}.json`)

const walk = (root, path = root) => readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
  if (path === root && entry.name === SNAPSHOT_DIR) return []
  const full = join(path, entry.name)
  if (entry.isDirectory()) return walk(root, full)
  if (!entry.isFile()) return []
  const stat = statSync(full)
  return [{ path: full, size: stat.size, mtimeMs: stat.mtimeMs }]
})

const inventory = (runDir) => Object.fromEntries(walk(runDir).map((row) => [row.path, {
  size: row.size, mtimeMs: row.mtimeMs,
}]))

const changedPaths = (before, after) => Object.entries(after)
  .filter(([path, value]) => !before[path]
    || before[path].size !== value.size
    || before[path].mtimeMs !== value.mtimeMs)
  .map(([path]) => path)

const readSnapshot = async (path) => {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch { return null }
}

const cleanupSnapshot = async (path, runDir) => {
  await unlink(path).catch(() => {})
  await rmdir(join(runDir, SNAPSHOT_DIR)).catch(() => {})
}

/** Persist the first baseline for this stage; subsequent resume processes keep it. */
export async function beginArtifactCapture(runDir, stage) {
  if (!runDir || !stage) return null
  const path = snapshotPathFor(runDir, stage)
  try {
    if (await readSnapshot(path) === null) await writeJsonAtomic(path, { files: inventory(runDir) })
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: artifact baseline not written (${error.message})`)
  }
  return path
}

/** Declare every file the producer created or changed since its first open. */
export async function captureArtifactOutputs(runDir, { stage, attempt } = {}) {
  if (!runDir || !stage) return
  const snapshotPath = snapshotPathFor(runDir, stage)
  try {
    const baseline = await readSnapshot(snapshotPath)
    if (!baseline?.files) return
    const current = inventory(runDir)
    for (const path of changedPaths(baseline.files, current)) {
      const stat = statSync(path)
      await appendTrace(runDir, buildIoRecord({
        stage, attempt, timestamp: nowIso(), direction: 'out', path,
        declared: true, present: true, bytes: stat.size, sha256: null,
      }))
    }
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: artifact outputs not captured (${error.message})`)
  } finally {
    await cleanupSnapshot(snapshotPath, runDir)
  }
}
