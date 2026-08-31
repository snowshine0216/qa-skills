import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HALT_DOC = resolve(SKILL_ROOT, 'references', 'halt.md')

describe('references/halt.md generic-v2 pipeline', () => {
  const doc = readFileSync(HALT_DOC, 'utf8')

  it('documents analysis-unconfirmed with analyze resume flags', () => {
    expect(doc).toContain('analysis-unconfirmed')
    expect(doc).toMatch(/\| `analysis-unconfirmed` \| `analyze` \|/)
    expect(doc).toContain('--resume')
    expect(doc).toContain('--run-id')
  })

  it('orders analyze then plan then bind, with contract digest and empty bind skip', () => {
    const analyzeAt = doc.indexOf('`analysis-unconfirmed`')
    const planAt = doc.indexOf('`plan-unconfirmed`')
    const bindAt = doc.indexOf('`bind-unconfirmed`')
    expect(analyzeAt).toBeGreaterThan(-1)
    expect(planAt).toBeGreaterThan(analyzeAt)
    expect(bindAt).toBeGreaterThan(planAt)
    expect(doc).toMatch(/analyze.*then.*plan.*then.*bind/s)
    expect(doc).toContain('ledger/automation_contract.json')
    expect(doc).toContain('work/automation_plan.md')
    expect(doc).toContain('--plan-feedback')
    expect(doc).toMatch(/feedback revises|revises and re-enters analyze|never approves/i)
    expect(doc).toContain('qa_automation_requirements.json')
    expect(doc).toMatch(/sidecar/)
    expect(doc).toMatch(/fallback/)
    expect(doc).toContain('not_applicable')
    expect(doc).toContain('binding_requirements')
    expect(doc).not.toContain('homeDashboard')
    expect(doc).not.toContain('BCED')
    expect(doc).not.toContain('u6btx')
  })
})
