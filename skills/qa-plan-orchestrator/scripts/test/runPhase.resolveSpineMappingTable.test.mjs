// Item 005 (fourth live defect, BCIN-8337): the 4c/6 spine-coverage call sites
// augment the ledger mapping from the draft's own scenarios.
//
// REVISED (BCIN-8194 live run): augmentation now runs in BOTH modes. It was
// exhaustive-only, and legacy was pinned as "byte-identical — no derived
// entries". But `seedLedgerFromSpine` seeds placeholder candidates
// (title === knowledge_pack_row_id) UNCONDITIONALLY, so a legacy run carrying a
// coverage spine got a mapping table whose every entry pointed at a title no
// live scenario has. Phase 6's spine-coverage gate then failed all 40
// dimension-value rows, and its `return_to_phase: phase5b` bounce could not fix
// it — no draft edit can, because the defect is in the mapping, not the plan.
// Legacy + spine was structurally unpassable.
//
// Widening is safe precisely because augmentSpineMappingFromDraft yields to
// reality: a ledger entry that resolves to a LIVE scenario always wins
// (`liveTitles.has(existing)`), so augmentation only ever fills entries that
// were already dead. It cannot paper over a genuine coverage gap — a spine value
// with no proving scenario stays uncovered and still fails the gate.
import { describe, it, expect } from 'vitest'
import { resolveSpineMappingTable, buildLedgerMappingTable } from '../lib/spine/coverageLedgerMapping.mjs'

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
  // The BCIN-8194 shape: legacy mode, spine-seeded placeholder ledger, a draft
  // that genuinely proves both values. Before the widening this returned the
  // dead mapping and made phase 6 unpassable.
  it('LEGACY mode: dangling placeholder replaced and missing id derived from the draft', () => {
    const legacyTask = { drafting_mode: 'legacy' }
    const result = resolveSpineMappingTable(legacyTask, coverageLedger, scenarios, spine)
    expect(result['platform-leg:Workstation']).toBe('Sort parity on Workstation')
    expect(result['platform-leg:old-Web']).toBe('Sort on old-Web grid')
  })

  it('UNSTAMPED task (pre-003 runs) defaults to legacy and augments the same way', () => {
    const result = resolveSpineMappingTable({}, coverageLedger, scenarios, spine)
    expect(result['platform-leg:Workstation']).toBe('Sort parity on Workstation')
    expect(result['platform-leg:old-Web']).toBe('Sort on old-Web grid')
  })

  it('LEGACY mode: a ledger entry resolving to a live scenario keeps precedence', () => {
    const legacyTask = { drafting_mode: 'legacy' }
    const curatedLedger = { candidates: [{ knowledge_pack_row_id: 'platform-leg:Workstation', title: 'Sort parity on Workstation' }] }
    const result = resolveSpineMappingTable(legacyTask, curatedLedger, scenarios, spine)
    expect(result['platform-leg:Workstation']).toBe('Sort parity on Workstation')
  })

  // The guarantee that makes the widening safe rather than a rubber stamp: a
  // spine value NO scenario proves stays underived, so the gate still fails it.
  it('augmentation never invents a mapping for a value no scenario proves', () => {
    const unprovenSpine = { dimensions: [{ id: 'platform-leg', values: ['Workstation', 'Nonexistent-Surface'] }], interactions: [] }
    for (const task of [{ drafting_mode: 'legacy' }, { drafting_mode: 'exhaustive' }]) {
      const result = resolveSpineMappingTable(task, coverageLedger, scenarios, unprovenSpine)
      expect(result['platform-leg:Nonexistent-Surface']).toBeUndefined()
    }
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
