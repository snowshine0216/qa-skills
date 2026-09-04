import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { deriveConflicts } from '../../lib/intake/evidence-layers.mjs'
import { assertComplaintIdentityArtifacts } from '../../lib/intake/complaint-identity.mjs'

const temps = []
const FIXTURE_11479 = readFileSync(new URL('./fixtures/bcda-11479-narrative-split.md', import.meta.url), 'utf8')
const FLATTENED_11479 = readFileSync(
  new URL('./fixtures/bcda-11479-flattened-description.txt', import.meta.url),
  'utf8',
)
const TSE_DOCUMENT_ID = '2B9B600F5D486487DD4E50A46B5C63B6'

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'cda-identity-'))
  temps.push(root)
  mkdirSync(join(root, 'analysis'), { recursive: true })
  mkdirSync(join(root, 'ticket'), { recursive: true })
  return root
}

function readJson(path, label) {
  if (!existsSync(path)) throw new Error(`${label} is required before publish`)
  return JSON.parse(readFileSync(path, 'utf8'))
}

afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('assertComplaintIdentityArtifacts', () => {
  it('fails closed when a named related key has no snapshot file', () => {
    const root = workspace()
    writeFileSync(join(root, 'ticket', 'jira.json'), JSON.stringify({
      key: 'BCDA-11474',
      fields: { attachment: [], description: 'See BCDA-7633' },
    }))
    writeFileSync(join(root, 'analysis', 'complaint-contract.json'), JSON.stringify({
      schemaVersion: 2,
      vizType: { statement: 'Iconic KPI with Date trend', evidence: ['ticket/description.md'] },
      slots: { metrics: ['Cost'], breakBy: [], trend: ['Date'], evidence: ['ticket/description.md'] },
      filtersAndParameters: { statement: 'Hotel date filters from the description', evidence: ['ticket/description.md'] },
      target: { kind: 'information-window', statement: 'Information window for the KPI', evidence: ['ticket/description.md'] },
      customerSymptom: { kind: 'target-opens-empty', statement: 'Information window opens with no data', evidence: ['ticket/description.md'] },
      surface: { kind: 'consumption', statement: 'Presentation-mode information window', evidence: ['ticket/description.md'] },
      objectKind: { kind: 'visualization', statement: 'Iconic KPI visualization', evidence: ['ticket/description.md'] },
    }))
    writeFileSync(join(root, 'analysis', 'evidence-layers.json'), JSON.stringify({
      schemaVersion: 1, layers: {}, conflicts: [],
    }))

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow('named issue key BCDA-7633 requires ticket/related/BCDA-7633.json')
  })

  it('rejects a v1 complaint contract on a v2 identity workspace', () => {
    const root = write11479Identity(workspace(), { withLock: true, schemaVersion: 1 })

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow(/complaint contract schemaVersion must be 2/)
  })

  it('fails closed when a 11479-shaped split has no complaint lock', () => {
    const root = write11479Identity(workspace())

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow(/complaint lock/)
  })

  it('accepts a 11479-shaped split when the lock names authoring/grid primary and consumption secondary', () => {
    const root = write11479Identity(workspace(), { withLock: true })

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).not.toThrow()
  })

  it('fails closed when a live flattened 11479 description splits and has no complaint lock', () => {
    const root = write11479Identity(workspace(), { description: FLATTENED_11479 })

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow(/complaint lock/)
  })

  it('rejects a v2 contract whose surface disagrees with lock.primary', () => {
    const root = write11479Identity(workspace(), {
      withLock: true,
      contract: complaintContract(2, {
        surface: {
          kind: 'consumption',
          statement: 'Presentation-mode Submit on Approval Screen V1',
          evidence: ['ticket/description.md'],
        },
        objectKind: {
          kind: 'field-group',
          statement: 'Approval Comments field group',
          evidence: ['ticket/description.md'],
        },
      }),
    })

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow(/complaint contract surface must match lock\.primary\.surface/)
  })

  it('rejects a v2 contract whose objectKind disagrees with lock.primary', () => {
    const root = write11479Identity(workspace(), {
      withLock: true,
      contract: complaintContract(2, {
        objectKind: {
          kind: 'field-group',
          statement: 'Approval Comments field group',
          evidence: ['ticket/description.md'],
        },
      }),
    })

    expect(() => assertComplaintIdentityArtifacts({
      runRoot: root, analysisDir: join(root, 'analysis'), readJson,
    })).toThrow(/complaint contract objectKind must match lock\.primary\.objectKind/)
  })
})

