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
//
// #374 UPDATE: `--help` is no longer a valid non-vacuity probe. The usage heredoc
// is now answered ABOVE the nvm source, so `run.sh --help` never loads nvm and is
// immune to npm_config_prefix — which is precisely the point of that change, and
// which silently made this control vacuous until it failed here. The probe now
// uses a NON-help argument, the cheapest path that still reaches nvm. The new
// immunity is itself asserted below so the two properties cannot be confused.

import { describe, it, expect } from 'vitest'
import { spawnResilient } from '../spawnResilient.mjs'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')

describe('npm_config_prefix isolation', () => {
  it('is absent from the test process env, whichever npm invocation started the run', () => {
    expect(process.env.npm_config_prefix).toBeUndefined()
  })

  it('run.sh --help succeeds with the inherited (scrubbed) env', () => {
    const r = spawnResilient('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Usage:')
  })

  it('non-vacuous: an nvm-sourcing path still fails when npm_config_prefix is reintroduced', () => {
    // A non-help argument: rejected by the arg parser, which lives BELOW the nvm
    // source — so nvm is reached, and dies, before the rejection is ever printed.
    const r = spawnResilient('bash', [RUN_SH, '--not-a-real-flag'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_prefix: REPO_ROOT },
    })
    // nvm's incompatibility exit code, propagated by `set -Eeuo pipefail`.
    expect(r.status).toBe(11)
    expect(`${r.stderr}${r.stdout}`).toMatch(/npm_config_prefix/)
  })

  it('the same path exits non-11 once npm_config_prefix is absent (isolates the cause)', () => {
    // Without the variable the script gets past nvm and reaches the arg parser,
    // so exit 11 above is attributable to npm_config_prefix and nothing else.
    const r = spawnResilient('bash', [RUN_SH, '--not-a-real-flag'], { cwd: REPO_ROOT, encoding: 'utf8' })
    expect(r.status).not.toBe(11)
  })

  it('#374: --help is immune to npm_config_prefix because it never sources nvm', () => {
    const r = spawnResilient('bash', [RUN_SH, '--help'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_prefix: REPO_ROOT },
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Usage:')
  })
})
