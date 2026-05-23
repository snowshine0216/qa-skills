// skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, readFileSync as rfs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchGapAnalyzer } from '../lib/dispatchGapAnalyzer.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gap-miner-disp-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const seedInputs = (root) => {
  const runDir = join(root, 'run')
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(root, 'plan.md'), 'plan content')
  writeFileSync(join(root, 'defects.md'), 'defects content')
  return { runDir, planPath: join(root, 'plan.md'), defectsPath: join(root, 'defects.md') }
}

describe('dispatchGapAnalyzer (AC-P1-3..6)', () => {
  it('writes spawn_manifest_gap_miner.json + _meta.json and logs SPAWN_MANIFEST', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    const logs = []
    const origLog = console.log
    console.log = (...args) => logs.push(args.join(' '))
    try {
      dispatchGapAnalyzer({
        issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
        knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
      })
    } finally { console.log = origLog }
    expect(existsSync(join(runDir, 'spawn_manifest_gap_miner.json'))).toBe(true)
    expect(existsSync(join(runDir, '_meta.json'))).toBe(true)
    expect(logs.some(l => l.startsWith('SPAWN_MANIFEST:'))).toBe(true)
  })

  it('does NOT create gap_findings.json (that is the subagent\'s job)', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    dispatchGapAnalyzer({
      issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
      knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
    })
    expect(existsSync(join(runDir, 'gap_findings.json'))).toBe(false)
  })

  it('_meta.json records subagent_runtime, agent_name, model, input byte counts', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    dispatchGapAnalyzer({
      issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
      knowledgeDir: join(dir, 'knowledge'), existingPatterns: [{ pattern_id: 'a', status: 'published' }], runDir,
    })
    const meta = JSON.parse(rfs(join(runDir, '_meta.json'), 'utf8'))
    expect(meta.agent_name).toBe('qa-gap-analyzer')
    expect(meta.model).toBe('opus')
    expect(meta.expected_output).toMatch(/gap_findings\.json$/)
    expect(meta.input_byte_counts.plan_md).toBeGreaterThan(0)
    expect(meta.input_byte_counts.defects_md).toBeGreaterThan(0)
    expect(meta.input_byte_counts.ledger_md).toBe(null)
    expect(meta.existing_pattern_count).toBe(1)
  })

  it('does NOT import callBridge / runManifest / runSubagent (AC-P1-6)', async () => {
    const src = rfs(
      join(import.meta.url.replace('file://', '').replace(/\/scripts\/test\/[^/]+$/, ''), 'scripts/lib/dispatchGapAnalyzer.mjs'),
      'utf8'
    )
    expect(src).not.toMatch(/callBridge|runManifest|runSubagent/)
  })
})

describe('dispatchGapAnalyzer — existsSafe error categorization (AC-F-1..5)', () => {
  it('AC-F-1: missing ledger path (ENOENT) is silent', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      dispatchGapAnalyzer({
        issueKey: 'X-1',
        planPath, defectsPath,
        ledgerPath: '/no/such/file/anywhere.md',
        knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
      })
    } finally { console.warn = origWarn }
    // No warning about ledger ENOENT.
    expect(warnings.filter(w => /cannot stat/.test(w))).toEqual([])
    // ledger_md count is null in _meta.json (unchanged).
    const meta = JSON.parse(readFileSync(join(runDir, '_meta.json'), 'utf8'))
    expect(meta.input_byte_counts.ledger_md).toBe(null)
  })
})

// Separate describe block for the EACCES path — uses vi.doMock for node:fs.
describe('dispatchGapAnalyzer — non-ENOENT statSync errors warn (AC-F-2)', () => {
  it('AC-F-2: non-ENOENT statSync error warns and treats as absent', async () => {
    // Use vi.doMock + dynamic import so the mock applies only to this test.
    vi.resetModules()
    vi.doMock('node:fs', async () => {
      const actual = await vi.importActual('node:fs')
      return {
        ...actual,
        statSync: (p, ...rest) => {
          if (typeof p === 'string' && p.endsWith('blocked-ledger.md')) {
            const err = new Error('EACCES: permission denied')
            err.code = 'EACCES'
            throw err
          }
          return actual.statSync(p, ...rest)
        },
      }
    })
    const { dispatchGapAnalyzer: mockedDispatch } = await import('../lib/dispatchGapAnalyzer.mjs')
    const tmp2 = mkdtempSync(join(tmpdir(), 'gap-miner-disp-eacces-'))
    const runDir2 = join(tmp2, 'run')
    mkdirSync(runDir2, { recursive: true })
    writeFileSync(join(tmp2, 'plan.md'), 'plan')
    writeFileSync(join(tmp2, 'defects.md'), 'defects')
    const ledgerPath = join(tmp2, 'blocked-ledger.md')
    writeFileSync(ledgerPath, 'ledger')

    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      mockedDispatch({
        issueKey: 'X-1',
        planPath: join(tmp2, 'plan.md'),
        defectsPath: join(tmp2, 'defects.md'),
        ledgerPath,
        knowledgeDir: join(tmp2, 'knowledge'),
        existingPatterns: [], runDir: runDir2,
      })
    } finally {
      console.warn = origWarn
      vi.doUnmock('node:fs')
      rmSync(tmp2, { recursive: true, force: true })
    }
    const eaccesWarns = warnings.filter(w => /cannot stat.*EACCES/i.test(w))
    expect(eaccesWarns.length).toBe(1)
    expect(eaccesWarns[0]).toContain('treating as absent')
  })
})
