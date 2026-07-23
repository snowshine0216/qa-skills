import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const GH = resolve(REPO_ROOT, '.github', 'agents', 'qa-spine-resolver.agent.md')
const CLAUDE = resolve(REPO_ROOT, '.claude', 'agents', 'qa-spine-resolver.agent.md')

describe('qa-spine-resolver contract (criteria 10/11/12)', () => {
  const gh = readFileSync(GH, 'utf8')

  it('names the local capability-matrix ## Capability matrix section as source #1, scoped-trusted for enumeration only', () => {
    expect(gh).toMatch(/1\.\s+\*\*Capability matrix/i)
    expect(gh).toMatch(/## Capability matrix/)
    expect(gh).toMatch(/enumeration only/i)
  })
  it('demotes the remote confluence/tavily/HTTP capability fetch to a fallback', () => {
    expect(gh).toMatch(/fallback/i)
  })
  it('reads sibling plans from the LOCAL context/sibling_plans_ dir (no mid-run remote mining)', () => {
    expect(gh).toMatch(/context\/sibling_plans_/)
    expect(gh).toMatch(/local/i)
  })
  it('instructs per-axis dimension-id expansion with zero Iterates: grammar change', () => {
    expect(gh).toMatch(/metric-data-type-rows/)
    expect(gh).toMatch(/metric-data-type-columns/)
  })
  it('instructs sanitizing ";" out of every emitted spine value', () => {
    expect(gh).toMatch(/;/)
    expect(gh).toMatch(/sanitiz/i)
  })
  it('documents the taxonomy_dispositions[] schema + orchestrator-computed coverage (criterion 5)', () => {
    expect(gh).toMatch(/taxonomy_dispositions/)
    expect(gh).toMatch(/not-applicable/)
    expect(gh).toMatch(/COVERAGE is computed/i)
  })
  it('is byte-identical to the .claude mirror', () => {
    expect(readFileSync(CLAUDE, 'utf8')).toBe(gh)
  })

  // Task 3: mode-state bank consultation + Workstation route modeling.
  it('teaches the conditional mode-state bank consultation rule', () => {
    expect(gh).toMatch(/mode-state bank/i)
    expect(gh).toMatch(/even when no defect or PR names the state/i)
    expect(gh).toMatch(/applies_when/)
  })

  it('models Workstation routes per capability (parity-gated webstation vs native editor)', () => {
    expect(gh).toContain('workstation_via_webstation')
    expect(gh).toContain('workstation_native_editor')
    expect(gh).toMatch(/parity/i)
  })

  // Task 4B: value equivalence and criticality.
  it('documents the exact per-value shape and the three roles', () => {
    for (const field of ['class_id', 'equivalence_status', 'promotion_reasons', 'collapsed_into', 'covered_by_class', 'oracle_kind', 'preflight_evidence_ref']) {
      expect(gh, field).toContain(field)
    }
    expect(gh).toMatch(/representative \| promoted \| collapsed/)
  })

  it('names the four promotion reason codes and the registry read scope', () => {
    for (const code of ['R1', 'R2', 'R3', 'R4']) expect(gh, code).toContain(code)
    expect(gh).toContain('value-boundary-classes.md')
    expect(gh).toMatch(/active/i)
    expect(gh).toMatch(/feature-local/i)
  })

  it('requires shared-code-path citations for collapses and an authorable observable representative', () => {
    expect(gh).toMatch(/shared[- ](code[- ])?path/i)
    expect(gh).toMatch(/authorable/i)
  })
})
