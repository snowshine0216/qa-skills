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
//
// nodeRuntime UPDATE: the same thing happened a second time, for a better reason,
// and the lesson is that "the cheapest path that reaches nvm" is not a stable
// notion. `lib/bash/nodeRuntime.sh`'s `load_node_runtime` now sources nvm only as
// a FALLBACK — when PATH carries no node satisfying `.nvmrc` — because the source
// costs ~9s of wall clock and buys nothing when a good node is already there. On a
// developer machine that fallback is never taken, so a NON-help argument stopped
// reaching nvm too, and this control went vacuous again.
//
// So the probe no longer tries to find a path that happens to reach nvm. It FORCES
// the fallback with an unsatisfiable `.nvmrc` floor, which is deterministic on any
// host regardless of what node is installed — a control that depends on the host's
// node version is a control that will quietly stop controlling. The hazard itself
// is unchanged and still real: whenever the fallback IS taken (CI, cron, a
// dispatched subagent, a machine with old or no node), nvm refuses to load under
// npm_config_prefix and the entrypoint must die loudly rather than continue.

import { describe, it, expect } from 'vitest'
import { spawnResilient } from '../spawnResilient.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')

// No released node satisfies a floor of 999, so `load_node_runtime` must take its
// nvm fallback. NODE_RUNTIME_NVMRC is the helper's documented test seam.
const IMPOSSIBLE_NVMRC = join(mkdtempSync(join(tmpdir(), 'npm-prefix-nvmrc-')), '.nvmrc')
writeFileSync(IMPOSSIBLE_NVMRC, '999\n')
const FORCE_NVM_FALLBACK = { NODE_RUNTIME_NVMRC: IMPOSSIBLE_NVMRC }

// This file is the most expensive subprocess suite in the repo, by design: three
// of its probes must REACH the nvm source to mean anything, and sourcing nvm was
// measured at 4.2s / 5.4s / 8.2s on an IDLE host. Five such spawns against the
// 30000ms default budget is already an inversion before any load is applied, and
// lib/spawnTimeoutBudget.mjs cannot see it — a spawn with no `timeout` at all is
// unbounded, which is that gate's documented UNBOUNDED-SPAWN limit.
//
// So the spawns are bounded and the budgets are declared explicitly. Bounding is
// the point, not a side effect: an unbounded slow child surfaces as a vitest
// testTimeout naming the TEST, while a bound surfaces as ETIMEDOUT naming the
// SPAWN — and spawnResilient then gives the transient one retry.
const SPAWN_TIMEOUT_MS = 45000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const ONE_SPAWN_BUDGET_MS = 95000

describe('npm_config_prefix isolation', () => {
  it('is absent from the test process env, whichever npm invocation started the run', () => {
    expect(process.env.npm_config_prefix).toBeUndefined()
  })

  it('run.sh --help succeeds with the inherited (scrubbed) env', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Usage:')
  })

  it('non-vacuous: an nvm-sourcing path still fails when npm_config_prefix is reintroduced', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    // A non-help argument (rejected by the arg parser, which lives BELOW the nvm
    // source) PLUS a forced fallback, so nvm is genuinely reached and dies before
    // the rejection is ever printed.
    const r = spawnResilient('bash', [RUN_SH, '--not-a-real-flag'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, ...FORCE_NVM_FALLBACK, npm_config_prefix: REPO_ROOT },
      timeout: SPAWN_TIMEOUT_MS,
    })
    // nvm's incompatibility exit code. `load_node_runtime` propagates a refusal
    // rather than swallowing it, and `set -Eeuo pipefail` carries it out.
    expect(r.status).toBe(11)
    expect(`${r.stderr}${r.stdout}`).toMatch(/npm_config_prefix/)
  })

  it('the same path exits non-11 once npm_config_prefix is absent (isolates the cause)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    // Same forced fallback, so the ONLY difference from the case above is the
    // variable: exit 11 there is attributable to npm_config_prefix and nothing
    // else — not to the unsatisfiable floor, which on its own is survivable.
    const r = spawnResilient('bash', [RUN_SH, '--not-a-real-flag'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, ...FORCE_NVM_FALLBACK },
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(r.status).not.toBeNull()
    expect(r.status).not.toBe(11)
  })

  it('the nvm fallback is what carries the hazard: a satisfied .nvmrc is immune', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    // The complement of the two cases above, and the reason the probe has to force
    // the fallback at all. With the repo's real .nvmrc and a satisfying node on
    // PATH, load_node_runtime returns before touching nvm, so npm_config_prefix
    // cannot bite — the same immunity #374 gave `--help`, now covering every path.
    // Pinned so a future reader cannot mistake this file's subject for "run.sh is
    // immune", which is true only while a good node is on PATH.
    const r = spawnResilient('bash', [RUN_SH, '--not-a-real-flag'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_prefix: REPO_ROOT },
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(r.status).not.toBeNull()
    expect(r.status).not.toBe(11)
  })

  it('#374: --help is immune to npm_config_prefix because it never sources nvm', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const r = spawnResilient('bash', [RUN_SH, '--help'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_prefix: REPO_ROOT },
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Usage:')
  })
})
