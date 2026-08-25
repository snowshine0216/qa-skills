import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const CONFIG_PATHS = [
  'vitest.config.js',
  'skills/qa-plan-orchestrator/vitest.config.js',
  'skills/qa-plan-gap-miner/vitest.config.js',
]

const readConfig = (path) => readFileSync(join(REPO_ROOT, path), 'utf8')

function excludeEntries(configSource) {
  const block = configSource.match(/exclude:\s*\[([\s\S]*?)\]/)?.[1] ?? ''
  return [...block.matchAll(/^\s*['"]([^'"]+)['"],?$/gm)].map((entry) => entry[1])
}

function maxWorkers(configSource) {
  return Number(configSource.match(/\bmaxWorkers:\s*(\d+)/)?.[1] ?? NaN)
}

function vitestPolicy(configSource) {
  return {
    maxWorkers: maxWorkers(configSource),
    hasPoolOptions: /\bpoolOptions\s*:/.test(configSource),
    ignoresUnhandledErrors: /\bdangerouslyIgnoreUnhandledErrors\s*:/.test(configSource),
  }
}

it('excludes preserved output worktrees from root discovery', () => {
  expect(excludeEntries(readConfig(CONFIG_PATHS[0]))).toContain('output/**')
})

it('retires only the signed historical adapter and points to StageTrust', () => {
  const rootConfig = readConfig(CONFIG_PATHS[0])
  const excluded = excludeEntries(rootConfig)
  expect(excluded).toContain('skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs')
  expect(excluded).not.toContain('skills/customer-defect-triage/scripts/test/stageTrust/**')
  expect(rootConfig).toMatch(/StageTrust/)
})

it('leaves the customer-defect-triage browser suite to Playwright alone', () => {
  const excluded = excludeEntries(readConfig(CONFIG_PATHS[0]))
  expect(excluded).toContain('skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs')
  expect(excluded).not.toContain('**/*.spec.mjs')
})

it('serializes the aggregate suite while retaining standalone skill caps', () => {
  expect(CONFIG_PATHS.map((path) => maxWorkers(readConfig(path)))).toEqual([1, 6, 6])
})

it('uses Vitest 4 worker policy without legacy escape hatches', () => {
  expect(vitestPolicy(readConfig(CONFIG_PATHS[0]))).toEqual({
    maxWorkers: 1,
    hasPoolOptions: false,
    ignoresUnhandledErrors: false,
  })
  expect(vitestPolicy(readConfig(CONFIG_PATHS[1]))).toEqual({
    maxWorkers: 6,
    hasPoolOptions: false,
    ignoresUnhandledErrors: false,
  })
})

it('declares no legacy pool options or ignored unhandled errors', () => {
  for (const path of CONFIG_PATHS.slice(0, 2)) {
    expect(readConfig(path)).not.toMatch(/\b(?:poolOptions|dangerouslyIgnoreUnhandledErrors)\s*:/)
  }
})

it('refuses a stray it.only under every config', () => {
  for (const path of CONFIG_PATHS) expect(readConfig(path)).toMatch(/allowOnly:\s*false/)
})
