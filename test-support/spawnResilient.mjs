// Shared spawn helper for subprocess tests (#374).
//
// `spawnSync` reports `status: null` for TWO different events, and the default
// assertion (`expect(r.status).toBe(0)`) cannot tell them apart — it just prints
// "expected null to be 0", which is what made #374 read as an unexplained flake
// across many full-suite runs:
//
//   1. the child was killed by an EXTERNAL signal — the host was saturated and
//      the OS (or a supervisor) killed it. `signal` is set, `error` is not.
//   2. OUR OWN `timeout:` elapsed — spawnSync SIGTERMs the child itself. `error`
//      is an Error with `code: 'ETIMEDOUT'`.
//
// Both are transient under load and both are worth one retry; neither is a
// product defect. But conflating them hides which knob is wrong, so
// `describeSpawn` always names the cause in the failure message.
//
// IMPORTANT for timeout budgets: retrying multiplies a test's worst case. A test
// using this helper must size its vitest budget as
// `spawns x MAX_ATTEMPTS x timeout`, not `spawns x timeout` — otherwise it
// reintroduces exactly the budget inversion that lib/spawnTimeoutBudget.mjs
// guards against.

import { spawnSync } from 'node:child_process'

export const MAX_ATTEMPTS = 2

// Pure: why did this spawn produce no exit status?
export const spawnFailureCause = (result) => {
  if (result.status !== null && result.status !== undefined) return null
  if (result.error?.code === 'ETIMEDOUT') return 'our-timeout'
  if (result.signal) return `external-signal:${result.signal}`
  return 'unknown-no-status'
}

// Pure: a diagnostic line for an assertion message.
export const describeSpawn = (result) =>
  [
    `status=${result.status}`,
    `signal=${result.signal ?? 'none'}`,
    `error=${result.error ? `${result.error.code ?? result.error.message}` : 'none'}`,
    `cause=${spawnFailureCause(result) ?? 'completed'}`,
    `stderr=${String(result.stderr ?? '').slice(0, 200)}`,
  ].join(' ')

// Spawn, retrying only when the child produced NO exit status (signal-killed or
// timed out). A child that ran and exited — even non-zero — is returned as-is on
// the first attempt, so genuine failures are never retried into a false pass.
export const spawnResilient = (command, args, options, { attempts = MAX_ATTEMPTS } = {}) => {
  let result
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    result = spawnSync(command, args, options)
    if (spawnFailureCause(result) === null) return { ...result, attempts: attempt }
  }
  return { ...result, attempts }
}
