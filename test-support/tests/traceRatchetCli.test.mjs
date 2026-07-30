// The trace ratchet's CLI, driven as a REAL SUBPROCESS.
//
// Per CLAUDE.md: a CLI entry point gets a subprocess smoke test, because
// mocking the module under test would never exercise the main guard, and a main
// guard that does not fire is a tool that exits 0 having done nothing.
//
// runCli is also called directly against a throwaway tree, so the refusal paths
// can be asserted without a fixture repo full of real skill source.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { runCli } from '../trace-ratchet/cli.mjs'

const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS. The +5000 is the
// headroom lib/spawnBudget/rule.mjs requires: at a flat 60000 this test had its
// entire budget consumed by the spawn and nothing left for its own setup.
const ONE_SPAWN_BUDGET_MS = 65000

const REPO_ROOT = repoRoot()
const CLI = 'test-support/trace-ratchet/cli.mjs'

const run = (...args) => spawnResilient(process.execPath, [CLI, ...args],
  { timeout: SPAWN_TIMEOUT_MS, cwd: REPO_ROOT, encoding: 'utf8' })

describe('the trace ratchet CLI as a subprocess', () => {
  it('--help explains itself and exits 0', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = run('--help')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('--update')
    expect(result.stdout).toContain('runDir')
  })

  // Exit 2, not 1: a typo in the flag and a regression in the tree are different
  // outcomes, and a CI step that cannot tell them apart reports a mistyped
  // command as a failing ratchet.
  it('exits 2 on an unknown flag rather than silently checking', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = run('--fix-everything')
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Unknown flag')
  })

  it('--report prints the findings as JSON and exits 0', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = run('--report')
    expect(result.status).toBe(0)
    const findings = JSON.parse(result.stdout)
    expect(findings.traceEmitters.length).toBeGreaterThan(5)
    expect(findings.untracedSpawnSites).toEqual([])
  })
})

// A throwaway tree, so the refusal paths are exercised on findings this test
// controls rather than on whatever the repo happens to contain today.
describe('runCli against a sandbox tree', () => {
  const sandbox = (moduleSource, baseline) => {
    const root = mkdtempSync(join(tmpdir(), 'trace-ratchet-'))
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src', 'a.mjs'), moduleSource, 'utf8')
    mkdirSync(join(root, 'base'), { recursive: true })
    writeFileSync(join(root, 'base', 'baseline.json'), JSON.stringify(baseline), 'utf8')
    return root
  }

  const SCOPE = {
    productionRoots: ['src'],
    spawnFunctions: [{ name: 'runSingleAgent', optionsIndex: 3 }],
    requiredSpawnOption: 'runDir',
    dispatchers: [],
    traceEmitters: ['appendTrace'],
    baselinePath: 'base/baseline.json',
  }

  const drive = async (root, argv) => {
    const out = []
    const err = []
    const code = await runCli(argv, { repoRoot: root, scope: SCOPE, log: (line) => out.push(line), logError: (line) => err.push(line) })
    return { code, stdout: out.join('\n'), stderr: err.join('\n') }
  }

  it('exits 1 naming the spawn site when one loses its runDir', async () => {
    const root = sandbox(`export async function go() { await runSingleAgent('i', 'p', '/o', { phaseId: 'x' }) }`,
      { untracedSpawnSites: [], untracedDispatch: [], traceEmitters: [] })
    try {
      const result = await drive(root, [])
      expect(result.code).toBe(1)
      expect(result.stderr).toContain('src/a.mjs:1')
      expect(result.stderr).toContain('runDir')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // The loosening rule, and it is the one worth pinning: accepting a NEW
  // violation must not be reachable by running a command. It has to arrive as a
  // hand edit to baseline.json and show up in the diff.
  it('--update REFUSES and writes nothing when the tree has regressed', async () => {
    const before = { untracedSpawnSites: [], untracedDispatch: [], traceEmitters: [] }
    const root = sandbox(`export async function go() { await runSingleAgent('i', 'p', '/o', { phaseId: 'x' }) }`, before)
    try {
      const result = await drive(root, ['--update'])
      expect(result.code).toBe(1)
      expect(result.stderr).toContain('Refusing to update')
      expect(JSON.parse(readFileSync(join(root, 'base', 'baseline.json'), 'utf8'))).toEqual(before)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('--update raises a floor the tree has grown past', async () => {
    const root = sandbox(`export async function go(runDir) { await appendTrace(runDir, {}); await appendTrace(runDir, {}) }`,
      { untracedSpawnSites: [], untracedDispatch: [], traceEmitters: [{ path: 'src/a.mjs', count: 1 }] })
    try {
      expect((await drive(root, ['--update'])).code).toBe(0)
      expect(JSON.parse(readFileSync(join(root, 'base', 'baseline.json'), 'utf8')).traceEmitters)
        .toEqual([{ path: 'src/a.mjs', count: 2 }])
      expect((await drive(root, [])).code).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('exits 1 when a module has lost a trace call, naming the before and after', async () => {
    const root = sandbox(`export async function go(runDir) { await appendTrace(runDir, {}) }`,
      { untracedSpawnSites: [], untracedDispatch: [], traceEmitters: [{ path: 'src/a.mjs', count: 3 }] })
    try {
      const result = await drive(root, [])
      expect(result.code).toBe(1)
      expect(result.stderr).toContain('src/a.mjs — 3 -> 1')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
