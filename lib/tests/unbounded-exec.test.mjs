import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { reconcileAllowlist, unboundedExecFindings } from '../spawnBudget/unboundedExec.mjs'
import * as childTimeouts from '../../test-support/childTimeouts.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../test-support/childTimeouts.mjs'

// Repo-wide gate: every child process a TEST starts carries a measured bound.
//
// This is the sibling of lib/tests/spawn-timeout-budget.test.mjs, and the two
// divide the work cleanly. That gate checks declared budgets against each other —
// it can only compare numbers that exist. THIS gate checks that the numbers exist
// at all. Neither subsumes the other, and for a while only the first one existed,
// which left "no unbounded exec site in this tree" as a property that depended on
// someone re-running an inventory script by hand.
//
// It did not survive that. `origin/main` #509 added one unbounded
// `spawnSync(process.execPath, ...)` to a qa-plan-orchestrator test file that had
// just been taken to zero on another branch, and the budget gate stayed green
// through the merge — an unbounded spawn is exactly what its UNBOUNDED-SPAWN
// limit does not model. Building this gate converts that property from one
// somebody remembers into one the build enforces.
//
// The arithmetic-free classification lives in lib/spawnBudget/unboundedExec.mjs
// and is unit-tested in ./unbounded-exec.unit.test.mjs; this file only walks the
// repo and applies it.

const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'],
  { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

// Tracked AND untracked-but-not-ignored, for the same reason the budget gate
// does it: a brand-new test file is invisible to `git ls-files` alone, so an
// unbounded spawn would pass unnoticed during exactly the window in which it is
// being written.
//
// ONLY `.test.mjs`. Production `.mjs` is out of scope BY DESIGN, not by accident:
// ~38 exec sites there reach real `jira` / `confluence` / `agent-browser`
// binaries, and putting a timeout on one of those changes what the product does
// under a slow network. Those sites are not defects and this gate never reads
// them. See the SCOPE note in lib/spawnBudget/unboundedExec.mjs.
const candidateTestFiles = () => {
  const listing = (args) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'buffer', timeout: SMALL_BINARY_TIMEOUT_MS })
      .toString('utf8').split('\0')
  return [...new Set([...listing(['ls-files', '-z']), ...listing(['ls-files', '-z', '--others', '--exclude-standard'])])]
    .filter(Boolean)
    .filter((p) => p.endsWith('.test.mjs'))
}

const ALLOWLIST_PATH = 'test-support/unboundedExecAllowlist.json'
const allowlist = () => JSON.parse(readFileSync(join(REPO_ROOT, ALLOWLIST_PATH), 'utf8')).allow

// The scanner performs no import and reads no second file — it is pure over the
// source text it is handed. Resolving the shared bounds module is therefore THIS
// file's job, as the I/O edge, done once for the whole walk. The scanner then
// resolves those names only in files that actually import them from this path.
const SHARED_BOUNDS = { module: 'test-support/childTimeouts.mjs', values: childTimeouts }

const allFindings = () =>
  candidateTestFiles().flatMap((relativePath) => {
    let src
    try {
      src = readFileSync(join(REPO_ROOT, relativePath), 'utf8')
    } catch (error) {
      // A missing file is deleted-but-still-indexed. Anything else must not
      // degrade into "no offenders", which reads as a pass.
      if (error.code === 'ENOENT') return []
      throw error
    }
    return unboundedExecFindings(relativePath, src, SHARED_BOUNDS)
  })

const describeEntry = ({ file, site, reason }) => `${file}\n    site:   ${site}\n    reason: ${reason ?? '(none)'}`

describe('every child process a test starts carries a measured bound', () => {
  it('finds no unallowed exec-family call without a readable timeout', () => {
    const { offenders } = reconcileAllowlist(allFindings(), allowlist())
    const messages = offenders.map(({ message }) => message)

    expect(
      messages,
      'These calls start a child process that nothing can stop. `spawnSync` BLOCKS the ' +
        "worker thread, so vitest's own testTimeout is a timer that cannot fire until the " +
        'child returns — an unbounded one has no ceiling at all (measured: 1000768ms against ' +
        'a 120000ms budget). Give each a measured bound from test-support/childTimeouts.mjs, ' +
        `or add it to ${ALLOWLIST_PATH} with a written reason:\n${messages.join('\n')}`,
    ).toEqual([])
  })

  // Without this the allowlist is a one-way ratchet that silently widens: bound a
  // call or reword it and the entry stops matching anything, while still reading
  // like a live waiver to everyone who opens the file.
  it('carries no allowlist entry that has stopped matching a real site', () => {
    const { stale } = reconcileAllowlist(allFindings(), allowlist())

    expect(
      stale.map(describeEntry),
      `${ALLOWLIST_PATH} waives calls that no longer have a finding. Either the call was ` +
        'bounded (delete the entry — that is the ratchet closing) or its text changed ' +
        `(re-read the waiver against the call it now describes, then update the key):\n${stale.map(describeEntry).join('\n')}`,
    ).toEqual([])
  })

  // A waiver nobody can evaluate is a waiver nobody will ever remove.
  it('carries no allowlist entry without a written reason', () => {
    const { unexplained } = reconcileAllowlist(allFindings(), allowlist())

    expect(
      unexplained.map(describeEntry),
      `Every entry in ${ALLOWLIST_PATH} must say why this particular child is left ` +
        `unbounded, in terms of a measurement:\n${unexplained.map(describeEntry).join('\n')}`,
    ).toEqual([])
  })
})
