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

// Vitest 4's worker-pool policy for a config's source text (#374 Task 1.2). The
// legacy Vitest 3 `poolOptions.threads.maxThreads` knob is what the flaky
// worker-RPC error ("[vitest-worker]: Timeout calling 'onTaskUpdate'") was
// running under; the migration target is a top-level `maxWorkers`, with no
// `poolOptions` and no `dangerouslyIgnoreUnhandledErrors` escape hatch.
function readVitestPolicy(configSource) {
  const maxWorkersMatch = configSource.match(/\bmaxWorkers:\s*(\d+)/)
  return {
    maxWorkers: maxWorkersMatch ? Number(maxWorkersMatch[1]) : null,
    hasPoolOptions: /\bpoolOptions\s*:/.test(configSource),
    ignoresUnhandledErrors: /\bdangerouslyIgnoreUnhandledErrors\s*:/.test(configSource),
  }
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

  // Retargeted from the Vitest 3 `maxThreads` key to Vitest 4's `maxWorkers`
  // (#374 Task 2). The assertion is unchanged in strength and intent — all
  // three configs must declare the SAME worker cap, and non-vacuously — but
  // the key it reads had to move with the pool migration: `maxThreads` only
  // ever existed inside `poolOptions`, which the sibling policy tests below
  // now forbid, so a `maxThreads` probe could not be satisfied and asserted
  // non-null at the same time. Widened to include qa-plan-gap-miner (#374
  // Task 2 follow-up): it also spawns subprocess-heavy tests and was the one
  // config left uncapped, with no guard noticing.
  it('root, orchestrator, and gap-miner configs cap workers identically', () => {
    const maxWorkersOf = (src) => src.match(/\bmaxWorkers:\s*(\d+)/)?.[1] ?? null
    const rootCap = maxWorkersOf(readText(join(REPO_ROOT, 'vitest.config.js')))
    const skillCap = maxWorkersOf(readText(join(SKILL_ROOT, 'vitest.config.js')))
    const gapMinerCap = maxWorkersOf(
      readText(join(REPO_ROOT, 'skills', 'qa-plan-gap-miner', 'vitest.config.js'))
    )
    expect(skillCap).toBe(rootCap)
    expect(gapMinerCap).toBe(rootCap)
    expect(rootCap).not.toBeNull()
  })

  it('root and orchestrator configs declare Vitest 4 maxWorkers, not legacy pool options', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const orchestratorConfig = readText(join(SKILL_ROOT, 'vitest.config.js'))
    const expectedPolicy = { maxWorkers: 6, hasPoolOptions: false, ignoresUnhandledErrors: false }

    expect(readVitestPolicy(rootConfig)).toEqual(expectedPolicy)
    expect(readVitestPolicy(orchestratorConfig)).toEqual(expectedPolicy)
  })

  it('neither config declares poolOptions or dangerouslyIgnoreUnhandledErrors', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const orchestratorConfig = readText(join(SKILL_ROOT, 'vitest.config.js'))

    for (const configSource of [rootConfig, orchestratorConfig]) {
      expect(configSource).not.toMatch(/\bpoolOptions\s*:/)
      expect(configSource).not.toMatch(/\bdangerouslyIgnoreUnhandledErrors\s*:/)
    }
  })

  it('root pins the exact Vitest 4.1.10 release', () => {
    expect(rootPkg.devDependencies.vitest).toBe('4.1.10')
  })

  it('orchestrator and gap-miner pin the same exact Vitest release as root', () => {
    const gapMinerPkg = readJson(join(REPO_ROOT, 'skills', 'qa-plan-gap-miner', 'package.json'))
    expect(skillPkg.devDependencies.vitest).toBe('4.1.10')
    expect(gapMinerPkg.dependencies.vitest).toBe('4.1.10')
  })
})
