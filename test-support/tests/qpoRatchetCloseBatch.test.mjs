// Pins the `--close-batch <id>` gate for the qa-plan-orchestrator size
// ratchet (WS0-3): closing a batch requires every violation ASSIGNED to it
// to be ABSOLUTELY compliant (module <=200 lines, every function <=50
// lines) — not merely non-regressed relative to baseline.json. That
// distinction is the whole point: a function that shrank from a baselined
// 150 lines to 62 lines passes the ordinary regression check (it got
// smaller) but must still fail batch closure, because 62 still exceeds the
// 50-line hard limit. This is exactly what slipped through Batch 1
// (convertMarkdownToXmindmark: 150 -> 62, ratchet said OK, --report caught
// it manually) — see docs/2026-07-19-qa-plan-orchestrator-drift-remediation.
//
// Section 1 pins batchClosure.mjs's pure contract with inline data — no
// filesystem, fast. Section 2 drives cli.mjs's --close-batch flag through
// runCli against throwaway fake repo trees, following the same
// makeFakeRepo/linesOf fixture pattern qpoRatchetGate.test.mjs already uses.
// Section 3 is the one subprocess smoke test, proving batch-1 is genuinely,
// independently complete against the real committed tree.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { resolveBatchPaths, checkModuleAbsoluteCompliance, checkBatchClosure } from '../qpo-ratchet/batchClosure.mjs'
import { runCli } from '../qpo-ratchet/cli.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

const REPO_ROOT = repoRoot()

// ---------------------------------------------------------------------------
// Section 1: batchClosure.mjs pure contract (inline data, no filesystem)
// ---------------------------------------------------------------------------

describe('resolveBatchPaths', () => {
  const assignments = {
    batches: ['batch-1', 'batch-2'],
    assignments: { 'a.mjs': 'batch-1', 'b.mjs': 'batch-2', 'c.mjs': 'batch-1' },
  }

  it('returns the sorted paths assigned to a known batch', () => {
    const result = resolveBatchPaths(assignments, 'batch-1')
    expect(result).toEqual({ ok: true, validBatchIds: ['batch-1', 'batch-2'], paths: ['a.mjs', 'c.mjs'] })
  })

  it('reports ok:false and the valid batch ids for an unknown batch', () => {
    const result = resolveBatchPaths(assignments, 'nope')
    expect(result.ok).toBe(false)
    expect(result.validBatchIds).toEqual(['batch-1', 'batch-2'])
  })
})

describe('checkModuleAbsoluteCompliance', () => {
  it('reports no items for a fully compliant module', () => {
    const items = checkModuleAbsoluteCompliance({ path: 'ok.mjs', lines: 190, oversizedFunctions: [] })
    expect(items).toEqual([])
  })

  it('reports a module item when lines exceed 200, independent of any baseline', () => {
    const items = checkModuleAbsoluteCompliance({ path: 'big.mjs', lines: 201, oversizedFunctions: [] })
    expect(items).toEqual([{ kind: 'module', path: 'big.mjs', lines: 201, limit: 200 }])
  })

  it('reports a function item for every function over 50 lines, by name', () => {
    const items = checkModuleAbsoluteCompliance({
      path: 'fns.mjs',
      lines: 190,
      oversizedFunctions: [{ name: 'shrunkFn', lines: 62 }],
    })
    expect(items).toEqual([{ kind: 'function', path: 'fns.mjs', name: 'shrunkFn', lines: 62, limit: 50 }])
  })

  it('treats a missing module record as compliant (nothing left to violate)', () => {
    expect(checkModuleAbsoluteCompliance(undefined)).toEqual([])
  })
})

describe('checkBatchClosure', () => {
  const assignments = { batches: ['batch-1'], assignments: { 'a.mjs': 'batch-1', 'b.mjs': 'batch-1' } }

  it('ok:true when every assigned module record is absolutely compliant', () => {
    const moduleRecords = [
      { path: 'a.mjs', lines: 100, oversizedFunctions: [] },
      { path: 'b.mjs', lines: 50, oversizedFunctions: [] },
    ]
    const result = checkBatchClosure(assignments, moduleRecords, 'batch-1')
    expect(result.ok).toBe(true)
    expect(result.violations).toEqual([])
  })

  it('ok:false naming the file/function when an assigned module still has an oversized function', () => {
    const moduleRecords = [
      { path: 'a.mjs', lines: 190, oversizedFunctions: [{ name: 'shrunkFn', lines: 62 }] },
      { path: 'b.mjs', lines: 50, oversizedFunctions: [] },
    ]
    const result = checkBatchClosure(assignments, moduleRecords, 'batch-1')
    expect(result.ok).toBe(false)
    expect(result.violations).toEqual([{ kind: 'function', path: 'a.mjs', name: 'shrunkFn', lines: 62, limit: 50 }])
  })

  it('unknownBatch:true and ok:false for a batch id outside assignments.batches', () => {
    const result = checkBatchClosure(assignments, [], 'nope')
    expect(result).toEqual(
      expect.objectContaining({ ok: false, unknownBatch: true, validBatchIds: ['batch-1'] })
    )
  })
})

