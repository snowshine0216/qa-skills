// skills/fix-tracker/scripts/lib/paths.mjs
import { join } from 'node:path'

// B4: owner/repo components feed straight into a filesystem path
// (stateFilePath -> join(outputDir, 'state', ...)). Only allow a safe charset —
// no `..`, no path separators of any kind.
const SAFE_COMPONENT = /^[A-Za-z0-9._-]+$/

function assertSafeComponent(name, value) {
  if (typeof value !== 'string' || value === '' || value.includes('..') || !SAFE_COMPONENT.test(value)) {
    throw new Error(`invalid ${name} for stateKey: ${JSON.stringify(value)}`)
  }
}

function assertPositiveInteger(value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`invalid number for stateKey: ${JSON.stringify(value)}`)
  }
}

// Pure: state-file key for a root PR — owner__repo__number
export function stateKey({ owner, repo, number }) {
  assertSafeComponent('owner', owner)
  assertSafeComponent('repo', repo)
  assertPositiveInteger(number)
  return `${owner}__${repo}__${number}`
}

// Pure: runtime output root
export function outputDir(repoRoot) {
  return join(repoRoot, 'output', 'fix-tracker')
}

export function stateFilePath(repoRoot, pr) {
  return join(outputDir(repoRoot), 'state', `${stateKey(pr)}.json`)
}

export function registryPath(repoRoot) {
  return join(outputDir(repoRoot), 'registry.json')
}

export function snapshotPath(repoRoot) {
  return join(outputDir(repoRoot), 'snapshot.json')
}
