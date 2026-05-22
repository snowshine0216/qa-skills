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
