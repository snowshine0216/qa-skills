/**
 * Integration test for Stage 1 (init) — verifies that `environment.json` is written in
 * the new multi-env schema when `QA_BROWSER_ENVS_JSON` is supplied, and that the CLI
 * end-to-end smoke (envParserCli → runStage init) produces a realistic BCIN-2681 shape.
 */

import { describe, it, expect } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStrategyTestRepoFixture } from './testHelpers.mjs'

// Both tests below call createStrategyTestRepoFixture() INSIDE the it() body. No gate
// models what that costs: the fixture is imported from another module, which is the
// IMPORTED-HELPER limit both spawn gates name, so the budgets below stay hand-derived.
//
// What it costs has changed. The FIRST call builds the template — 8 execs (git init,
// 3x git config, cp of bin AND lib, git add, git commit) — and the second gets a
// single `cp` clone of it. Those execs are now BOUNDED at SMALL_BINARY_TIMEOUT_MS
// inside the helper, so the budgets here are no longer covering an open-ended child;
// they are left where they are because the first test still pays the full build.
//
// Measured across 12 runs at 6x concurrency: 19.2s max for the first test, 32.6s for the
// end-to-end one. The end-to-end test already carried a hand-set 50000 and STILL failed
// twice at 44.5s, so that number was tight rather than wrong-in-kind.
const FIXTURE_TEST_BUDGET_MS = 90000
const FIXTURE_E2E_BUDGET_MS = 120000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const ENVPARSER_CLI = resolve(SCRIPT_DIR, '../lib/environment/envParserCli.mjs')
const NODE = process.execPath

// Clean the host env to avoid flakes from stray QA_* values.
function cleanEnv(extra = {}) {
  const cleaned = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('QA_')),
  )
  return { ...cleaned, ...extra }
}


describe('Stage 1 init — multi-env environment.json', () => {
  it('writes envs structure (without passwords) when QA_BROWSER_ENVS_JSON is provided', { timeout: FIXTURE_TEST_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'init-envs-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Step\n        - Verify\n')
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      const envs = {
        library: {
          urls: { default: 'https://lib.com/MicroStrategyLibrary' },
          users: {
            admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' },
            user2: { user: 'user2', pass_env: 'QA_LIBRARY_USER2_PASS' },
          },
        },
        webstation: {
          urls: { default: 'https://lib.com/MicroStrategyLibrary/apps/admin-modeling' },
          users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
        },
      }

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
        env: cleanEnv({
          RUN_ID: 'BCIN-2681-mock',
          QA_BROWSER_ENVS_JSON: JSON.stringify(envs),
          QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
          QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        }),
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      const envJsonPath = join(runDir, 'context', 'environment.json')
      expect(existsSync(envJsonPath)).toBe(true)
      const envJson = JSON.parse(readFileSync(envJsonPath, 'utf8'))
      expect(envJson.envs).toEqual(envs)
      expect(envJson.project).toBe('BCIN-2681-mock')

      // Critical: no password values leaked to disk
      const raw = readFileSync(envJsonPath, 'utf8')
      expect(raw).not.toContain('123456')
      // Legacy flat fields must not be present
      expect(envJson.url).toBeUndefined()
      expect(envJson.user).toBeUndefined()
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('end-to-end: envParserCli → runStage init produces the BCIN-2681 shape', { timeout: FIXTURE_E2E_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'init-e2e-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Step\n        - Verify\n')
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      // Step 1: run envParserCli to produce exports file
      const exportsPath = join(runDir, 'env.sh')
      const cliResult = spawnResilient(NODE, [
        ENVPARSER_CLI,
        '--library-url', 'https://tec.labs/MicroStrategyLibrary',
        '--library-user', 'admin=mstr1:libpass',
        '--library-user', 'user2=u2:pw2',
        '--webstation-url', 'https://tec.labs/MicroStrategyLibrary/apps/admin-modeling',
        '--shared-user', 'admin=mstr1:sharedpass',
        '--write-exports', exportsPath,
      ], { env: cleanEnv(), timeout: NODE_TIMEOUT_MS })
      expect(cliResult.status).toBe(0)

      // Step 2: parse the exports file to reconstruct an env map for the next spawnResilient
      const exportsText = readFileSync(exportsPath, 'utf8')
      const envAdd = {}
      for (const line of exportsText.split('\n')) {
        const m = line.match(/^export (\w+)='(.*)'$/)
        if (m) envAdd[m[1]] = m[2].replace(/'\\''/g, "'")
      }
      expect(envAdd.QA_BROWSER_ENVS_JSON).toBeTruthy()
      expect(envAdd.QA_LIBRARY_ADMIN_PASS).toBe('libpass')
      expect(envAdd.QA_LIBRARY_USER2_PASS).toBe('pw2')
      expect(envAdd.QA_WEBSTATION_ADMIN_PASS).toBe('sharedpass')

      // Step 3: run init with the parsed env
      const initResult = spawnResilient(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
        env: cleanEnv({
          ...envAdd,
          RUN_ID: 'BCIN-2681',
          QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
          QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        }),
        timeout: NODE_TIMEOUT_MS,
      })
      expect(initResult.status).toBe(0)

      const envJson = JSON.parse(readFileSync(join(runDir, 'context', 'environment.json'), 'utf8'))
      expect(envJson.envs.library.users.admin).toEqual({ user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' })
      expect(envJson.envs.library.users.user2.pass_env).toBe('QA_LIBRARY_USER2_PASS')
      expect(envJson.envs.webstation.users.admin.pass_env).toBe('QA_WEBSTATION_ADMIN_PASS')
      expect(envJson.envs.library.urls.default).toBe('https://tec.labs/MicroStrategyLibrary')

      // No leaked passwords on disk
      const raw = readFileSync(join(runDir, 'context', 'environment.json'), 'utf8')
      expect(raw).not.toContain('libpass')
      expect(raw).not.toContain('sharedpass')
      expect(raw).not.toContain('pw2')
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
