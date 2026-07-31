// I/O at edge: recursively list ordinary files under a qa-artifact-map output
// folder. Excludes OS/Office noise and this skill's own artifacts so
// re-running the skill never classifies its own prior output or state.
import { readdir, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

const DS_STORE = '.DS_Store'
const RUN_STATE_SIDECAR = '.qa-artifact-map-run.json'
// Task 4: the summarizer subagent's completed narrative JSON, read back by
// runPhase.mjs's second pass (scripts/lib/runState.mjs / dispatchSummarizer.mjs).
// Excluded here for the same reason as RUN_STATE_SIDECAR above — re-running the
// skill must never classify its own prior state as an "unclassified" artifact.
const NARRATIVE_SIDECAR = '.qa-artifact-map-narrative.json'
const EXCEL_LOCK_FILE_RE = /^~\$.*\.xlsx$/
const SELF_OUTPUT_XLSX_RE = /^artifact_map_.*\.xlsx$/
const SELF_OUTPUT_TMP_RE = /^artifact_map_.*\.xlsx\.\d+\.[a-z0-9]+\.tmp$/i
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/

const isAtomicSidecarTemp = (fileName, sidecar) => (
  fileName.startsWith(`${sidecar}.`) && fileName.endsWith('.tmp')
)

function isExcluded(relPath, fileName) {
  if (fileName === DS_STORE) return true
  if (fileName === RUN_STATE_SIDECAR) return true
  if (fileName === NARRATIVE_SIDECAR) return true
  if (isAtomicSidecarTemp(fileName, RUN_STATE_SIDECAR)) return true
  if (isAtomicSidecarTemp(fileName, NARRATIVE_SIDECAR)) return true
  if (EXCEL_LOCK_FILE_RE.test(fileName)) return true
  const isFolderRoot = dirname(relPath) === '.'
  if (isFolderRoot && SELF_OUTPUT_XLSX_RE.test(fileName)) return true
  if (isFolderRoot && SELF_OUTPUT_TMP_RE.test(fileName)) return true
  return false
}

function entryPath(outputFolderAbsPath, entry) {
  const parentDir = entry.parentPath ?? entry.path
  const absPath = join(parentDir, entry.name)
  return { absPath, relPath: relative(outputFolderAbsPath, absPath) }
}

async function toFileRow(absPath, relPath) {
  const stats = await stat(absPath)
  return {
    relPath,
    absPath,
    size: stats.size,
    mtimeIso: stats.mtime.toISOString(),
  }
}

export async function walkOutputFolder(outputFolderAbsPath) {
  const entries = await readdir(outputFolderAbsPath, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => ({ entry, ...entryPath(outputFolderAbsPath, entry) }))
  const unsafe = files.find(({ relPath }) => CONTROL_CHARS_RE.test(relPath))
  if (unsafe) throw new Error(`Artifact path contains a control character: ${JSON.stringify(unsafe.relPath)}`)
  const included = files.filter(({ entry, relPath }) => !isExcluded(relPath, entry.name))
  const rows = await Promise.all(included.map(({ absPath, relPath }) => toFileRow(absPath, relPath)))
  return rows
    .sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0))
}
