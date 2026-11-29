// readExploreRuns: <output>/qa-test-explore/<key>/<runId>/ → explore-run rows (SPEC-nft-feature-stage §2).
// I/O edge; read-only; size-capped (readCandidate); folders are walked without following symlinks. A folder
// counts as a run when it holds summary.json or a receipts/ session stamp (a canary or scratch folder has neither).
import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readCandidate } from '../shared/files.mjs'
import { buildExploreRunRow } from './exploreRun.mjs'

const entries = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => !e.isSymbolicLink())
  } catch {
    return []
  }
}
const subdirs = (dir) => entries(dir).filter((e) => e.isDirectory()).map((e) => e.name).sort()
const jsonFiles = (dir) => entries(dir).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort()
const isFile = (abs) => {
  try {
    return lstatSync(abs).isFile()
  } catch {
    return false
  }
}

// → { value, hash } | { missing: true } | { quarantine }.
const readJson = (abs, ref) => {
  if (!isFile(abs)) return { missing: true }
  try {
    const { text, hash } = readCandidate(abs)
    return { value: JSON.parse(text), hash }
  } catch (error) {
    const reason = /^CANDIDATE_/.test(error.message) ? error.message : error instanceof SyntaxError ? 'JSON_UNPARSEABLE' : 'UNREADABLE'
    return { quarantine: { ref, reason, detail: error instanceof SyntaxError ? error.message.split('\n')[0] : null } }
  }
}

const readStamps = (dir) => jsonFiles(join(dir, 'receipts')).map((name) => readJson(join(dir, 'receipts', name), name).value).filter(Boolean)

const readRun = (root, key, run, readAt) => {
  const dir = join(root, key, run)
  const ref = `qa-test-explore/${key}/${run}`
  const summary = readJson(join(dir, 'summary.json'), `${ref}/summary.json`)
  if (summary.quarantine) return { quarantine: [summary.quarantine] }
  const stamps = readStamps(dir)
  if (summary.missing && !stamps.length) return { skipped: true }
  const input = {
    key, run, summary: summary.value ?? null, stamps, triaged: isFile(join(dir, 'triage.json')),
    ref: summary.missing ? ref : `${ref}/summary.json`, hash: summary.hash ?? null, fallbackTime: lstatSync(dir).mtimeMs,
  }
  return { row: buildExploreRunRow(input, readAt) }
}

export const readExploreRuns = (root, readAt) => {
  const results = subdirs(root).flatMap((key) => subdirs(join(root, key)).map((run) => readRun(root, key, run, readAt)))
  const rows = results.map((r) => r.row).filter(Boolean)
  return {
    rows, quarantine: results.flatMap((r) => r.quarantine ?? []), itemsRead: rows.length,
    notes: { runFolders: results.length, skipped: results.filter((r) => r.skipped).length },
  }
}
