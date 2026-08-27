import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classFloorFindings } from '../spawnBudget/classFloor.mjs'
import { reconcileAllowlist } from '../spawnBudget/unboundedExec.mjs'
import * as childTimeouts from '../../test-support/childTimeouts.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../test-support/childTimeouts.mjs'

// Repo-wide gate: a node-class child may not be bound below NODE_TIMEOUT_MS.
//
// Sibling of lib/tests/unbounded-exec.test.mjs. That gate asks whether a numeric
// timeout exists at all. THIS gate asks whether that number is below the node
// class floor. Neither subsumes the other: `timeout: 10000` on process.execPath
// is a number, so unbounded-exec stays green, while NODE_TIMEOUT_MS is 20000 —
// the hole that let the showStatus flake survive.
//
// Classification lives in lib/spawnBudget/classFloor.mjs and is unit-tested in
// ./class-floor.unit.test.mjs; this file only walks the repo and applies it.

const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'],
  { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

const candidateTestFiles = () => {
  const listing = (args) =>
    execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'buffer', timeout: SMALL_BINARY_TIMEOUT_MS })
      .toString('utf8').split('\0')
  return [...new Set([...listing(['ls-files', '-z']), ...listing(['ls-files', '-z', '--others', '--exclude-standard'])])]
    .filter(Boolean)
    .filter((p) => p.endsWith('.test.mjs'))
}

const ALLOWLIST_PATH = 'test-support/classFloorAllowlist.json'
const allowlist = () => JSON.parse(readFileSync(join(REPO_ROOT, ALLOWLIST_PATH), 'utf8')).allow

const SHARED_BOUNDS = { module: 'test-support/childTimeouts.mjs', values: childTimeouts }

const allFindings = () =>
  candidateTestFiles().flatMap((relativePath) => {
    let src
    try {
      src = readFileSync(join(REPO_ROOT, relativePath), 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
    return classFloorFindings(relativePath, src, SHARED_BOUNDS)
  })

const describeEntry = ({ file, site, reason }) => `${file}\n    site:   ${site}\n    reason: ${reason ?? '(none)'}`

describe('node-class child bounds are not below NODE_TIMEOUT_MS', () => {
  it('finds no unallowed node-class call bound below the class floor', () => {
    const { offenders } = reconcileAllowlist(allFindings(), allowlist())
    const messages = offenders.map(({ message }) => message)

    expect(
      messages,
      'These calls start a node child below NODE_TIMEOUT_MS. A guessed 5s/10s bound ' +
        'on process.execPath is how the showStatus flake survived both existing spawn ' +
        `gates. Raise the bound to NODE_TIMEOUT_MS, or add it to ${ALLOWLIST_PATH} ` +
        `with a written measurement:\n${messages.join('\n')}`,
    ).toEqual([])
  })

  it('carries no allowlist entry that has stopped matching a real site', () => {
    const { stale } = reconcileAllowlist(allFindings(), allowlist())

    expect(
      stale.map(describeEntry),
      `${ALLOWLIST_PATH} waives calls that no longer have a finding. Either the bound ` +
        'was raised to NODE_TIMEOUT_MS (delete the entry) or its text changed ' +
        `(re-read the waiver against the call it now describes, then update the key):\n${stale.map(describeEntry).join('\n')}`,
    ).toEqual([])
  })

  it('carries no allowlist entry without a written reason', () => {
    const { unexplained } = reconcileAllowlist(allFindings(), allowlist())

    expect(
      unexplained.map(describeEntry),
      `Every entry in ${ALLOWLIST_PATH} must say why this particular node child is ` +
        `left below NODE_TIMEOUT_MS, in terms of a measurement:\n${unexplained.map(describeEntry).join('\n')}`,
    ).toEqual([])
  })
})
