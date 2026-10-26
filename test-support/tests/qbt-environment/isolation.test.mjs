import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { loadDotenv } from '../../../lib/env.mjs'
import { isolateQbtEnvironment, isQbtTestCandidate, isQbtTestPath } from '../../qbt-environment/isolation.mjs'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const qbtPath = join(repoRoot, 'skills/qa-browser-test/scripts/test/batch/authenticationReceipt.test.mjs')
const cleanups = []
afterEach(() => {
  cleanups.splice(0).reverse().forEach((cleanup) => cleanup())
  vi.unstubAllEnvs()
})

function externalRoot() {
  const root = mkdtempSync(join(tmpdir(), 'qbt-poison-fixture-'))
  writeFileSync(join(root, '.env'), 'QBT_SYNTHETIC_POISON=external-only\n')
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  return root
}

it('recognizes QBT candidates without resolving the checkout root', () => {
  expect(isQbtTestCandidate(qbtPath)).toBe(true)
  expect(isQbtTestCandidate(join(repoRoot, '../foreign/skills/qa-browser-test/x.test.mjs'))).toBe(true)
  for (const path of [undefined, 'skills/qa-browser-test/x.test.mjs',
    join(repoRoot, 'tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs'),
    join(repoRoot, 'skills/qa-browser-test-other/x.test.mjs'),
    join(repoRoot, 'skills/qa-browser-test/../other/x.test.mjs')]) {
    expect(isQbtTestCandidate(path)).toBe(false)
  }
})

it('scopes only descendants of this checkout QBT directory', () => {
  expect(isQbtTestPath(qbtPath, repoRoot)).toBe(true)
  for (const path of [undefined, join(repoRoot, 'lib/tests/env.test.mjs'),
    join(repoRoot, 'skills/qa-browser-test-other/x.test.mjs'),
    join(repoRoot, 'skills/qa-browser-test/../other/x.test.mjs'),
    join(repoRoot, '../foreign/skills/qa-browser-test/x.test.mjs')]) {
    expect(isQbtTestPath(path, repoRoot)).toBe(false)
  }
})

it('blocks inherited external dotenv and global fallback with an explicit empty fixture file', () => {
  const poisonedRoot = externalRoot()
  vi.stubEnv('QA_SKILLS_MAIN_ROOT', poisonedRoot)
  vi.stubEnv('QA_SKILLS_HOME', poisonedRoot)
  const cleanup = isolateQbtEnvironment({ testPath: qbtPath, repoRoot })
  cleanups.push(cleanup)
  expect(process.env.QA_SKILLS_MAIN_ROOT).not.toBe(poisonedRoot)
  expect(readFileSync(join(process.env.QA_SKILLS_MAIN_ROOT, '.env'), 'utf8')).toBe('')
  expect(loadDotenv()).toEqual({})
  expect(process.env.QA_SKILLS_HOME).toBe(poisonedRoot)
})

it('leaves non-QBT roots and dotenv semantics unchanged', () => {
  const root = externalRoot()
  const env = { QA_SKILLS_MAIN_ROOT: root }
  const cleanup = isolateQbtEnvironment({ testPath: join(repoRoot, 'lib/tests/env.test.mjs'), repoRoot, env })
  expect(env).toEqual({ QA_SKILLS_MAIN_ROOT: root })
  expect(loadDotenv('.env', { root: env.QA_SKILLS_MAIN_ROOT })).toEqual({ QBT_SYNTHETIC_POISON: 'external-only' })
  cleanup()
  expect(existsSync(root)).toBe(true)
})

it('allows a later explicit fixture override and restores the original root on cleanup', () => {
  const root = externalRoot()
  const env = { QA_SKILLS_MAIN_ROOT: root }
  const cleanup = isolateQbtEnvironment({ testPath: qbtPath, repoRoot, env })
  const isolatedRoot = env.QA_SKILLS_MAIN_ROOT
  env.QA_SKILLS_MAIN_ROOT = root
  expect(loadDotenv('.env', { root: env.QA_SKILLS_MAIN_ROOT })).toEqual({ QBT_SYNTHETIC_POISON: 'external-only' })
  cleanup()
  expect(env.QA_SKILLS_MAIN_ROOT).toBe(root)
  expect(existsSync(isolatedRoot)).toBe(false)
  expect(existsSync(root)).toBe(true)
})

it('restores an originally absent root without changing explicit credentials', () => {
  const env = { QA_LANE_1_PASS: 'synthetic-explicit-value' }
  const cleanup = isolateQbtEnvironment({ testPath: qbtPath, repoRoot, env })
  const isolatedRoot = env.QA_SKILLS_MAIN_ROOT
  expect(env.QA_LANE_1_PASS).toBe('synthetic-explicit-value')
  cleanup()
  expect(env).toEqual({ QA_LANE_1_PASS: 'synthetic-explicit-value' })
  expect(existsSync(isolatedRoot)).toBe(false)
})
