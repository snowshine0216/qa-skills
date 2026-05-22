// skills/qa-plan-gap-miner/scripts/test/validateInputs.test.mjs
import { describe, it, expect } from 'vitest'
import { validateInputs } from '../lib/validateInputs.mjs'

const PATHS = {
  issueKey: 'X-1',
  planPath: '/p/plan.md',
  defectsPath: '/p/defects.md',
  ledgerPath: '/p/ledger.md',
  knowledgeDir: '/p/knowledge',
  runDir: '/p/run',
}

const makeFs = (existing) => ({ existsSync: (p) => existing.has(p) })

describe('validateInputs (AC-P0-2)', () => {
  it('returns ok with no warnings when both required files exist + ledger + knowledgeDir', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/ledger.md', '/p/knowledge']))
    expect(validateInputs(PATHS, fs)).toEqual({ ok: true, warnings: [] })
  })

  it('returns error on missing plan', () => {
    const fs = makeFs(new Set(['/p/defects.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/plan/i)
  })

  it('returns error on missing defects', () => {
    const fs = makeFs(new Set(['/p/plan.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/defects/i)
  })

  it('missing ledger is a warning, not an error', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/knowledge']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings.some(w => w.match(/ledger/i))).toBe(true)
  })

  it('missing knowledge dir is a warning, not an error (day-0 reservoir)', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/ledger.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings.some(w => w.match(/knowledge/i))).toBe(true)
  })
})
