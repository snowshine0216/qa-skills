import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GUARDRAILS } from '../lib/guardrails.mjs'

describe('qa-plan guardrails', () => {
  it('exports the real phase-keyed guardrail map', () => {
    expect(Object.keys(GUARDRAILS).sort()).toEqual(['phase3', 'phase6'])
    expect(GUARDRAILS.phase3.map(({ id }) => id)).toEqual(['no_defect_issues_in_context'])
    expect(GUARDRAILS.phase6.map(({ id }) => id)).toEqual([
      'xmind_hierarchy',
      'executable_steps',
      'final_layering',
      'e2e_minimum',
      'coverage_match_top',
      'coverage_match_sub',
    ])
  })

  // ─── no_defect_issues_in_context ──────────────────────────────────────────

  it('no_defect_issues_in_context passes when jira_related_issues file is absent', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const result = await GUARDRAILS.phase3[0].check({ runDir, featureId: 'FEAT-1' })
      expect(result).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('no_defect_issues_in_context passes when related issues file has no Defect rows', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(
        join(runDir, 'context', 'jira_related_issues_FEAT-1.md'),
        '| FEAT-2 | Story | Fix login bug |\n| FEAT-3 | Task | Update docs |\n',
        'utf8',
      )
      const result = await GUARDRAILS.phase3[0].check({ runDir, featureId: 'FEAT-1' })
      expect(result).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('no_defect_issues_in_context fails when a markdown-table row contains Defect issuetype', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(
        join(runDir, 'context', 'jira_related_issues_FEAT-1.md'),
        '| BUG-42 | Defect | Crash on login |\n',
        'utf8',
      )
      const result = await GUARDRAILS.phase3[0].check({ runDir, featureId: 'FEAT-1' })
      expect(result.ok).toBe(false)
      expect(result.failure).toMatch(/BUG-42/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('no_defect_issues_in_context fails when a bullet line has issuetype: Defect', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(
        join(runDir, 'context', 'jira_related_issues_FEAT-1.md'),
        '## BUG-99\n- issuetype: Defect\n- summary: Memory leak\n',
        'utf8',
      )
      const result = await GUARDRAILS.phase3[0].check({ runDir, featureId: 'FEAT-1' })
      expect(result.ok).toBe(false)
      expect(result.failure).toMatch(/BUG-99/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // ─── existing phase6 validator-backed guardrails ──────────────────────────

  it('executes a real phase6 validator-backed guardrail against the latest phase6 draft', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '# Too thin for phase6\n', 'utf8')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_classification: 'user_facing' }, null, 2), 'utf8')

      const e2eMinimum = GUARDRAILS.phase6.find(({ id }) => id === 'e2e_minimum')
      const result = await e2eMinimum.check({ runDir, featureId: 'FEAT-1' })

      expect(result.ok).toBe(false)
      expect(result.failure.length).toBeGreaterThan(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('passes e2e_minimum for non_user_facing when Out of Scope justifies the omission', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-nuf-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const draft = [
        '# QA Plan',
        '',
        '- Out of Scope / Assumptions',
        '  - This is a non-user-facing background job; no end-to-end journey required.',
        '',
      ].join('\n')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), draft, 'utf8')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_classification: 'non_user_facing' }, null, 2), 'utf8')

      const e2eMinimum = GUARDRAILS.phase6.find(({ id }) => id === 'e2e_minimum')
      const result = await e2eMinimum.check({ runDir, featureId: 'FEAT-1' })

      expect(result.ok).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('fails e2e_minimum for non_user_facing when Out of Scope omission is not justified', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-nuf-fail-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const draft = [
        '# QA Plan',
        '',
        '- Scope',
        '  - Some scope item without any justification for missing E2E.',
        '',
      ].join('\n')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), draft, 'utf8')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_classification: 'non_user_facing' }, null, 2), 'utf8')

      const e2eMinimum = GUARDRAILS.phase6.find(({ id }) => id === 'e2e_minimum')
      const result = await e2eMinimum.check({ runDir, featureId: 'FEAT-1' })

      expect(result.ok).toBe(false)
      expect(result.failure).toMatch(/non-user-facing|Out of Scope/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // ─── coverage_match_top / coverage_match_sub ──────────────────────────────

  it('coverage_match_top passes when no expectedDir is supplied', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-cmt-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n### step 1\n', 'utf8')
      const g = GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_top')
      const result = await g.check({ runDir, featureId: 'FEAT-1' })
      expect(result).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('coverage_match_top passes when generated plan covers all golden top-level headings', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-cmt-'))
    const expectedDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-expected-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      mkdirSync(join(expectedDir, 'drafts'), { recursive: true })
      writeFileSync(join(expectedDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n## Error Handling\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n## Error Handling\n## Edge Case\n', 'utf8')
      const g = GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_top')
      const result = await g.check({ runDir, featureId: 'FEAT-1', expectedDir })
      expect(result).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(expectedDir, { recursive: true, force: true })
    }
  })

  it('coverage_match_top fails when generated plan misses a golden top-level heading', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-cmt-'))
    const expectedDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-expected-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      mkdirSync(join(expectedDir, 'drafts'), { recursive: true })
      writeFileSync(join(expectedDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n## Error Handling\n', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n', 'utf8')
      const g = GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_top')
      const result = await g.check({ runDir, featureId: 'FEAT-1', expectedDir })
      expect(result.ok).toBe(false)
      expect(result.failure).toMatch(/50%|threshold/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(expectedDir, { recursive: true, force: true })
    }
  })

  it('coverage_match_sub passes when no expectedDir is supplied', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-cms-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '## Happy Path\n### step 1\n', 'utf8')
      const g = GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_sub')
      const result = await g.check({ runDir, featureId: 'FEAT-1' })
      expect(result).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('coverage_match_sub fails when generated plan misses golden sub-level headings', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-cms-'))
    const expectedDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-expected-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      mkdirSync(join(expectedDir, 'drafts'), { recursive: true })
      writeFileSync(
        join(expectedDir, 'drafts', 'qa_plan_phase6_r1.md'),
        '## Happy Path\n### login flow\n### logout flow\n### session timeout\n',
        'utf8',
      )
      writeFileSync(
        join(runDir, 'drafts', 'qa_plan_phase6_r1.md'),
        '## Happy Path\n### login flow\n',
        'utf8',
      )
      const g = GUARDRAILS.phase6.find(({ id }) => id === 'coverage_match_sub')
      const result = await g.check({ runDir, featureId: 'FEAT-1', expectedDir })
      expect(result.ok).toBe(false)
      expect(result.failure).toMatch(/33%|threshold/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(expectedDir, { recursive: true, force: true })
    }
  })
})
