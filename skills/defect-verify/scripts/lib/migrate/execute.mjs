// Executes a migration plan. Dry-run (default) only reads. Apply copies, verifies sha256, then removes sources.
import { copyFileSync, constants, existsSync, mkdirSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { utcStamp } from './plan.mjs'
import { hashFile } from './fsTree.mjs'

export { defaultWorktreeRoots, snapshotTrees } from './fsTree.mjs'

const paths = (move, file) => ({ src: join(move.from, file.fromRel), dst: join(move.to, file.toRel) })

const fileState = (move, file) => {
  const { src, dst } = paths(move, file)
  if (!existsSync(dst)) return 'missing'
  return hashFile(dst) === hashFile(src) ? 'same' : 'differs'
}

// 'conflict' if any destination differs, 'skipped' if all are identical, else 'pending' (copy the missing ones).
const classify = (states) => {
  if (states.includes('differs')) return 'conflict'
  return states.every((s) => s === 'same') ? 'skipped' : 'pending'
}

const copyVerified = (move, file) => {
  const { src, dst } = paths(move, file)
  const st = statSync(src)
  mkdirSync(dirname(dst), { recursive: true })
  copyFileSync(src, dst, constants.COPYFILE_EXCL)
  utimesSync(dst, st.atime, st.mtime)
  if (statSync(dst).size !== st.size || hashFile(dst) !== hashFile(src)) throw new Error(`copy verification failed: ${dst}`)
}

// Newest first, so the oldest file (which names a qa-runs run folder) is removed last.
const removeSources = (move) =>
  [...move.files].sort((a, b) => b.mtimeMs - a.mtimeMs).forEach((f) => unlinkSync(paths(move, f).src))

const applyMove = (move, states) => {
  const status = classify(states)
  if (status === 'conflict') return status
  move.files.filter((_, i) => states[i] === 'missing').forEach((f) => copyVerified(move, f))
  removeSources(move)
  return status === 'pending' ? 'moved' : 'skipped'
}

const runMove = (move, apply) => {
  try {
    const states = move.files.map((f) => fileState(move, f))
    if (apply) return { status: applyMove(move, states) }
    const status = classify(states)
    return { status: status === 'pending' ? 'would-move' : status }
  } catch (e) {
    return { status: 'error', error: e.message }
  }
}

const toItem = (move, outcome) => ({
  id: move.id,
  from: move.from,
  to: move.to,
  files: move.files.length,
  bytes: move.files.reduce((sum, f) => sum + f.size, 0),
  ...outcome,
})

const removeIfEmpty = (dir) => {
  try {
    rmdirSync(dir)
  } catch {
    // not empty or already gone: leave it
  }
}

const freeManifestPath = (dir, stamp, n = 1) => {
  const path = join(dir, n === 1 ? `${stamp}.json` : `${stamp}-${n}.json`)
  return existsSync(path) ? freeManifestPath(dir, stamp, n + 1) : path
}

export const buildManifest = ({ items, ignored, now, mainRoot }) => {
  const pick = (status) => items.filter((i) => i.status === status)
  return {
    createdAt: now.toISOString(),
    mainRoot,
    moved: pick('moved'),
    skipped: pick('skipped'),
    conflict: pick('conflict'),
    error: pick('error'),
    ignored,
  }
}

const writeManifest = (manifest, mainRoot, now) => {
  const dir = join(mainRoot, 'output', 'defect-verify', '_migrated')
  mkdirSync(dir, { recursive: true })
  const path = freeManifestPath(dir, utcStamp(now.getTime()))
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  return path
}

export const executeMigration = (plan, { apply = false, now = new Date() } = {}) => {
  const items = plan.moves.map((move) => toItem(move, runMove(move, apply)))
  const ignored = plan.ignored ?? []
  if (!apply) return { apply, items, ignored, manifestPath: null }
  plan.removeIfEmpty.forEach(removeIfEmpty)
  const manifest = buildManifest({ items, ignored, now, mainRoot: plan.mainRoot })
  return { apply, items, ignored, manifestPath: writeManifest(manifest, plan.mainRoot, now) }
}