function writeJson(root, path, value) {
  writeFileSync(join(root, path), JSON.stringify(value, null, 2))
}

function complaintContract(schemaVersion = 2, overrides = {}) {
  return {
    schemaVersion,
    vizType: { statement: 'Transactional grid in the configuration editor', evidence: ['ticket/description.md'] },
    slots: { metrics: [], breakBy: [], trend: [], evidence: ['ticket/description.md'] },
    filtersAndParameters: {
      statement: 'Required Filter On lists only Advanced Expression',
      evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'transaction-conditions-editor',
      statement: 'Transaction Conditions configuration editor',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'wrong-data',
      statement: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    ...(schemaVersion === 2 ? {
      surface: {
        kind: 'authoring',
        statement: 'Transaction Conditions configuration editor',
        evidence: ['ticket/description.md'],
      },
      objectKind: {
        kind: 'grid',
        statement: 'Transactional grid with Audit Number through Approval Status columns',
        evidence: ['ticket/description.md'],
      },
    } : {}),
    ...overrides,
  }
}

function matchingLayers(contract) {
  const reconstruction = {
    summary: 'Reconstruction follows the original complaint description',
    provenance: 'original',
    borrowedFrom: null,
    vizType: { statement: contract.vizType.statement },
    slots: { metrics: [...contract.slots.metrics], breakBy: [...contract.slots.breakBy], trend: [...contract.slots.trend] },
    customerSymptom: { kind: contract.customerSymptom.kind },
    ...(contract.schemaVersion === 2 ? {
      surface: { kind: contract.surface.kind },
      objectKind: { kind: contract.objectKind.kind },
    } : {}),
    evidence: ['ticket/description.md'],
  }
  return {
    schemaVersion: 1,
    layers: {
      originalComplaint: {
        summary: 'Required Filter On lists only Advanced Expression on a transactional grid',
        evidence: ['ticket/description.md'],
      },
      attachments: {
        summary: 'No Jira attachments were present on the ticket',
        evidence: [],
      },
      reconstruction,
      relatedTickets: { keys: [], evidence: [] },
    },
    conflicts: deriveConflicts({ contract, reconstruction }),
  }
}

function resolvingLock() {
  return {
    schemaVersion: 1,
    primary: {
      surface: 'authoring',
      objectKind: 'grid',
      objectId: null,
      symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
      evidence: ['ticket/description.md'],
    },
    secondary: [{
      surface: 'consumption',
      objectKind: 'field-group',
      objectId: TSE_DOCUMENT_ID,
      symptom: 'Submit highlights the whole Approval Comments column',
      evidence: ['ticket/description.md'],
    }],
  }
}

function write11479Identity(root, {
  withLock = false, schemaVersion = 2, description = FIXTURE_11479, contract: contractOverride,
} = {}) {
  const contract = contractOverride ?? complaintContract(schemaVersion)
  writeFileSync(join(root, 'ticket', 'description.md'), description)
  writeJson(root, 'ticket/jira.json', {
    key: 'BCDA-11479',
    fields: {
      attachment: [],
      summary: 'Transaction condition editor does not list grid columns for the Required action',
      description,
    },
  })
  mkdirSync(join(root, 'ticket', 'related-objects'), { recursive: true })
  writeJson(root, `ticket/related-objects/${TSE_DOCUMENT_ID}.json`, {
    id: TSE_DOCUMENT_ID,
    source: 'TSE Steps to Reproduce',
    summary: '03. Approval Screen V1',
    descriptionText: `documentID=${TSE_DOCUMENT_ID}`,
  })
  writeJson(root, 'analysis/complaint-contract.json', contract)
  writeJson(root, 'analysis/evidence-layers.json', matchingLayers(contract))
  if (withLock) writeJson(root, 'analysis/complaint-lock.json', resolvingLock())
  return root
}
