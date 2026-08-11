// The bridge-selector gate.
//
// CLAUDE.md ("Spawn Bridge") states that subagent dispatch is orchestrator-only:
// the agent spawns subagents natively and no code path may shell out to a CLI or
// call a hosted API to fake one. Before this gate existed the selector read an
// environment variable and, when it was unset, AUTO-DETECTED a reachable `claude`
// binary — so an operator who simply forgot to export it got a nested CLI session
// instead of native dispatch, silently, with a different cost and token profile.
// The 2026-07-27 BCIN-8194 pilot run hit exactly that and it is why the selector
// is gone rather than merely defaulted.
//
// This file is the only place in the repo allowed to name the removed machinery;
// everything else must be free of it, INCLUDING comments. A comment that spells
// the old name out reads to the next grep exactly like a live call site, and a
// gate that cannot tell the two apart is a gate that gets disabled.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'lib/tests/noBridgeSelector.test.mjs'

// Built from the removed exports plus the environment variable that selected
// between them. Assembled from fragments so this array is the ONLY literal
// occurrence of each name in the file — a future contributor grepping for a
// banned token finds the gate, not a decoy.
const BANNED = [
  ['SPAWN', 'BRIDGE'].join('_'),
  ['detect', 'Bridge'].join(''),
  ['resolve', 'Bridge'].join(''),
  ['call', 'Bridge'].join(''),
  ['spawn-', 'bridge.mjs'].join(''),
]

// Scanned extensions: executable code and the manifests that invoke it. Markdown
// is deliberately out — CHANGELOG.md is an append-only history of what the repo
// USED to do, and rewriting history to satisfy a gate would be a lie.
const SCANNED_EXTENSIONS = ['.mjs', '.js', '.sh', '.json']

// Test trees may still name the machinery when they assert its absence.
const TEST_PATH_RE = /(^|\/)(tests?|__tests__)\//
const FROZEN_EVIDENCE_RE = /\/campaigns\/[^/]+\/frozen-inputs\//

function trackedFiles() {
// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

  return execFileSync('git', ['ls-files', '-z'],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS })
    .split('\0')
    .filter(Boolean)
}

export function scannedPaths(files) {
  return files.filter((path) =>
    SCANNED_EXTENSIONS.some((ext) => path.endsWith(ext)) &&
    !path.startsWith('node_modules/') &&
    !path.includes('/node_modules/') &&
    !TEST_PATH_RE.test(path) &&
    !FROZEN_EVIDENCE_RE.test(path) &&
    path !== SELF
  )
}

// Pure: every (path, line, token) triple a scanned file offends on.
export function offendingLines(path, contents) {
  return contents.split('\n').flatMap((line, index) =>
    BANNED
      .filter((token) => line.includes(token))
      .map((token) => `${path}:${index + 1}: ${token} — ${line.trim()}`)
  )
}

describe('bridge-selector gate', () => {
  const paths = scannedPaths(trackedFiles())

  it('scans a non-trivial slice of the repo (the gate is not vacuous)', () => {
    expect(paths.length).toBeGreaterThan(200)
  })

  it('finds no production reference to the removed dispatch selector', () => {
    const offences = paths.flatMap((path) => {
      let contents
      try {
        contents = readFileSync(join(REPO_ROOT, path), 'utf8')
      } catch {
        return []
      }
      return offendingLines(path, contents)
    })
    expect(offences).toEqual([])
  })

  it('treats immutable campaign evidence as data, not an executable manifest', () => {
    const frozen = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/example/frozen-inputs/CASE-1/cutoff_clean/source/wiki.json'
    expect(scannedPaths([frozen])).toEqual([])
  })

  it('detects a re-introduced reference (the gate itself is live)', () => {
    const reintroduced = `const bridge = process.env.${BANNED[0]}\n`
    expect(offendingLines('skills/example/run.mjs', reintroduced)).toHaveLength(1)
  })
})
