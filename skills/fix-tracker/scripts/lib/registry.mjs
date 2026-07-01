// skills/fix-tracker/scripts/lib/registry.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { registryPath, stateFilePath, stateKey } from './paths.mjs'

// I/O: atomic JSON write (temp + rename)
function writeJsonAtomic(path, obj) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  renameSync(tmp, path)
}

export function loadRegistry(repoRoot) {
  const p = registryPath(repoRoot)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { entries: [] }
}

function keyOf(entry) {
  return entry.root_pr ? stateKey(entry.root_pr) : `queued:${entry.key}`
}

export function addEntry(repoRoot, entry) {
  const reg = loadRegistry(repoRoot)
  const k = keyOf(entry)
  const entries = [...reg.entries.filter((e) => keyOf(e) !== k), entry]
  const next = { entries }
  writeJsonAtomic(registryPath(repoRoot), next)
  return next
}

export function removeEntry(repoRoot, key) {
  const reg = loadRegistry(repoRoot)
  const next = { entries: reg.entries.filter((e) => keyOf(e) !== key && e.key !== key) }
  writeJsonAtomic(registryPath(repoRoot), next)
  return next
}

// Pure: add new JQL keys as Queued (awaiting-PR) entries, never mutating input
export function mergeJqlSeed(registry, keys, now) {
  const known = new Set(registry.entries.map((e) => e.key).filter(Boolean))
  const added = keys.filter((k) => !known.has(k))
    .map((k) => ({ key: k, root_pr: null, release_line: null, added_at: now, source: 'jql' }))
  return { entries: [...registry.entries, ...added] }
}

// Pure: promote a Queued entry once its root PR is discovered
export function promoteQueued(entry, rootPr) {
  return { ...entry, root_pr: rootPr }
}

// Pure: archive a Built fix older than archiveDays
export function shouldArchive(fix, now, archiveDays) {
  if (fix.column !== 'built' || !fix.resolved_at) return false
  const ageDays = (Date.parse(now) - Date.parse(fix.resolved_at)) / 86400_000
  return ageDays >= archiveDays
}

export function writeState(repoRoot, rootPr, state) {
  writeJsonAtomic(stateFilePath(repoRoot, rootPr), state)
}

export function readState(repoRoot, rootPr) {
  const p = stateFilePath(repoRoot, rootPr)
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
}
