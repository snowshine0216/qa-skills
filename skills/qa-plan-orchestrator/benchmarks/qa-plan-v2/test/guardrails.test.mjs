import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GUARDRAILS } from '../lib/guardrails.mjs'

const REQUIRED_LEDGER_SECTIONS = [
  '## Feature Summary',
  '## Feature Classification',
  '## Source Inventory',
  '## Primary User Journeys',
  '## Entry Points',
  '## Core Capability Families',
  '## Error / Recovery Behaviors',
  '## Known Risks / Regressions',
  '## Permissions / Auth / Data Constraints',
  '## Environment / Platform Constraints',
  '## Setup / Fixtures Needed',
  '## Mandatory Coverage Candidates',
]

describe('qa-plan guardrails', () => {
  it('exports the real phase-keyed guardrail map', () => {
    expect(Object.keys(GUARDRAILS).sort()).toEqual(['phase3', 'phase6'])
    expect(GUARDRAILS.phase3.map(({ id }) => id)).toEqual(['ledger_exists', 'all_sections_present'])
    expect(GUARDRAILS.phase6.map(({ id }) => id)).toEqual([
      'xmind_hierarchy',
      'executable_steps',
      'final_layering',
      'e2e_minimum',
    ])
  })

  it('passes the real ledger guardrails when the coverage ledger file is present and complete', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qa-plan-guardrails-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(
        join(runDir, 'context', 'coverage_ledger_FEAT-1.md'),
        `${REQUIRED_LEDGER_SECTIONS.join('\n\n')}\n`,
        'utf8',
      )

      const ledgerExists = await GUARDRAILS.phase3[0].check({ runDir, featureId: 'FEAT-1' })
      const sectionsPresent = await GUARDRAILS.phase3[1].check({ runDir, featureId: 'FEAT-1' })

      expect(ledgerExists).toEqual({ ok: true })
      expect(sectionsPresent).toEqual({ ok: true })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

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
})
