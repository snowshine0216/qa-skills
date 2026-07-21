import { describe, expect, it } from 'vitest'
import {
  validateAcceptanceCriteriaCoverageAudit,
  validatePhase5aAcceptanceGate,
} from '../../lib/reviewContracts/qaPlanValidators.mjs'

const acAuditAllMapped = `
## Acceptance Criteria Coverage Audit

| ac_id | ac_text | disposition | mapped_scenario_titles |
| --- | --- | --- | --- |
| AC1 | Users can copy a group | mapped | EndToEnd / [AC1] Copy Group cross-page |
| AC2 | Action selectors hide Duplicate | mapped | Core Functional / [AC2] Hide Duplicate |
`

const acAuditUnmapped = `
## Acceptance Criteria Coverage Audit

| ac_id | ac_text | disposition | mapped_scenario_titles |
| --- | --- | --- | --- |
| AC1 | Users can copy a group | mapped | EndToEnd / [AC1] Copy Group cross-page |
| AC2 | Action selectors hide Duplicate | unmapped | — |
`

const acAuditEmpty = `
## Acceptance Criteria Coverage Audit

_no acceptance criteria — gate auto-satisfied_
`

const verdictAccept = `
## Verdict After Refactor
- accept
`

const verdictReturn = `
## Verdict After Refactor
- return phase5a
`

describe('validateAcceptanceCriteriaCoverageAudit', () => {
  it('passes when every AC row is mapped', () => {
    const r = validateAcceptanceCriteriaCoverageAudit(acAuditAllMapped)
    expect(r.ok).toBe(true)
    expect(r.unmappedAcIds).toEqual([])
  })

  it('flags unmapped AC rows', () => {
    const r = validateAcceptanceCriteriaCoverageAudit(acAuditUnmapped)
    expect(r.ok).toBe(false)
    expect(r.unmappedAcIds).toEqual(['AC2'])
  })

  it('passes the auto-satisfied marker', () => {
    const r = validateAcceptanceCriteriaCoverageAudit(acAuditEmpty)
    expect(r.ok).toBe(true)
    expect(r.unmappedAcIds).toEqual([])
  })

  it('fails when neither table rows nor auto-satisfied marker is present', () => {
    const r = validateAcceptanceCriteriaCoverageAudit('# review_notes\n\n## Other section\n')
    expect(r.ok).toBe(false)
    expect(r.unmappedAcIds.length === 0).toBe(true)
    expect(r.missingSection).toBe(true)
  })

  it('fails when an AC row has an unknown disposition (typo or blank)', () => {
    const audit = `
## Acceptance Criteria Coverage Audit

| ac_id | ac_text | disposition | mapped_scenario_titles |
| --- | --- | --- | --- |
| AC1 | First AC | maped | EndToEnd / [AC1] X |
| AC2 | Second AC |  | — |
| AC3 | Third AC | mapped | EndToEnd / [AC3] Y |
`
    const r = validateAcceptanceCriteriaCoverageAudit(audit)
    expect(r.ok).toBe(false)
    expect(r.invalidDispositions).toEqual([
      { ac_id: 'AC1', disposition: 'maped' },
      { ac_id: 'AC2', disposition: '' },
    ])
    expect(r.failures.join(' ')).toMatch(/AC1.*maped|maped.*AC1/i)
    expect(r.failures.join(' ')).toMatch(/AC2/)
  })

  it('accepts out_of_scope as a valid disposition', () => {
    const audit = `
## Acceptance Criteria Coverage Audit

| ac_id | ac_text | disposition | mapped_scenario_titles |
| --- | --- | --- | --- |
| AC1 | Mapped one | mapped | EndToEnd / [AC1] X |
| AC2 | Deferred one | out_of_scope | — (deferred per evidence X) |
`
    const r = validateAcceptanceCriteriaCoverageAudit(audit)
    expect(r.ok).toBe(true)
    expect(r.unmappedAcIds).toEqual([])
    expect(r.invalidDispositions).toEqual([])
  })
})

describe('validatePhase5aAcceptanceGate — AC coverage integration', () => {
  it('forbids accept when AC audit has unmapped rows', () => {
    const notes = `# notes\n${acAuditUnmapped}`
    const delta = verdictAccept
    const result = validatePhase5aAcceptanceGate(notes, delta, [], { unmappedAcIds: ['AC2'] })
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toMatch(/AC2/)
  })

  it('allows accept when all AC rows are mapped', () => {
    const notes = `# notes\n${acAuditAllMapped}`
    const delta = verdictAccept
    const result = validatePhase5aAcceptanceGate(notes, delta, [], { unmappedAcIds: [] })
    expect(result.ok).toBe(true)
  })

  it('does not gate when verdict is return phase5a', () => {
    const notes = `# notes\n${acAuditUnmapped}`
    const delta = verdictReturn
    const result = validatePhase5aAcceptanceGate(notes, delta, [], { unmappedAcIds: ['AC2'] })
    expect(result.ok).toBe(true)
  })
})
