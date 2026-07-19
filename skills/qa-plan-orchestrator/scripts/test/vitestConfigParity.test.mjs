// Root and skill-local Vitest must stay aligned (drift-remediation plan §3.3).
//
// This package installs no node_modules of its own, so a standalone
// `cd skills/qa-plan-orchestrator && npm test` resolves the ROOT vitest binary.
// Declaring a different major here therefore did not produce a different
// runtime — it produced a manifest that described a version which never ran,
// which is worse: the drift was invisible from either command's output.
//
// It also pins the setup files, because a setup file present in one config and
// absent from the other is the failure mode that actually bites — the two
// commands silently exercise different QPO behaviour (a suite inheriting live
// parity-map shards, or a default-on capability-fetch lane, in one run but not
// the other) while both report green.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const SKILL_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator')

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const readText = (p) => readFileSync(p, 'utf8')

// Major of a semver range like "^3.1.1" / "3.2.4" / "~4.0.0".
function majorOf(range) {
  const m = String(range).match(/(\d+)\./)
  return m ? Number(m[1]) : null
}

// Setup files are recorded relative to their own config, so compare basenames.
function setupBasenames(configSource) {
  const block = configSource.match(/setupFiles:\s*\[([\s\S]*?)\]/)
  if (!block) return []
  return [...block[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1].split('/').pop()).sort()
}

describe('root and skill-local Vitest alignment', () => {
  const rootPkg = readJson(join(REPO_ROOT, 'package.json'))
  const skillPkg = readJson(join(SKILL_ROOT, 'package.json'))

  it('declare the same Vitest major', () => {
    const rootMajor = majorOf(rootPkg.devDependencies.vitest)
    const skillMajor = majorOf(skillPkg.devDependencies.vitest)
    expect(skillMajor).toBe(rootMajor)
  })

  it('the declared major is the one that actually runs', () => {
    // The binary a standalone run resolves is the root install.
    const installed = readJson(join(REPO_ROOT, 'node_modules', 'vitest', 'package.json')).version
    expect(majorOf(skillPkg.devDependencies.vitest)).toBe(majorOf(installed))
  })

  it('the skill keeps its own test script so it can run standalone', () => {
    expect(skillPkg.scripts.test).toBe('vitest run')
  })

  it('both configs load the same setup files', () => {
    const rootSetup = setupBasenames(readText(join(REPO_ROOT, 'vitest.config.js')))
    const skillSetup = setupBasenames(readText(join(SKILL_ROOT, 'vitest.config.js')))
    expect(skillSetup).toEqual(rootSetup)
    // Non-vacuous: the isolation setup files really are in the list.
    expect(rootSetup).toContain('parity-map-isolation.mjs')
    expect(rootSetup).toContain('capability-fetch-isolation.mjs')
  })

  it('both configs cap worker threads identically', () => {
    const maxThreadsOf = (src) => src.match(/maxThreads:\s*(\d+)/)?.[1] ?? null
    const rootCap = maxThreadsOf(readText(join(REPO_ROOT, 'vitest.config.js')))
    const skillCap = maxThreadsOf(readText(join(SKILL_ROOT, 'vitest.config.js')))
    expect(skillCap).toBe(rootCap)
    expect(rootCap).not.toBeNull()
  })
})
