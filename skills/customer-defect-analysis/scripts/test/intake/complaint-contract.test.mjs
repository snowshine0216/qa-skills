import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  OBJECT_KINDS,
  SURFACE_KINDS,
  SYMPTOM_KINDS,
  TARGET_KINDS,
  validateComplaintContract,
} from '../../lib/intake/complaint-contract.mjs'

const CONTRACT_SCAFFOLD = JSON.parse(readFileSync(
  new URL('../../../templates/complaint-contract.json', import.meta.url),
  'utf8',
))

function hiltonContract(overrides = {}) {
  return {
    schemaVersion: 1,
    vizType: {
      statement: 'Iconic KPI with Date trend',
      evidence: ['ticket/description.md'],
    },
    slots: {
      metrics: ['Cost', 'Profit'],
      breakBy: [],
      trend: ['Date'],
      evidence: ['ticket/attachments/323220-image001.png'],
    },
    filtersAndParameters: {
      statement: 'Customer-applied date range and hotel filters',
      evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'information-window',
      statement: 'Information window for the Iconic KPI',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'target-opens-empty',
      statement: 'Information window opens with no data',
      evidence: ['ticket/description.md'],
    },
    ...overrides,
  }
}

describe('complaint contract', () => {
  it('accepts a Hilton-shaped Iconic KPI Date-trend contract', () => {
    expect(SYMPTOM_KINDS).toEqual([
      'target-does-not-open', 'target-opens-empty', 'wrong-data', 'other', 'unknown',
    ])
    expect(TARGET_KINDS).toEqual([
      'information-window', 'vis-as-filter', 'transaction-conditions-editor', 'other', 'unknown',
    ])
    expect(SURFACE_KINDS).toEqual(['authoring', 'consumption'])
    expect(OBJECT_KINDS).toEqual(['grid', 'field-group', 'visualization', 'other', 'unknown'])
    expect(validateComplaintContract(hiltonContract(), { attachmentsPresent: true }))
      .toEqual({ valid: true, errors: [] })
  })

  it('rejects missing evidence arrays', () => {
    const contract = hiltonContract({
      vizType: { statement: 'Iconic KPI with Date trend', evidence: [] },
    })

    expect(validateComplaintContract(contract).errors)
      .toContain('vizType.evidence must be a nonempty array of ticket/ locators')
  })

  it('rejects a placeholder customer symptom statement', () => {
    const contract = hiltonContract({
      customerSymptom: {
        kind: 'target-opens-empty',
        statement: 'TBD',
        evidence: ['ticket/description.md'],
      },
    })

    expect(validateComplaintContract(contract).errors)
      .toContain('customerSymptom.statement must be a substantive statement')
  })

  it('rejects a customer symptom kind outside the closed enum', () => {
    const contract = hiltonContract({
      customerSymptom: {
        kind: 'window-never-renders',
        statement: 'Information window opens with no data',
        evidence: ['ticket/description.md'],
      },
    })

    expect(validateComplaintContract(contract).errors)
      .toContain('customerSymptom.kind must be one of target-does-not-open, target-opens-empty, wrong-data, other, unknown')
  })

  it('requires a ticket/attachments locator when attachments are present', () => {
    const contract = hiltonContract({
      slots: {
        metrics: ['Cost', 'Profit'],
        breakBy: [],
        trend: ['Date'],
        evidence: ['ticket/description.md'],
      },
    })

    expect(validateComplaintContract(contract, { attachmentsPresent: true }).errors)
      .toContain('attachmentsPresent requires at least one ticket/attachments/ evidence locator')
    expect(validateComplaintContract(contract, { attachmentsPresent: false }))
      .toEqual({ valid: true, errors: [] })
  })

  it('accepts a 11479-shaped v2 authoring-grid editor contract', () => {
    expect(validateComplaintContract(contract11479())).toEqual({ valid: true, errors: [] })
  })

  it('rejects a v2 contract missing surface or objectKind', () => {
    const { surface, ...withoutSurface } = contract11479()
    const { objectKind, ...withoutObjectKind } = contract11479()

    expect(validateComplaintContract(withoutSurface).errors)
      .toContain('complaint contract has extra or missing top-level keys')
    expect(validateComplaintContract(withoutObjectKind).errors)
      .toContain('complaint contract has extra or missing top-level keys')
  })

  it('rejects unknown surface and objectKind values', () => {
    expect(validateComplaintContract(contract11479({
      surface: {
        kind: 'presentation',
        statement: 'Transaction Conditions configuration editor',
        evidence: ['ticket/description.md'],
      },
    })).errors).toContain('surface.kind must be one of authoring, consumption')
    expect(validateComplaintContract(contract11479({
      objectKind: {
        kind: 'dossier',
        statement: 'Transactional grid with Audit Number through Approval Status columns',
        evidence: ['ticket/description.md'],
      },
    })).errors).toContain('objectKind.kind must be one of grid, field-group, visualization, other, unknown')
  })

  it('allows a v1 contract to use the transaction-conditions-editor target kind', () => {
    expect(validateComplaintContract(hiltonContract({
      target: {
        kind: 'transaction-conditions-editor',
        statement: 'Transaction Conditions configuration editor',
        evidence: ['ticket/description.md'],
      },
    }))).toEqual({ valid: true, errors: [] })
  })

  it('scaffolds surface.kind as authoring and still fails validation on empty evidence', () => {
    expect(CONTRACT_SCAFFOLD.surface.kind).toBe('authoring')
    expect(SURFACE_KINDS).toContain(CONTRACT_SCAFFOLD.surface.kind)
    const result = validateComplaintContract(CONTRACT_SCAFFOLD)
    expect(result.valid).toBe(false)
    expect(result.errors.some((error) => /evidence/.test(error))).toBe(true)
  })
})

function kinded(kind, statement, evidence = ['ticket/description.md']) {
  return { kind, statement, evidence }
}

function contract11479(overrides = {}) {
  return hiltonContract({
    schemaVersion: 2,
    vizType: {
      statement: 'Transactional grid in the Transaction Conditions editor',
      evidence: ['ticket/description.md'],
    },
    slots: { metrics: [], breakBy: [], trend: [], evidence: ['ticket/description.md'] },
    filtersAndParameters: {
      statement: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    target: kinded('transaction-conditions-editor', 'Transaction Conditions configuration editor'),
    customerSymptom: kinded(
      'wrong-data',
      'Required Filter On lists only Advanced Expression; Disable lists grid columns',
    ),
    surface: kinded('authoring', 'Transaction Conditions configuration editor'),
    objectKind: kinded('grid', 'Transactional grid with Audit Number through Approval Status columns'),
    ...overrides,
  })
}