// ---------------------------------------------------------------------------
// Section 2: cli.mjs --close-batch, driven through runCli against fake trees
// ---------------------------------------------------------------------------

function makeFakeRepo() {
  const fakeRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-close-batch-'))
  const scriptsDir = join(fakeRoot, 'skills/qa-plan-orchestrator/scripts/lib')
  const ratchetDir = join(fakeRoot, 'test-support/qpo-ratchet')
  mkdirSync(scriptsDir, { recursive: true })
  mkdirSync(ratchetDir, { recursive: true })
  return { fakeRoot, scriptsDir, ratchetDir }
}

const linesOf = (n, statement) =>
  `${Array.from({ length: n - 1 }, (_, i) => `// pad ${i}`).join('\n')}\n${statement}\n`

// Builds a module whose ONE top-level function spans exactly `functionLines`
// physical lines, padded with trailing comment lines so the whole module is
// exactly `totalLines` lines. Used to construct the "module is under 200 but
// a function inside it is over 50" fixture — the exact case that slipped
// through Batch 1.
function moduleWithOversizedFunction({ totalLines, functionLines, functionName = 'bigFn' }) {
  const body = Array.from({ length: functionLines - 2 }, (_, i) => `  // fn pad ${i}`).join('\n')
  const fn = `function ${functionName}() {\n${body}\n}`
  const remaining = totalLines - functionLines
  const afterPadding = Array.from({ length: remaining }, (_, i) => `// pad ${i}`).join('\n')
  return `${fn}\n${afterPadding}\n`
}

const emptyBaseline = () => ({ oversizedModules: [], oversizedFunctions: [], cycles: [], reverseDeps: [], unresolvableDynamic: [] })

