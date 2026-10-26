import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

// Root-free prefilter for global setup; exact checkout ownership is checked below.
export function isQbtTestCandidate(testPath) {
  if (typeof testPath !== 'string' || !isAbsolute(testPath)) return false
  return resolve(testPath).includes(`${sep}skills${sep}qa-browser-test${sep}`)
}

// Pure checkout-local scope: similarly named skills and foreign checkouts do not match.
export function isQbtTestPath(testPath, repoRoot) {
  if (typeof testPath !== 'string' || !isAbsolute(testPath)) return false
  const scopedRoot = resolve(repoRoot, 'skills', 'qa-browser-test')
  const path = relative(scopedRoot, testPath)
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

// Test-only I/O boundary. Each QBT file owns a disposable configuration root;
// an existing empty .env prevents lib/env's global-home fallback as well.
// The fixture policy replaces the inherited root before collection, permits
// later per-test overrides, and removes only the temporary directory it owns.
export function isolateQbtEnvironment({ testPath, repoRoot, env = process.env }) {
  if (!isQbtTestPath(testPath, repoRoot)) return () => {}
  const originalRoot = env.QA_SKILLS_MAIN_ROOT
  const root = mkdtempSync(join(tmpdir(), 'qbt-test-environment-'))
  writeFileSync(join(root, '.env'), '')
  env.QA_SKILLS_MAIN_ROOT = root
  return () => {
    if (originalRoot === undefined) delete env.QA_SKILLS_MAIN_ROOT
    else env.QA_SKILLS_MAIN_ROOT = originalRoot
    rmSync(root, { recursive: true, force: true })
  }
}
