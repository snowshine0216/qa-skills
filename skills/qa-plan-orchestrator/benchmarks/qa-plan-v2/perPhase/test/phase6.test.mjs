import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { evaluate } from '../phase6.mjs'

describe('perPhase/phase6 — simplified evaluator', () => {
  it('reports missing when no phase6 draft exists', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-empty-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const result = await evaluate({ runDir, featureId: 'X-1' })
      expect(result.missing).toBe(true)
      expect(result.validators.find((v) => v.name === 'draft_phase6_exists')?.ok).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('returns ok=true with draft_phase6_exists validator when draft is present', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-present-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Section\n### scenario\n', 'utf8')
      const result = await evaluate({ runDir, featureId: 'X-1' })
      expect(result.missing).toBe(false)
      expect(result.validators.find((v) => v.name === 'draft_phase6_exists')?.ok).toBe(true)
      expect(result.artifact_paths.some((p) => p.includes('qa_plan_phase6_r1.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not include old structural validators in the new design', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-validators-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Section\n### scenario\n', 'utf8')
      const result = await evaluate({ runDir, featureId: 'TEST-1' })
      const names = result.validators.map((v) => v.name)
      expect(names).not.toContain('xmind_hierarchy')
      expect(names).not.toContain('executable_steps')
      expect(names).not.toContain('final_layering')
      expect(names).not.toContain('e2e_minimum')
      expect(names).toContain('draft_phase6_exists')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('includes observability quantitative when golden plan is available', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-quant-'))
    const expectedDir = mkdtempSync(join(tmpdir(), 'phase6-expected-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n### scenario\n', 'utf8')
      writeFileSync(join(expectedDir, 'golden_qa_plan.md'), '## Happy Path\n### scenario\n', 'utf8')
      const result = await evaluate({ runDir, featureId: 'X-1', expectedDir })
      expect(result.quantitative).not.toBeNull()
      expect(typeof result.quantitative.top_level_ratio).toBe('number')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(expectedDir, { recursive: true, force: true })
    }
  })

  it('uses qa_plan_final.md as fallback golden plan for quantitative', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-fallback-'))
    const expectedDir = mkdtempSync(join(tmpdir(), 'phase6-fallback-exp-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n### scenario\n', 'utf8')
      writeFileSync(join(expectedDir, 'qa_plan_final.md'), '## Happy Path\n### scenario\n', 'utf8')
      const result = await evaluate({ runDir, featureId: 'X-1', expectedDir })
      expect(result.quantitative).not.toBeNull()
      expect(typeof result.quantitative.top_level_ratio).toBe('number')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(expectedDir, { recursive: true, force: true })
    }
  })

  it('returns null quantitative when no golden plan is available', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase6-no-golden-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Section\n', 'utf8')
      const result = await evaluate({ runDir, featureId: 'X-1' })
      expect(result.quantitative).toBeNull()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
