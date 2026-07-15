// forbiddenRefScanner.mjs — recursive filesystem scanner backing the
// scope-audit dependency-boundary test (design §7: "Production code must not
// import or read the scope audit").
//
// Deliberately reimplemented in plain JS instead of shelling out to `rg`: a
// shell-out that swallows a non-"no matches" exit code (e.g. because one of
// the scanned directories does not exist) can silently turn a real match
// into a false pass (docs/2026-07-14-parity-recall-residual-autodev/items/
// 001-pr-review.md, finding 1). This scanner never throws away a match — it
// returns every `path:line` hit it finds, so the caller asserts on the
// returned list rather than trusting a swallowed exception.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP_DIR_NAMES = new Set(['node_modules', '.git'])

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function readFileTextOrNull(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    // Unreadable (e.g. binary/permission-denied) — not a text match either way.
    return null
  }
}

function listFilesRecursive(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      return SKIP_DIR_NAMES.has(entry.name) ? [] : listFilesRecursive(fullPath)
    }
    return entry.isFile() ? [fullPath] : []
  })
}

// Non-global/non-sticky variant of `pattern`, so a single RegExp instance can
// be reused with `.test()` across many lines without stateful `lastIndex` bugs.
function statelessTester(pattern) {
  return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
}

/**
 * Scan every file under each of `dirs` for lines matching `pattern`.
 * Directories that do not exist are skipped (never an error) — only
 * directories that DO exist and DO get scanned can contribute to the result.
 * An empty return value means "definitively zero matches across every
 * directory that exists", never "the scan didn't run."
 *
 * @param {string[]} dirs  Absolute directory paths to scan.
 * @param {RegExp} pattern  Matched per line via a stateless `.test()`.
 * @param {string} [relativeTo]  Base path matches are reported relative to (defaults to cwd).
 * @returns {string[]} `"relPath:lineNumber: line"` for every match found.
 */
export function scanForForbiddenRefs(dirs, pattern, relativeTo = process.cwd()) {
  const tester = statelessTester(pattern)
  const matches = []
  for (const dir of dirs) {
    if (!isDirectory(dir)) continue
    for (const file of listFilesRecursive(dir)) {
      const content = readFileTextOrNull(file)
      if (content === null) continue
      content.split('\n').forEach((line, index) => {
        if (tester.test(line)) {
          matches.push(`${relative(relativeTo, file)}:${index + 1}: ${line.trim()}`)
        }
      })
    }
  }
  return matches
}
