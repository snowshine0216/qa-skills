import { describe, it, expect, afterEach } from 'vitest'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveRepoRoot } from '../../lib/run-context/repoRoot.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

describe('resolveRepoRoot', () => {
  afterEach(() => {
    delete process.env.QA_STRATEGY_TEST_REPO_ROOT
  })

  it('returns the resolved env var path when QA_STRATEGY_TEST_REPO_ROOT is set', () => {
    process.env.QA_STRATEGY_TEST_REPO_ROOT = '/custom/repo'
    expect(resolveRepoRoot()).toBe(resolve('/custom/repo'))
  })

  it('returns the repo root relative to this file when env var is unset', () => {
    delete process.env.QA_STRATEGY_TEST_REPO_ROOT
    const result = resolveRepoRoot()
    // this test is 5 levels deep: run-context/ → test/ → scripts/ → qa-browser-test/ → skills/ → repo-root
    // repoRoot.mjs is also 5 levels deep: run-context/ → lib/ → scripts/ → qa-browser-test/ → skills/ → repo-root
    expect(result).toBe(resolve(MODULE_DIR, '../../../../..'))
  })

  it('resolves relative env var paths to absolute', () => {
    process.env.QA_STRATEGY_TEST_REPO_ROOT = 'relative/path'
    expect(resolve(resolveRepoRoot())).toBe(resolveRepoRoot())
  })
})