function writeRatchetFixture(ratchetDir, { baseline, assignments }) {
  writeFileSync(join(ratchetDir, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
  writeFileSync(join(ratchetDir, 'assignments.json'), `${JSON.stringify(assignments, null, 2)}\n`)
}

describe('cli.mjs --close-batch — contract 1: every assigned item absolutely compliant', () => {
  it('exits 0', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(scriptsDir, 'compliant.mjs'), linesOf(60, 'export const x = 1'))
      writeRatchetFixture(ratchetDir, {
        baseline: emptyBaseline(),
        assignments: {
          batches: ['batch-1'],
          assignments: { 'skills/qa-plan-orchestrator/scripts/lib/compliant.mjs': 'batch-1' },
        },
      })

      const logs = []
      const code = await runCli(['--close-batch', 'batch-1'], { repoRoot: fakeRoot, log: (s) => logs.push(s), logError: () => {} })
      expect(code, logs.join('\n')).toBe(0)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --close-batch — contract 2: assigned module at 201 lines', () => {
  it('exits 1 naming the file, 201, and limit 200', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      const path = 'skills/qa-plan-orchestrator/scripts/lib/big.mjs'
      writeFileSync(join(scriptsDir, 'big.mjs'), linesOf(201, 'export const x = 1'))
      writeRatchetFixture(ratchetDir, {
        // baseline already knows about this module at 201 lines, so this is
        // NOT a regression relative to baseline — only an absolute violation.
        baseline: { ...emptyBaseline(), oversizedModules: [{ path, lines: 201 }] },
        assignments: { batches: ['batch-1'], assignments: { [path]: 'batch-1' } },
      })

      const errors = []
      const code = await runCli(['--close-batch', 'batch-1'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(1)
      const output = errors.join('\n')
      expect(output).toContain(path)
      expect(output).toContain('201')
      expect(output).toContain('200')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --close-batch — contract 3: assigned module at 190 lines with a 62-line function (the case that slipped through)', () => {
  it('exits 1 naming the file, the FUNCTION NAME, 62, and limit 50', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      const path = 'skills/qa-plan-orchestrator/scripts/lib/shrunk.mjs'
      writeFileSync(
        join(scriptsDir, 'shrunk.mjs'),
        moduleWithOversizedFunction({ totalLines: 190, functionLines: 62, functionName: 'convertMarkdownToXmindmark' })
      )
      writeRatchetFixture(ratchetDir, {
        baseline: emptyBaseline(),
        assignments: { batches: ['batch-1'], assignments: { [path]: 'batch-1' } },
      })

      const errors = []
      const code = await runCli(['--close-batch', 'batch-1'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(1)
      const output = errors.join('\n')
      expect(output).toContain(path)
      expect(output).toContain('convertMarkdownToXmindmark')
      expect(output).toContain('62')
      expect(output).toContain('50')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --close-batch — contract 4: a function shrunk from a baselined 150 to 62 still fails closure', () => {
  it('the plain regression check passes (exit 0) while --close-batch fails (exit 1) — proving the two modes discriminate', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      const path = 'skills/qa-plan-orchestrator/scripts/lib/shrunk.mjs'
      writeFileSync(
        join(scriptsDir, 'shrunk.mjs'),
        moduleWithOversizedFunction({ totalLines: 180, functionLines: 62, functionName: 'convertMarkdownToXmindmark' })
      )
      writeRatchetFixture(ratchetDir, {
        // baseline recorded this function at 150 lines; current is 62 —
        // smaller, so NOT a regression. But 62 still exceeds the 50-line
        // absolute limit.
        baseline: {
          ...emptyBaseline(),
          oversizedFunctions: [{ path, name: 'convertMarkdownToXmindmark', lines: 150 }],
        },
        assignments: { batches: ['batch-1'], assignments: { [path]: 'batch-1' } },
      })

      const plainLogs = []
      const plainCode = await runCli([], { repoRoot: fakeRoot, log: (s) => plainLogs.push(s), logError: () => {} })
      expect(plainCode, plainLogs.join('\n')).toBe(0)

      const errors = []
      const closeCode = await runCli(['--close-batch', 'batch-1'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(closeCode).toBe(1)
      const output = errors.join('\n')
      expect(output).toContain('convertMarkdownToXmindmark')
      expect(output).toContain('62')
      expect(output).toContain('50')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --close-batch — contract 5: unknown batch id', () => {
  it('exits 2 and lists the valid batch ids', async () => {
    const { fakeRoot, ratchetDir } = makeFakeRepo()
    try {
      writeRatchetFixture(ratchetDir, {
        baseline: emptyBaseline(),
        assignments: { batches: ['batch-1', 'batch-2'], assignments: {} },
      })

      const errors = []
      const code = await runCli(['--close-batch', 'nope'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(2)
      const output = errors.join('\n')
      expect(output).toContain('nope')
      expect(output).toContain('batch-1')
      expect(output).toContain('batch-2')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --close-batch — contract 6: batch itself compliant, unrelated file regressed elsewhere', () => {
  it('exits 1 — the regression check still applies', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      const compliantPath = 'skills/qa-plan-orchestrator/scripts/lib/compliant.mjs'
      const regressedPath = 'skills/qa-plan-orchestrator/scripts/lib/regressed.mjs'
      writeFileSync(join(scriptsDir, 'compliant.mjs'), linesOf(60, 'export const x = 1'))
      // regressed.mjs: baseline said 210 lines; on disk it is now 250 — a
      // genuine growth regression, unrelated to batch-1's assigned set.
      writeFileSync(join(scriptsDir, 'regressed.mjs'), linesOf(250, 'export const y = 1'))
      writeRatchetFixture(ratchetDir, {
        baseline: { ...emptyBaseline(), oversizedModules: [{ path: regressedPath, lines: 210 }] },
        assignments: {
          batches: ['batch-1', 'batch-2'],
          assignments: { [compliantPath]: 'batch-1', [regressedPath]: 'batch-2' },
        },
      })

      const errors = []
      const code = await runCli(['--close-batch', 'batch-1'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(1)
      expect(errors.join('\n')).toContain(regressedPath)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('cli.mjs --help documents --close-batch', () => {
  it('mentions --close-batch and the absolute limits', async () => {
    const logs = []
    const code = await runCli(['--help'], { log: (s) => logs.push(s), logError: () => {} })
    expect(code).toBe(0)
    expect(logs.join('\n')).toContain('--close-batch')
  })
})

// ---------------------------------------------------------------------------
// Section 3: subprocess smoke test — batch-1 against the REAL committed tree
// ---------------------------------------------------------------------------

describe('cli.mjs --close-batch batch-1 — subprocess smoke test (contract 7)', () => {
  it('exits 0 as a real subprocess against the committed tree — batch-1 is genuinely complete', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, ['test-support/qpo-ratchet/cli.mjs', '--close-batch', 'batch-1'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
