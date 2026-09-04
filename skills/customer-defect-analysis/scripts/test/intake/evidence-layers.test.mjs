import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateComplaintContract } from '../../lib/intake/complaint-contract.mjs'
import {
  LAYER_NAMES,
  deriveConflicts,
  validateEvidenceLayers,
} from '../../lib/intake/evidence-layers.mjs'

const RELATED_KEY = 'BCDA-7633'
const CURRENT_KEY = 'BCDA-11474'
const DOCUMENT_ID = '29326FC6470B8E46B61F13BAB91D5A07'
const FIXTURE = new URL('./fixtures/hilton-vs-7633-evidence-layers.md', import.meta.url)

function hiltonContract() {
  return {
    schemaVersion: 1,
    vizType: { statement: 'Iconic KPI with Date trend', evidence: ['ticket/description.md'] },
    slots: {
      metrics: ['Cost', 'Profit'], breakBy: [], trend: ['Date'],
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
  }
}

function hiltonReconstruction(overrides = {}) {
  return {
    summary: `TSE reconstruction of a metric-only KPI using documentID=${DOCUMENT_ID}`,
    provenance: 'borrowed',
    borrowedFrom: RELATED_KEY,
    vizType: { statement: 'metric-only KPI' },
    slots: { metrics: ['Cost', 'Profit'], breakBy: [], trend: [] },
    customerSymptom: { kind: 'target-does-not-open' },
    evidence: ['ticket/description.md'],
    ...overrides,
  }
}

function hiltonLayers(reconstruction = hiltonReconstruction()) {
  return {
    schemaVersion: 1,
    layers: {
      originalComplaint: {
        summary: 'Hilton Iconic KPI with Date trend opens an empty information window',
        evidence: ['ticket/description.md'],
      },
      attachments: {
        summary: 'Customer screenshot of the empty Iconic KPI information window',
        evidence: ['ticket/attachments/323220-image001.png'],
      },
      reconstruction,
      relatedTickets: {
        keys: [RELATED_KEY],
        evidence: [`ticket/related/${RELATED_KEY}.json`],
      },
    },
    conflicts: deriveConflicts({ contract: hiltonContract(), reconstruction }),
  }
}

function relatedSnapshots() {
  return {
    [RELATED_KEY]: {
      key: RELATED_KEY,
      summary: 'Metric-only KPI information window never opens',
      descriptionText: `documentID=${DOCUMENT_ID}`,
    },
  }
}

function hiltonArgs(overrides = {}) {
  const reconstruction = overrides.reconstruction ?? hiltonReconstruction()
  return {
    layers: hiltonLayers(reconstruction),
    contract: hiltonContract(),
    relatedSnapshots: relatedSnapshots(),
    reconstructionText: reconstruction.summary,
    currentKey: CURRENT_KEY,
    snapshot: {
      key: CURRENT_KEY,
      fields: { description: `See ${RELATED_KEY} documentID=${DOCUMENT_ID}` },
    },
    ...overrides,
  }
}

describe('evidence layers', () => {
  it('names the four evidence layers', () => {
    expect(LAYER_NAMES).toEqual(['originalComplaint', 'attachments', 'reconstruction', 'relatedTickets'])
  })

  it('accepts the Hilton vs BCDA-7633 borrowed reconstruction with symptom and slots conflicts', () => {
    expect(validateComplaintContract(hiltonContract(), { attachmentsPresent: true }))
      .toEqual({ valid: true, errors: [] })
    const result = validateEvidenceLayers(hiltonArgs())
    expect(result).toEqual({ valid: true, errors: [] })
    expect(hiltonArgs().layers.conflicts.map((conflict) => conflict.dimension))
      .toEqual(expect.arrayContaining(['customerSymptom', 'slots']))
  })

  it('rejects claiming provenance original when the reconstruction shares BCDA-7633 documentID', () => {
    const result = validateEvidenceLayers(hiltonArgs({
      reconstruction: hiltonReconstruction({ provenance: 'original', borrowedFrom: null }),
    }))

    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/borrowed from BCDA-7633/i),
    ]))
  })

  it('projects the Hilton vs 7633 layers in a readable fixture', () => {
    const markdown = readFileSync(FIXTURE, 'utf8')

    expect(markdown).toMatch(/borrowed from BCDA-7633/)
    expect(markdown).toMatch(/Original complaint/i)
    expect(markdown).toMatch(/Attachments/i)
    expect(markdown).toMatch(/Reconstruction/i)
    expect(markdown).toMatch(/Related tickets/i)
    expect(markdown).toMatch(/customerSymptom/)
    expect(markdown).toMatch(/slots/)
  })
})
