import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const digestFile = filePath => createHash('sha256')
  .update(readFileSync(filePath))
  .digest('hex')

const listFiles = directory => {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? listFiles(path) : [path]
  })
}

export function inventoryKnowledgeRoot(repoRoot, relativeRoot) {
  const absoluteRoot = resolve(repoRoot, relativeRoot)
  return Object.fromEntries(listFiles(absoluteRoot)
    .filter(path => path.endsWith('.md'))
    .map(path => [relative(repoRoot, path), digestFile(path)]))
}

export function assessKnowledgeRootMigration({ entries, legacyInventory, canonicalInventory }) {
  const missingCanonical = entries
    .filter(entry => !canonicalInventory[entry.canonical_path])
    .map(entry => entry.canonical_path)
  const digestMismatches = entries.flatMap(entry => {
    const actual = canonicalInventory[entry.canonical_path]
    if (!actual || actual === entry.expected_sha256) return []
    return [{
      path: entry.canonical_path,
      expected_sha256: entry.expected_sha256,
      actual_sha256: actual,
    }]
  })
  const legacyRemaining = Object.keys(legacyInventory).sort()
  return {
    valid: missingCanonical.length === 0
      && digestMismatches.length === 0
      && legacyRemaining.length === 0,
    checked: entries.length,
    missing_canonical: missingCanonical,
    digest_mismatches: digestMismatches,
    legacy_remaining: legacyRemaining,
  }
}

export function verifyKnowledgeRoot(repoRoot, manifest) {
  return assessKnowledgeRootMigration({
    entries: manifest.entries,
    legacyInventory: inventoryKnowledgeRoot(repoRoot, manifest.legacy_root),
    canonicalInventory: inventoryKnowledgeRoot(repoRoot, manifest.canonical_root),
  })
}
