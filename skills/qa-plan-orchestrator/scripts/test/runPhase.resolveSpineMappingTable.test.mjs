// Item 005 (fourth live defect, BCIN-8337): the 4c/6 spine-coverage call sites must
// augment the ledger mapping from the draft's own scenarios in EXHAUSTIVE mode ONLY
// (task.drafting_mode stamp — never live env). Legacy mode behavior is byte-identical:
// resolveSpineMappingTable returns exactly buildLedgerMappingTable's output, with no
// derived entries, even when the draft could supply them.
import { describe, it, expect } from 'vitest'
import { resolveSpineMappingTable, buildLedgerMappingTable } from '../lib/runPhase.mjs'

const spine = { dimensions: [{ id: 'platform-leg', values: ['Workstation', 'old-Web'] }], interactions: [] }

// Ledger document shape consumed by buildLedgerMappingTable: one row is the phase-3
// seed placeholder (title === id, dangling), one id is missing entirely.
const coverageLedger = {
  candidates: [
    { knowledge_pack_row_id: 'platform-leg:Workstation', title: 'platform-leg:Workstation' },
  ],
}

const scenarios = [
  { title: 'Sort parity on Workstation', steps: [], matrix: [], iterates: [{ dimension: 'platform-leg', values: ['Workstation'] }] },
  { title: 'Sort on old-Web grid', steps: [], matrix: [], iterates: [{ dimension: 'platform-leg', values: ['old-Web'] }] },
]

describe('resolveSpineMappingTable (item 005 — mode-gated mapping augmentation)', () => {
  it('LEGACY mode: returns the ledger mapping unchanged (no augmentation, byte-identical behavior)', () => {
    const legacyTask = { drafting_mode: 'legacy' }
    const result = resolveSpineMappingTable(legacyTask, coverageLedger, scenarios, spine)
    expect(result).toEqual(buildLedgerMappingTable(coverageLedger))
    expect(result['platform-leg:Workstation']).toBe('platform-leg:Workstation')   // dangling placeholder kept
    expect(result['platform-leg:old-Web']).toBeUndefined()                        // missing id NOT derived
  })

  it('UNSTAMPED task (pre-003 runs) defaults to legacy: no augmentation', () => {
    const result = resolveSpineMappingTable({}, coverageLedger, scenarios, spine)
    expect(result).toEqual(buildLedgerMappingTable(coverageLedger))
  })

  it('EXHAUSTIVE mode: dangling placeholder replaced and missing id derived from the draft', () => {
    const exhaustiveTask = { drafting_mode: 'exhaustive' }
    const result = resolveSpineMappingTable(exhaustiveTask, coverageLedger, scenarios, spine)
    expect(result['platform-leg:Workstation']).toBe('Sort parity on Workstation')
    expect(result['platform-leg:old-Web']).toBe('Sort on old-Web grid')
  })

  it('EXHAUSTIVE mode: a ledger entry resolving to a live scenario keeps precedence', () => {
    const exhaustiveTask = { drafting_mode: 'exhaustive' }
    const curatedLedger = { candidates: [{ knowledge_pack_row_id: 'platform-leg:Workstation', title: 'Sort parity on Workstation' }] }
    const result = resolveSpineMappingTable(exhaustiveTask, curatedLedger, scenarios, spine)
    expect(result['platform-leg:Workstation']).toBe('Sort parity on Workstation')
  })
})
