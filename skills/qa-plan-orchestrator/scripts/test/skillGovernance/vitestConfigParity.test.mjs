// Root and skill-local Vitest must stay aligned (drift-remediation plan §3.3).

import { expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const SKILL_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator')
const GAP_MINER_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-gap-miner')

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const readText = (path) => readFileSync(path, 'utf8')

function resolveInstalledVitest(packageRoot) {
  const local = join(packageRoot, 'node_modules', 'vitest', 'package.json')
  if (existsSync(local)) return { version: readJson(local).version, source: 'local' }
  const root = join(REPO_ROOT, 'node_modules', 'vitest', 'package.json')
  return { version: readJson(root).version, source: 'root' }
}

function majorOf(range) {
  const match = String(range).match(/(\d+)\./)
  return match ? Number(match[1]) : null
}

function setupBasenames(configSource) {
  const block = configSource.match(/setupFiles:\s*\[([\s\S]*?)\]/)
  if (!block) return []
  return [...block[1].matchAll(/['"]([^'"]+)['"]/g)]
    .map((match) => match[1].split('/').pop())
    .sort()
}

const rootPackage = readJson(join(REPO_ROOT, 'package.json'))
const skillPackage = readJson(join(SKILL_ROOT, 'package.json'))

it('declares the same Vitest major in root and orchestrator', () => {
  expect(majorOf(skillPackage.devDependencies.vitest))
    .toBe(majorOf(rootPackage.devDependencies.vitest))
})

it('runs the declared Vitest major in each package', () => {
  expect(majorOf(skillPackage.devDependencies.vitest))
    .toBe(majorOf(resolveInstalledVitest(SKILL_ROOT).version))
  const gapMinerPackage = readJson(join(GAP_MINER_ROOT, 'package.json'))
  expect(majorOf(gapMinerPackage.dependencies.vitest))
    .toBe(majorOf(resolveInstalledVitest(GAP_MINER_ROOT).version))
})

it('matches every sub-package install to the pinned release', () => {
  for (const packageRoot of [SKILL_ROOT, GAP_MINER_ROOT]) {
    expect(resolveInstalledVitest(packageRoot).version)
      .toBe(rootPackage.devDependencies.vitest)
  }
})

it('resolves a sub-package install ahead of the root install', () => {
  for (const packageRoot of [SKILL_ROOT, GAP_MINER_ROOT]) {
    const local = join(packageRoot, 'node_modules', 'vitest', 'package.json')
    if (!existsSync(local)) continue
    expect(resolveInstalledVitest(packageRoot)).toEqual({
      version: readJson(local).version,
      source: 'local',
    })
  }
})

it('keeps the orchestrator test script runnable standalone', () => {
  expect(skillPackage.scripts.test).toBe('vitest run')
})

it('loads the same setup files in all three configs', () => {
  const rootSetup = setupBasenames(readText(join(REPO_ROOT, 'vitest.config.js')))
  const skillSetup = setupBasenames(readText(join(SKILL_ROOT, 'vitest.config.js')))
  const gapMinerSetup = setupBasenames(readText(join(GAP_MINER_ROOT, 'vitest.config.js')))
  expect(skillSetup).toEqual(rootSetup)
  expect(gapMinerSetup).toEqual(rootSetup)
  expect(rootSetup).toEqual(expect.arrayContaining([
    'parity-map-isolation.mjs',
    'capability-fetch-isolation.mjs',
    'dispatch-credentials.mjs',
  ]))
})

it('collects the sub-skill tests under both root and local configs', () => {
  const rootConfig = readText(join(REPO_ROOT, 'vitest.config.js'))
  const excludeBlock = rootConfig.match(/exclude:\s*\[([\s\S]*?)\]/)?.[1] ?? ''
  expect(excludeBlock).not.toMatch(/qa-plan-gap-miner/)
  expect(excludeBlock).not.toMatch(/qa-plan-orchestrator/)
})

it('pins root to the exact Vitest 4.1.10 release', () => {
  expect(rootPackage.devDependencies.vitest).toBe('4.1.10')
})

it('pins orchestrator and gap-miner to the root release', () => {
  const gapMinerPackage = readJson(join(GAP_MINER_ROOT, 'package.json'))
  expect(skillPackage.devDependencies.vitest).toBe('4.1.10')
  expect(gapMinerPackage.dependencies.vitest).toBe('4.1.10')
})
