// Root and skill-local Vitest must stay aligned (drift-remediation plan §3.3).
//
// This file USED to assert that the sub-packages install no node_modules of
// their own and therefore always resolve the ROOT vitest binary. That premise is
// now false: both skills/qa-plan-orchestrator/node_modules/.bin/vitest and
// skills/qa-plan-gap-miner/node_modules/.bin/vitest exist. Reading root's
// installed version to validate a sub-package's declared range therefore checked
// a binary that sub-package never runs, and sub-package drift was unguarded —
// green today only because all three happen to be on the same release.
// `resolveInstalledVitest` below resolves what each package ACTUALLY loads: its
// own install when it has one, the root hoisted install otherwise.
//
// It also pins the setup files, because a setup file present in one config and
// absent from the other is the failure mode that actually bites — the two
// commands silently exercise different QPO behaviour (a suite inheriting live
// parity-map shards, or a default-on capability-fetch lane, in one run but not
// the other) while both report green.

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const SKILL_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator')

const GAP_MINER_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-gap-miner')

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

// The vitest a run started from `pkgRoot` actually loads. Node resolves
// node_modules from the nearest directory upward, so a sub-package WITH its own
// install runs that one and never sees root's.
function resolveInstalledVitest(pkgRoot) {
  const local = join(pkgRoot, 'node_modules', 'vitest', 'package.json')
  if (existsSync(local)) return { version: readJson(local).version, source: 'local' }
  const root = join(REPO_ROOT, 'node_modules', 'vitest', 'package.json')
  return { version: readJson(root).version, source: 'root' }
}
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
// legacy Vitest 3 per-pool thread cap (nested under `poolOptions`) is what the
// flaky worker-RPC error ("[vitest-worker]: Timeout calling 'onTaskUpdate'") was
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

  it('the declared major is the one that actually runs, per package', () => {
    // Each package is checked against the install IT resolves, not root's.
    expect(majorOf(skillPkg.devDependencies.vitest))
      .toBe(majorOf(resolveInstalledVitest(SKILL_ROOT).version))
    const gapMinerPkg = readJson(join(GAP_MINER_ROOT, 'package.json'))
    expect(majorOf(gapMinerPkg.dependencies.vitest))
      .toBe(majorOf(resolveInstalledVitest(GAP_MINER_ROOT).version))
  })

  // The guard that the old root-only read could not provide: where a sub-package
  // HAS its own node_modules, that install is what must match the pin. A
  // sub-package install drifting off the pinned release is exactly the invisible
  // drift this file exists to catch, and it was unguarded.
  it('every sub-package install matches the pinned release exactly', () => {
    for (const pkgRoot of [SKILL_ROOT, GAP_MINER_ROOT]) {
      const resolved = resolveInstalledVitest(pkgRoot)
      expect(resolved.version).toBe(rootPkg.devDependencies.vitest)
    }
  })

  it('resolves a sub-package own-install ahead of the root install', () => {
    // Non-vacuous: if these sub-packages ever stop installing their own vitest
    // the assertion above silently falls back to root, so assert the source too.
    for (const pkgRoot of [SKILL_ROOT, GAP_MINER_ROOT]) {
      const localPath = join(pkgRoot, 'node_modules', 'vitest', 'package.json')
      if (!existsSync(localPath)) continue
      expect(resolveInstalledVitest(pkgRoot).source).toBe('local')
      expect(resolveInstalledVitest(pkgRoot).version).toBe(readJson(localPath).version)
    }
  })

  it('the skill keeps its own test script so it can run standalone', () => {
    expect(skillPkg.scripts.test).toBe('vitest run')
  })

  // I5: this compared root vs orchestrator ONLY, and gap-miner genuinely diverged
  // (3 setup files, missing dispatch-credentials.mjs). Root's `exclude` does not
  // exclude gap-miner, so gap-miner's tests run under BOTH configs — twice, under
  // different setup — which is precisely the dual-behaviour failure this file's
  // own header warns about. All three configs are compared now.
  it('all three configs load the same setup files', () => {
    const rootSetup = setupBasenames(readText(join(REPO_ROOT, 'vitest.config.js')))
    const skillSetup = setupBasenames(readText(join(SKILL_ROOT, 'vitest.config.js')))
    const gapMinerSetup = setupBasenames(readText(join(GAP_MINER_ROOT, 'vitest.config.js')))
    expect(skillSetup).toEqual(rootSetup)
    expect(gapMinerSetup).toEqual(rootSetup)
    // Non-vacuous: the isolation setup files really are in the list.
    expect(rootSetup).toContain('parity-map-isolation.mjs')
    expect(rootSetup).toContain('capability-fetch-isolation.mjs')
    expect(rootSetup).toContain('dispatch-credentials.mjs')
  })

  // Root does not exclude the sub-skills, so their suites are collected by the root
  // run too. That is what makes setup-file parity load-bearing rather than tidiness.
  it('root does not exclude the sub-skills, so their tests really do run under both configs', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const excludeBlock = rootConfig.match(/exclude:\s*\[([\s\S]*?)\]/)?.[1] ?? ''
    expect(excludeBlock).not.toMatch(/qa-plan-gap-miner/)
    expect(excludeBlock).not.toMatch(/qa-plan-orchestrator/)
  })

  it('root excludes preserved output worktrees from source-test discovery', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const excludeBlock = rootConfig.match(/exclude:\s*\[([\s\S]*?)\]/)?.[1] ?? ''
    expect(excludeBlock).toMatch(/['"]output\/\*\*['"]/)
  })

  it('root retires the signed historical stage-promotion adapter but retains its StageTrust successor', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const excludeBlock = rootConfig.match(/exclude:\s*\[([\s\S]*?)\]/)?.[1] ?? ''
    const excludeEntries = [...excludeBlock.matchAll(/^\s*['"]([^'"]+)['"],?$/gm)].map((entry) => entry[1])

    expect(excludeEntries).toContain('skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs')
    expect(excludeEntries).not.toContain('skills/customer-defect-triage/scripts/test/stageTrust/**')
    expect(rootConfig).toMatch(/StageTrust/)
  })

  // The root config collects the aggregate default suite, so it needs a lower
  // cap than standalone skill runs to avoid concurrent subprocess contention.
  it('root uses a reduced worker cap while standalone skills retain their local caps', () => {
    const maxWorkersOf = (src) => src.match(/\bmaxWorkers:\s*(\d+)/)?.[1] ?? null
    const rootCap = maxWorkersOf(readText(join(REPO_ROOT, 'vitest.config.js')))
    const skillCap = maxWorkersOf(readText(join(SKILL_ROOT, 'vitest.config.js')))
    const gapMinerCap = maxWorkersOf(
      readText(join(REPO_ROOT, 'skills', 'qa-plan-gap-miner', 'vitest.config.js'))
    )
    expect(rootCap).toBe('4')
    expect(skillCap).toBe('6')
    expect(gapMinerCap).toBe('6')
  })

  it('root and orchestrator configs declare Vitest 4 maxWorkers, not legacy pool options', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const orchestratorConfig = readText(join(SKILL_ROOT, 'vitest.config.js'))
    const rootPolicy = { maxWorkers: 4, hasPoolOptions: false, ignoresUnhandledErrors: false }
    const standalonePolicy = { maxWorkers: 6, hasPoolOptions: false, ignoresUnhandledErrors: false }

    expect(readVitestPolicy(rootConfig)).toEqual(rootPolicy)
    expect(readVitestPolicy(orchestratorConfig)).toEqual(standalonePolicy)
  })

  it('neither config declares poolOptions or dangerouslyIgnoreUnhandledErrors', () => {
    const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
    const orchestratorConfig = readText(join(SKILL_ROOT, 'vitest.config.js'))

    for (const configSource of [rootConfig, orchestratorConfig]) {
      expect(configSource).not.toMatch(/\bpoolOptions\s*:/)
      expect(configSource).not.toMatch(/\bdangerouslyIgnoreUnhandledErrors\s*:/)
    }
  })

  // M1: allowOnly defaults to !isCI, and this repo has no CI, so every run is a
  // "local" run where a stray `it.only` silently narrows the suite to one test and
  // still exits 0. Zero `.only` usage today — this is preventive, and it has to be
  // in all three configs or the gap just moves to whichever one omits it.
  it('all three configs refuse a stray it.only', () => {
    for (const config of ['vitest.config.js', 'skills/qa-plan-orchestrator/vitest.config.js', 'skills/qa-plan-gap-miner/vitest.config.js']) {
      expect(readText(join(REPO_ROOT, config))).toMatch(/allowOnly:\s*false/)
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
