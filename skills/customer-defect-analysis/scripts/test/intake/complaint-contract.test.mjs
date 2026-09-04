import { describe, expect, it } from 'vitest'
import {
  SYMPTOM_KINDS,
  TARGET_KINDS,
  validateComplaintContract,
} from '../../lib/intake/complaint-contract.mjs'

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
    expect(TARGET_KINDS).toEqual(['information-window', 'vis-as-filter', 'other', 'unknown'])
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
})
