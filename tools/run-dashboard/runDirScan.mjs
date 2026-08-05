// What is ACTUALLY in a run directory — the I/O half of the artifact panel.
//
// It exists because the artifact ledger is built from `io` records alone, so it
// can only ever show what a phase DECLARED. On BCIN-8194's instrumented pilot
// that is 26 files against 190 on disk: every spawn manifest, every
// `*.prompt.txt` sidecar, `drafts/`, `eval/`, `logs/` and the `.bak-*` files
// were invisible in a tool whose entire job is to make a run legible.
//
// THIS IS THE EDGE, NOT THE REDUCER. lib/run-trace/dashboard/viewModel.mjs is
// pinned pure by tracePurity.test.mjs — no fs, no clock, no env, transitively —
// precisely so it can be pointed at a half-written run and at a fixture with
// equal confidence. So the walk happens here and its result is PASSED IN as
// data. Putting it in the view model would fail the build, and it should.
//
// NOTHING IS HASHED. The ledger already carries the sha each phase recorded,
// and `/api/artifact` serves `x-artifact-sha256` so a reader can check the bytes
// against it on demand. Hashing every file on every L2 load would buy a second
// copy of an answer that already exists, at a cost that grows with the run.
//
// CAPS ARE REPORTED, NEVER SILENT. A truncated listing that does not say it was
// truncated reads as "this is everything", which is the exact failure this tool
// exists to remove — and it would be worse here than anywhere, because the
// panel's whole claim is completeness.
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Deep enough for `context/`, `drafts/`, `scenarios/<unit>/screenshots/` and
// `.staging/<round>/` — the deepest real shapes either skill writes — with room
// to spare. A symlink loop or a stray node_modules is what the cap is for.
export const MAX_DEPTH = 8

// The pilot's 190 files is the biggest run directory on disk today. A run an
// order of magnitude larger is a real possibility (per-unit screenshots), and
// the browser renders every row, so the listing stops before the tab does.
export const MAX_ENTRIES = 5000

const isDirectory = (entry) => entry.isDirectory()

/**
 * Effect: every file under `runDir`, breadth-first, with its size and mtime.
 *
 * Returns `{ files, errors, truncated }`:
 *   files      `[{ path, rel_path, bytes, mtime }]`, absolute path included so
 *              a consumer can match the trace's own absolute paths without
 *              re-deriving them — the view model is pure and must not join
 *              paths itself.
 *   errors     directories that could not be read. Kept and reported rather
 *              than swallowed: "there are 26 files here" and "there are 26
 *              files I could see" are different claims, and only one of them is
 *              safe to render as a total.
 *   truncated  null, or the cap that stopped the walk.
 *
 * Never throws. A run directory being written WHILE it is walked is the normal
 * case, so a file that vanishes between readdir and stat is expected, not
 * exceptional.
 */
export function scanRunDir(runDir, {
  maxDepth = MAX_DEPTH,
  maxEntries = MAX_ENTRIES,
  resolveOwnership = () => null,
} = {}) {
  const files = []
  const errors = []
  let truncated = null

  // Explicit queue rather than recursion: depth is then a property of the
  // entry, so the cap cannot be defeated by a symlinked cycle that keeps the
  // call stack shallow while the path grows without bound.
  const queue = [{ dir: runDir, depth: 0 }]

  while (queue.length > 0 && truncated === null) {
    const { dir, depth } = queue.shift()
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      errors.push({ dir, code: error.code ?? 'UNKNOWN', message: error.message })
      continue
    }

    for (const entry of entries) {
      // Checked HERE and not merely between directories. One directory holding
      // more than the cap would otherwise be walked to completion and reported
      // as whole — a silent truncation in the module whose entire claim is that
      // its listing is complete.
      if (files.length >= maxEntries) {
        truncated = `stopped after ${maxEntries} files — this listing is INCOMPLETE`
        break
      }
      const full = join(dir, entry.name)
      if (isDirectory(entry)) {
        if (depth + 1 > maxDepth) {
          errors.push({ dir: full, code: 'MAX_DEPTH', message: `not walked: deeper than ${maxDepth} levels` })
          continue
        }
        queue.push({ dir: full, depth: depth + 1 })
        continue
      }
      // Symlinks are followed by statSync on purpose — a phase that wrote
      // through one produced a real file, and reporting it as absent because
      // of how it is reached would be the tool lying about the run. A dangling
      // one throws below and is skipped with its errno.
      try {
        const stats = statSync(full)
        if (!stats.isFile()) continue
        const file = {
          path: full,
          rel_path: relative(runDir, full).split(sep).join('/'),
          bytes: stats.size,
          mtime: new Date(stats.mtimeMs).toISOString(),
        }
        try {
          const ownership = resolveOwnership(file)
          files.push(ownership ? { ...file, ownership } : file)
        } catch (error) {
          files.push(file)
          errors.push({
            dir: full,
            code: 'OWNERSHIP_RESOLUTION_FAILED',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      } catch (error) {
        errors.push({ dir: full, code: error.code ?? 'UNKNOWN', message: error.message })
      }
    }
  }

  files.sort((left, right) => left.rel_path.localeCompare(right.rel_path))
  return { files, errors, truncated }
}
