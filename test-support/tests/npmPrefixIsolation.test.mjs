// Regression guard for the invocation defect that made the root and
// package-local test commands disagree (drift-remediation plan §3.3).
//
// `npm test --prefix <dir>` exports `npm_config_prefix`. nvm refuses to load
// when it is set (exit 11), and every skill entrypoint sources nvm as the final
// command of an `&&` list under `set -Eeuo pipefail` — so the script exited 11
// before running. The identical suites therefore passed from the package
// directory and failed from the repository root.
//
// This pins BOTH halves: that the harness scrubs the variable, and that an
// nvm-sourcing entrypoint really does die when it is present (so the guard can
// never quietly become vacuous).

import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')

describe('npm_config_prefix isolation', () => {
  it('is absent from the test process env, whichever npm invocation started the run', () => {
    expect(process.env.npm_config_prefix).toBeUndefined()
  })

  it('run.sh --help succeeds with the inherited (scrubbed) env', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Usage:')
  })

  it('non-vacuous: the same command fails when npm_config_prefix is reintroduced', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_prefix: REPO_ROOT },
    })
    // nvm's incompatibility exit code, propagated by `set -Eeuo pipefail`.
    expect(r.status).toBe(11)
    expect(`${r.stderr}`).toMatch(/npm_config_prefix/)
  })
})
